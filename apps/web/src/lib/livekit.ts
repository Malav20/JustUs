import { AccessToken, RoomServiceClient } from "livekit-server-sdk";

export const LIVEKIT_CONFIG = {
  apiKey: process.env.LIVEKIT_API_KEY || "",
  apiSecret: process.env.LIVEKIT_API_SECRET || "",
  wsUrl: process.env.NEXT_PUBLIC_LIVEKIT_URL || "",
};

export async function createLiveKitToken({
  roomName,
  participantIdentity,
  participantName,
}: {
  roomName: string;
  participantIdentity: string;
  participantName: string;
}) {
  const at = new AccessToken(LIVEKIT_CONFIG.apiKey, LIVEKIT_CONFIG.apiSecret, {
    identity: participantIdentity,
    name: participantName,
    ttl: "6h",
  });

  at.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return await at.toJwt();
}

/** Who is in a party's call right now. Nobody, if it hasn't started. */
export async function namesInCall(partyId: string): Promise<string[]> {
  const { wsUrl, apiKey, apiSecret } = LIVEKIT_CONFIG;
  if (!wsUrl || !apiKey) return [];
  try {
    const people = await new RoomServiceClient(wsUrl.replace(/^ws/, "http"), apiKey, apiSecret).listParticipants(partyId);
    return people.map(({ name, identity }) => name || identity);
  } catch {
    return []; // LiveKit answers "not found" for a room without a call
  }
}
