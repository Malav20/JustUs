import { NextRequest, NextResponse } from "next/server";
import { namesInCall } from "@/lib/livekit";
import { readPartyId } from "@/lib/party";

export const dynamic = "force-dynamic";

/** Who is in a party's call, so that the home page can say "Lion is on the call". As with joining, the ID is the key. */
export async function POST(req: NextRequest) {
  const partyId = String((await req.json().catch(() => null))?.roomName || "");
  if (readPartyId(partyId) !== partyId) return NextResponse.json({ error: "A party ID is required" }, { status: 400 });
  return NextResponse.json({ names: await namesInCall(partyId) });
}
