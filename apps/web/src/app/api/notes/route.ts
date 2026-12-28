import { NextRequest, NextResponse } from "next/server";
import { readBox, writeBox } from "@/lib/note-box";
import { hasTriedTooOften } from "@/lib/setup-code";

export const dynamic = "force-dynamic";

const LONGEST = 600_000;
const MOST_TRIES = 200; // in ten minutes

const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** { box } gives what a party has done and its notes, all locked; { box, by, data } keeps that of one device. */
export async function POST(req: NextRequest) {
  const { box, by, data } = (await req.json().catch(() => null)) ?? {};
  const isWriting = data !== undefined;
  if (typeof box !== "string" || !/^[0-9a-f]{32}$/.test(box)) return answer({ error: "Which notes?" }, 400);
  if (isWriting && (typeof by !== "string" || !/^[a-z0-9]{10}$/.test(by) || typeof data !== "string" || !/^[A-Za-z0-9+/=]+$/.test(data))) return answer({ error: "These are no notes" }, 400);
  if (isWriting && data.length > LONGEST) return answer({ error: "Too much" }, 413);

  const who = req.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
  if (hasTriedTooOften(`notes ${who}`, MOST_TRIES)) return answer({ error: "Too many tries" }, 429);

  try {
    if (!isWriting) return answer({ parts: await readBox(box) });
    await writeBox(box, { by, data });
    return answer({ ok: true });
  } catch (error) {
    console.error("The notes failed:", error);
    return answer({ error: "Notes can't be kept right now" }, 503);
  }
}
