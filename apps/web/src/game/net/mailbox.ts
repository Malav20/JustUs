// Keeps your notes and everything you have done on the server. So your partner finds a note even if you
// are never here at the same time, and each of your devices goes on where the last one stopped.
// It is all locked with a key made from the party ID, which the server never gets to keep.

import { readMarks, type Marks } from "../rules/progress.ts";
import { packRecords, readRecords, type Records } from "../rules/records.ts";

const FIRST_WAIT_MS = 15_000;
const PROGRESS_WAIT_MS = 20_000; // a note goes at once, but not every ball of wool
const LONGEST_WAIT_MS = 10 * 60_000;
const KEEPALIVE_LIMIT = 60_000; // browsers finish small requests even when the page is closed

export type Ask = (body: { box: string; by?: string; data?: string }) => Promise<{ parts?: { by: string; data: string }[] }>;

export interface MailboxOptions {
  partyId: string;
  /** This device, ten letters and digits. */
  person: string;
  /** Everything that is known here. */
  records: () => Records;
  marks: () => Marks;
  onNews: (records: Records, marks: Marks) => void;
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

/** Always written in the same way, so that two of them can be compared. The marks come first, in a
 * line of their own, which devices with an older version skip. */
function pack(records: Records, marks: Marks): string {
  const list = packRecords(records).sort(([a], [b]) => (a < b ? -1 : 1));
  return JSON.stringify([...(marks.size ? [["marks", ...[...marks].sort()]] : []), ...packRecords(readRecords(list, Infinity))]);
}

const notesOf = (records: Records): Records => new Map([...records].filter(([key]) => key.startsWith("note-")));

function unpack(text: string): { records: Records; marks: Marks } {
  const list: unknown = JSON.parse(text);
  const line = Array.isArray(list) ? list.find((item) => Array.isArray(item) && item[0] === "marks") : null;
  return { records: readRecords(list, Date.now()), marks: readMarks(line?.slice(1)) };
}

export class Mailbox {
  private readonly options: MailboxOptions;
  private readonly ask: Ask;
  private readonly open: ReturnType<typeof openLock>;
  private sent = "[]"; // what the server has from this device
  private sentNotes = "[]";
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
  async keep(): Promise<void> {
    if (this.notes !== this.sentNotes) return this.work();
    if (!this.isBusy && !this.isClosed && this.timer === undefined && this.mine !== this.sent) this.workIn(PROGRESS_WAIT_MS);
  }

  /** The page may be closed any moment. */
  async hurry(): Promise<void> {
    if (this.mine !== this.sent) return this.work();
  }

  close() {
    this.isClosed = true;
    this.stopWaiting();
  }

  private get mine(): string {
    return pack(this.options.records(), this.options.marks());
  }

  private get notes(): string {
    return pack(notesOf(this.options.records()), new Set());
  }

  private workIn(ms: number) {
    this.stopWaiting();
    this.timer = setTimeout(() => this.work(), ms);
  }

  private stopWaiting() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private async work() {
    if (this.isBusy || this.isClosed) return; // whoever is at it does this as well
    this.isBusy = true;
    this.stopWaiting();
    try {
      while (!this.isClosed && (this.wantsLook || this.mine !== this.sent)) await (this.wantsLook ? this.fetch() : this.send());
      this.hasTrouble = false;
      this.wait = FIRST_WAIT_MS;
    } catch (error) {
      console.warn("Notes:", error);
      if (!this.hasTrouble && this.notes !== this.sentNotes) {
        this.hasTrouble = true;
        this.options.onTrouble();
      }
      if (!this.isClosed) this.workIn(this.wait);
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
      let news: ReturnType<typeof unpack>;
      try {
        news = unpack(await unlock(data, key));
      } catch {
        continue; // damaged, or not from us
      }
      if (by === this.options.person) {
        this.sent = pack(news.records, news.marks);
        this.sentNotes = pack(notesOf(news.records), new Set());
      }
      if (!this.isClosed) this.options.onNews(news.records, news.marks);
    }
  }

  private async send() {
    const { box, key } = await this.open;
    const { mine, notes } = this;
    await this.ask({ box, by: this.options.person, data: await lock(mine, key) });
    this.sent = mine;
    this.sentNotes = notes;
  }
}
