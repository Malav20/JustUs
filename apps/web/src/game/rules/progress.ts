// What the two of you have done together. Everything is a mark, such as "yarn-3" or "mill-cog-1",
// and a mark is never taken away. So two devices that were apart simply put their marks together.
// Hearts and levels are counted from the marks, so nothing can be counted twice.

export type Marks = ReadonlySet<string>;

const MARK = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MOST_MARKS = 5000;

export const YARN_COUNT = 12;
export const FISH_COUNT = 12;

/** Hearts for a mark, by how it starts. The first that fits counts. */
const HEARTS: [start: string, hearts: number][] = [
  ["yarn-", 2],
  ["fish-", 2],
  ["place-", 5],
  ["chapter-", 12],
  ["favour-done-", 8],
  ["present-", 6],
  ["wish-", 4],
  ["treat-", 3],
  ["catch-", 3],
  ["carried-", 12],
  ["raced-", 6],
  ["photo-", 4],
  ["pair-", 8],
  ["party-", 15],
  ["bell-", 2],
  ["sea-", 3],
  ["dish-", 3],
  ["lit-", 4],
  ["slept-", 5],
  ["sailed-", 6],
  ["both-", 20],
  ["dates-", 15],
  ["date-", 5],
  ["path-done-lights", 20],
  ["path-done-", 15],
  ["path-", 2],
  ["way-done-", 8],
  ["way-", 1],
];

export function heartsFor(mark: string): number {
  return HEARTS.find(([start]) => mark.startsWith(start))?.[1] ?? 0;
}

export function countHearts(marks: Marks): number {
  let hearts = 0;
  for (const mark of marks) hearts += heartsFor(mark);
  return hearts;
}

/** Hearts needed to reach a level. Level 1 is where everyone starts. */
export function heartsToReach(level: number): number {
  const n = level - 1;
  return Math.round(n * 10 + n * (n - 1) * 2.5);
}

export interface Friendship {
  level: number;
  /** Hearts since this level began, and how many the whole level takes. */
  into: number;
  span: number;
}

export function friendshipOf(hearts: number): Friendship {
  let level = 1;
  while (hearts >= heartsToReach(level + 1)) level++;
  const from = heartsToReach(level);
  return { level, into: hearts - from, span: heartsToReach(level + 1) - from };
}

export const countMarks = (marks: Marks, start: string) => [...marks].filter((mark) => mark.startsWith(start)).length;

/** The single tasks of a daily path. Once its day is over, only that it was finished matters. */
const DAY_TASK = /^way-(\d{8})-/;
const KEEP_MS = 3 * 864e5; // longer than a day, for two devices whose clocks differ

/** Reads marks that were saved or came from another device. Anything odd is left out. */
export function readMarks(saved: unknown, now = Date.now()): Set<string> {
  const list = Array.isArray(saved) ? saved : [];
  const oldest = new Date(now - KEEP_MS).toISOString().slice(0, 10).replaceAll("-", "");
  return new Set(list.filter((mark) => typeof mark === "string" && mark.length <= 60 && MARK.test(mark) && !((DAY_TASK.exec(mark)?.[1] ?? "9") < oldest)).slice(0, MOST_MARKS));
}

export function joinMarks(a: Marks, b: Marks): Set<string> {
  return new Set([...a, ...b]);
}
