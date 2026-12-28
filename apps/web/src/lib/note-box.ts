import "server-only";
import { randomUUID } from "crypto";
import { supabaseAdmin } from "@/lib/supabase.server";

// Keeps the notes and the progress from Paw Island for whoever comes later. They arrive locked: the key is
// made from the party ID on the devices and never comes here, so nobody can read them on the server.
//
// Each device has a file of its own in the folder of its party, so two devices never overwrite
// each other. The files are in a private bucket that only this server can open.
const BUCKET = "island-notes";
const MOST_FILES = 12; // the devices of one party. Every file holds all that its device knew

export interface NotePart {
  by: string;
  data: string;
}

const files = () => supabaseAdmin.storage.from(BUCKET);
const isMissing = (error: { message: string }) => /not found/i.test(error.message);

async function listFiles(box: string): Promise<string[]> {
  const { data, error } = await files().list(box, { limit: 100, sortBy: { column: "updated_at", order: "desc" } });
  if (error && !isMissing(error)) throw error;
  return (data ?? []).map((file) => `${box}/${file.name}`);
}

export async function readBox(box: string): Promise<NotePart[]> {
  const paths = (await listFiles(box)).slice(0, MOST_FILES);
  return Promise.all(paths.map(async (path) => {
    // Without the nonce, the storage may hand out an old copy for a while
    const { data, error } = await files().download(path, { cacheNonce: randomUUID() }, { cache: "no-store" });
    if (error) throw error;
    return { by: path.slice(box.length + 1), data: await data.text() };
  }));
}

export async function writeBox(box: string, { by, data }: NotePart) {
  const put = () => files().upload(`${box}/${by}`, data, { upsert: true, contentType: "text/plain", cacheControl: "0" });
  let { error } = await put();
  if (error && isMissing(error)) {
    // The very first note of all
    await supabaseAdmin.storage.createBucket(BUCKET, { public: false });
    ({ error } = await put());
  }
  if (error) throw error;
  const old = (await listFiles(box)).slice(MOST_FILES);
  if (old.length) await files().remove(old);
}
