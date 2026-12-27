import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase.server";

export const dynamic = "force-dynamic";

// JustUS saves nothing in the database. Only versions before 2 did, in these tables.
const OLD_TABLES = ["chat_messages", "room_participants", "rooms"];

// Called once a day by the cron job in vercel.json. Deletes whatever is in the old tables, which
// also keeps Supabase awake: it pauses free projects that see no database activity for a week, and
// playback sync stops with them. Anyone may call this, as nothing in these tables is ever needed.
export async function GET() {
  const deleted: Record<string, number> = {};
  let isOk = true;
  for (const table of OLD_TABLES) {
    // Supabase refuses to delete without a filter; this one matches every row
    const { error, count } = await supabaseAdmin.from(table).delete({ count: "exact" }).not("id", "is", null);
    if (error) {
      isOk = false;
      console.error(`Clean-up of ${table} failed:`, error.message);
    } else {
      deleted[table] = count ?? 0;
    }
  }
  return NextResponse.json({ ok: isOk, deleted }, { status: isOk ? 200 : 503 });
}
