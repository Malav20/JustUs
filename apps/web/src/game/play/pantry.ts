// The pantry that the two of you share, and the driftwood you have gathered.

import { MOST_OF_ONE, type StoreId } from "../rules/food";
import { readRecord, type Records } from "../rules/records";
import type { Shared } from "./stage";

export const countOf = (records: Records, id: StoreId) => readRecord(records, "state", `pantry-${id}`)?.n ?? 0;

/** Puts some in, or takes some out with a negative number. Returns how much there is now. */
export function store(shared: Shared, id: StoreId, n: number): number {
  const left = Math.max(0, Math.min(MOST_OF_ONE, countOf(shared.all, id) + n));
  shared.change("state", `pantry-${id}`, { n: left, text: "" });
  return left;
}
