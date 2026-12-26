import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase.server";

export const dynamic = "force-dynamic";

// Called once a day by the cron job in vercel.json. Supabase pauses free projects that see no
// database activity for a week, and playback sync stops with them.
export async function GET() {
  const { error } = await supabaseAdmin.from("rooms").select("id").limit(1);
  if (error) console.error("Keepalive query failed:", error.message);
  return NextResponse.json({ ok: !error }, { status: error ? 503 : 200 });
}
