// Keeps your notes on the server, so that your partner finds them even if you are never here at the
// same time. They are locked with a key made from the party ID, which the server never gets to keep.

import { packRecords, readRecords, type Records } from "../rules/records.ts";

const FIRST_WAIT_MS = 15_000;
const LONGEST_WAIT_MS = 10 * 60_000;
const KEEPALIVE_LIMIT = 60_000; // browsers finish small requests even when the page is closed

export type Ask = (body: { box: string; by?: string; data?: string }) => Promise<{ parts?: { by: string; data: string }[] }>;

export interface MailboxOptions {
  partyId: string;
  /** This device, ten letters and digits. */
  person: string;
  /** Everything that is known here. Only the notes are sent. */
  records: () => Records;
  onNews: (records: Records) => void;
  /** Your notes could not be sent. It goes on trying. */
  onTrouble: () => void;
  ask?: Ask;
}

const askServer: Ask = async (body) => {
  const text = JSON.stringify(body);
  const res = await fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: text, keepalive: text.length < KEEPALIVE_LIMIT });
  if (!res.ok) throw new Error(`Notes: ${res.status}`);
  return res.json();
};

/** Where the notes of a party lie, and the key to them. Neither gives the party ID away. */
export async function openLock(partyId: string): Promise<{ box: string; key: CryptoKey }> {
  const bytes = new TextEncoder();
  const secret = await crypto.subtle.importKey("raw", bytes.encode(partyId), "HKDF", false, ["deriveBits", "deriveKey"]);
  const way = (info: string) => ({ name: "HKDF", hash: "SHA-256", salt: bytes.encode("paw-island"), info: bytes.encode(info) });
  const address = await crypto.subtle.deriveBits(way("notes address"), secret, 128);
  const key = await crypto.subtle.deriveKey(way("notes key"), secret, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { box: [...new Uint8Array(address)].map((b) => b.toString(16).padStart(2, "0")).join(""), key };
}

export async function lock(text: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const locked = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text)));
  let all = "";
  for (const byte of [...iv, ...locked]) all += String.fromCharCode(byte);
  return btoa(all);
}

export async function unlock(data: string, key: CryptoKey): Promise<string> {
  const all = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, key, all.slice(12)));
}

/** The notes alone, always written in the same way, so that two lists can be compared. */
function packNotes(records: Records): string {
  const notes = packRecords(records).filter(([key]) => key.startsWith("note-"));
  return JSON.stringify(packRecords(readRecords(notes.sort(([a], [b]) => (a < b ? -1 : 1)), Infinity)));
}

export class Mailbox {
  private readonly options: MailboxOptions;
  private readonly ask: Ask;
  private readonly open: ReturnType<typeof openLock>;
  private sent = "[]"; // what the server has from this device
  private wantsLook = false;
  private isBusy = false;
  private isClosed = false;
  private hasTrouble = false;
  private wait = FIRST_WAIT_MS;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: MailboxOptions) {
    this.options = options;
    this.ask = options.ask ?? askServer;
    this.open = openLock(options.partyId);
    this.open.catch(() => {}); // told by work()
  }

  /** Fetches what was left while you were away, and sends what the server doesn't have yet. */
  look(): Promise<void> {
    this.wantsLook = true;
    return this.work();
  }

  /** Something may have changed here. */
  keep(): Promise<void> {
    return this.work();
  }

  close() {
    this.isClosed = true;
    clearTimeout(this.timer);
  }

  private get mine(): string {
    return packNotes(this.options.records());
  }

  private async work() {
    if (this.isBusy || this.isClosed) return; // whoever is at it does this as well
    this.isBusy = true;
    clearTimeout(this.timer);
    try {
      while (!this.isClosed && (this.wantsLook || this.mine !== this.sent)) await (this.wantsLook ? this.fetch() : this.send());
      this.hasTrouble = false;
      this.wait = FIRST_WAIT_MS;
    } catch (error) {
      console.warn("Notes:", error);
      if (!this.hasTrouble && this.mine !== this.sent) {
        this.hasTrouble = true;
        this.options.onTrouble();
      }
      if (!this.isClosed) this.timer = setTimeout(() => this.work(), this.wait);
      this.wait = Math.min(LONGEST_WAIT_MS, this.wait * 2);
    } finally {
      this.isBusy = false;
    }
  }

  private async fetch() {
    const { box, key } = await this.open;
    const { parts = [] } = await this.ask({ box });
    this.wantsLook = false;
    for (const { by, data } of parts) {
      let news: Records;
      try {
        news = readRecords(JSON.parse(await unlock(data, key)), Date.now());
      } catch {
        continue; // damaged, or not from us
      }
      if (by === this.options.person) this.sent = packNotes(news);
      if (!this.isClosed) this.options.onNews(new Map([...news].filter(([id]) => id.startsWith("note-"))));
    }
  }

  private async send() {
    const { box, key } = await this.open;
    const { mine } = this;
    await this.ask({ box, by: this.options.person, data: await lock(mine, key) });
    this.sent = mine;
  }
}
