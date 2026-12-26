import { NextRequest, NextResponse } from "next/server";
import { createLiveKitToken } from "@/lib/livekit";
import { corsHeaders, corsPreflight } from "@/lib/cors";
import { readPartyId } from "@/lib/party";

export const OPTIONS = corsPreflight;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const partyId = String(body.roomName || "");
    const identity = String(body.identity || "").slice(0, 60);
    const name = String(body.name || identity).slice(0, 60);

    // Whoever knows a party's ID may join its call. Only the long random IDs count, not
    // something a stranger could guess.
    if (readPartyId(partyId) !== partyId || !identity) {
      return NextResponse.json(
        { error: "A party ID and identity are required" },
        { status: 400, headers: corsHeaders }
      );
    }

    const token = await createLiveKitToken({
      roomName: partyId,
      participantIdentity: identity,
      participantName: name,
    });

    return NextResponse.json(
      {
        token,
        wsUrl: process.env.NEXT_PUBLIC_LIVEKIT_URL || "",
      },
      { headers: corsHeaders }
    );
  } catch (error: any) {
    console.error("Failed to generate LiveKit token:", error);
    return NextResponse.json(
      { error: error.message || "Failed to create token" },
      { status: 500, headers: corsHeaders }
    );
  }
}
