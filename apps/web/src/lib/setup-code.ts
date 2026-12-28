import { randomInt } from "crypto";
import { RoomServiceClient } from "livekit-server-sdk";
import { LIVEKIT_CONFIG } from "@/lib/livekit";
import { readPartyId } from "@/lib/party";

// A six-digit code stands for a party's long ID while another device is being set up. Six
// digits can be guessed, so a code only works for a few minutes and never replaces the ID.
//
// It is kept as the metadata of an empty LiveKit room. Only this server can read that (the call
// itself is limited to party IDs), and LiveKit removes the room by itself.
export const CODE_LIFETIME_S = 10 * 60;

const roomFor = (code: string) => `code-${code}`;

function rooms() {
  const { wsUrl, apiKey, apiSecret } = LIVEKIT_CONFIG;
  return new RoomServiceClient(wsUrl.replace(/^ws/, "http"), apiKey, apiSecret);
}

/** The party a code stands for, or null when it is wrong or no longer works. */
export async function findPartyByCode(code: string): Promise<string | null> {
  const name = roomFor(code);
  const room = (await rooms().listRooms([name])).find((r) => r.name === name);
  if (!room?.metadata) return null;
  const { partyId, expiresAt } = JSON.parse(room.metadata);
  return expiresAt > Date.now() ? readPartyId(partyId) : null;
}

export async function makeCode(partyId: string): Promise<string> {
  for (;;) {
    const code = String(randomInt(1_000_000)).padStart(6, "0");
    if (await findPartyByCode(code)) continue; // in use by someone else
    await rooms().createRoom({
      name: roomFor(code),
      emptyTimeout: CODE_LIFETIME_S,
      metadata: JSON.stringify({ partyId, expiresAt: Date.now() + CODE_LIFETIME_S * 1000 }),
    });
    return code;
  }
}

// Slows down guessing. Each running copy of the server counts for itself.
const MAX_TRIES = 10;
const recentTries = new Map<string, { count: number; until: number }>();

export function hasTriedTooOften(who: string, most = MAX_TRIES): boolean {
  const now = Date.now();
  recentTries.forEach((tries, key) => {
    if (tries.until < now) recentTries.delete(key);
  });
  const tries = recentTries.get(who) || { count: 0, until: now + CODE_LIFETIME_S * 1000 };
  tries.count++;
  recentTries.set(who, tries);
  return tries.count > most;
}
