import { NextRequest, NextResponse } from "next/server";
import { corsHeaders, corsPreflight } from "@/lib/cors";
import { readPartyId } from "@/lib/party";
import { CODE_LIFETIME_S, findPartyByCode, hasTriedTooOften, makeCode } from "@/lib/setup-code";

export const dynamic = "force-dynamic";
export const OPTIONS = corsPreflight;

const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: corsHeaders });

/** { partyId } gives a code for that party; { code } gives the party it stands for. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const partyId = readPartyId(body.partyId);
  const code = String(body.code || "");
  if (!partyId && !/^\d{6}$/.test(code)) return answer({ error: "A party ID or a six-digit code is required" }, 400);

  const who = req.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
  if (hasTriedTooOften(`${partyId ? "make" : "use"} ${who}`)) return answer({ error: "Too many tries" }, 429);

  try {
    if (partyId) return answer({ code: await makeCode(partyId), lifetime: CODE_LIFETIME_S });
    const found = await findPartyByCode(code);
    return found ? answer({ partyId: found }) : answer({ error: "Wrong or expired code" }, 404);
  } catch (error) {
    console.error("Setup code failed:", error);
    return answer({ error: "Codes don't work right now" }, 503);
  }
}
