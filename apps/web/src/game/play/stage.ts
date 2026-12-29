// What the parts of the game share: the island, the players, and what the screens show.

import type * as THREE from "three";
import type { Partner, Partners } from "../net/partners";
import type { PairKind } from "../rules/messages";
import type { Role } from "../rules/paths";
import { joinRecords, listRecords, packRecords, readRecord, type Entry, type Kind, type Records, type Value } from "../rules/records";
import type { Celebration } from "../rules/seasons";
import type { Sound } from "../sound";
import { Store } from "@/call/store";
import type { Steering, Walker } from "../walker";
import type { FollowCamera } from "../follow-camera";
import type { Input } from "../input";
import type { Island } from "../world/island";
import type { Offer, Quests } from "./quests";

export interface PathView {
  role: Role;
  icon: string;
  title: string;
  text: string;
  count: string | null;
  /** Steps that are done, and all of them. */
  mine: { done: number; all: number };
  theirs: { done: number; all: number };
  /** Whoever walks the other path, if they are here. */
  partner: string | null;
}

/** A note that waits for you. The arrow is in play/notes.ts. */
export interface NoteView {
  icon: string;
  title: string;
  text: string;
  more: number;
}

export interface ScreenState {
  partners: { id: string; name: string; isAway: boolean }[];
  records: Records;
  /** Somebody asks you to do something together. */
  invite: { name: string; kind: PairKind } | null;
  /** You have asked, and wait for an answer. */
  asked: { name: string; kind: PairKind } | null;
  pair: PairKind | null;
  /** A clock at the top of the screen. */
  clock: { icon: string; text: string; seconds: number } | null;
  /** Covers the island while you count in hide and seek. */
  cover: { title: string; text: string; seconds: number } | null;
  fishing: "waiting" | "bite" | null;
  isHome: boolean;
  /** A piece of furniture that you are moving. */
  placing: { id: string; name: string } | null;
  /** A bar at the top of the screen, such as how much water is in the boat. share is from 0 to 1, or null for the words alone. */
  gauge: { icon: string; text: string; share: number | null } | null;
  /** You are in the balloon: whether you steer it, whether it is in the air, and how many metres up. */
  flying: { isPilot: boolean; isUp: boolean; metres: number } | null;
  /** Your own path, and how far your partner is on the other one. */
  path: PathView | null;
  /** Your partner has left you something. */
  note: NoteView | null;
  /** You are at the fire, with the recipes open. */
  isCooking: boolean;
  /** What is on the fire, and since when (performance.now). */
  cooking: { dish: string; since: number } | null;
  /** You sit by this fire. With somebody next to you there is something to talk about. */
  fireside: { fire: string; with: string | null; question: string | null } | null;
  /** What the last meal does, and until when (Date.now). */
  effect: { id: string; until: number } | null;
  /** You sleep: the screen gets dark, with a few words. */
  dream: string | null;
  /**
   * You look at the stars. The lines of the drawing you are both working on, the star you go on from
   * and that of your partner, who is with you, something to read, and whether a star is falling.
   */
  gazing: { draft: [number, number][]; last: number | null; theirs: number | null; with: string | null; words: string | null; canWish: boolean } | null;
  /** You dance. Steps are numbers from DANCE_STEPS in rules/dancing.ts; share is how far the song is,
   * call is the step that the band calls for, and streak how often in a row you were in step. */
  dance: { song: string; mine: number; theirs: number | null; inStep: number; share: number; call: number | null; streak: number } | null;
  celebrations: Celebration[];
  /** Counts up when the album has changed, and when you have just taken a photo. */
  photos: number;
  flashes: number;
}

export const emptyScreen = (records: Records): ScreenState => ({
  partners: [], records, invite: null, asked: null, pair: null, clock: null, cover: null, fishing: null, isHome: false, placing: null, gauge: null, flying: null, path: null, note: null, isCooking: false, cooking: null, fireside: null, effect: null, dream: null, gazing: null, dance: null, celebrations: [], photos: 0, flashes: 0,
});

/** Changes that both of you can make, see rules/records.ts. */
export class Shared {
  private records: Map<string, Entry>;
  private readonly watchers: (() => void)[] = [];

  constructor(saved: Records, private readonly person: string, private readonly screen: Store<ScreenState>, private readonly onSave: (records: Records) => void, private readonly onChange: (records: Records) => void) {
    this.records = new Map(saved);
  }

  get all(): Records {
    return this.records;
  }

  watch(watcher: () => void) {
    this.watchers.push(watcher);
  }

  change<K extends Kind>(kind: K, id: string, value: Value | null) {
    const key = `${kind}-${id}`;
    // Always later than what it replaces, even if a clock went backwards
    const at = Math.max(Date.now(), (this.records.get(key)?.at ?? 0) + 1);
    const news = new Map<string, Entry>([[key, { value, at, by: this.person }]]);
    this.onChange(news);
    this.join(news);
  }

  join(news: Records) {
    const all = joinRecords(this.records, news);
    if (JSON.stringify(packRecords(all)) === JSON.stringify(packRecords(this.records))) return;
    this.records = all;
    this.onSave(all);
    this.screen.show({ records: all });
    this.watchers.forEach((watcher) => watcher());
  }

  list<K extends Kind>(kind: K) {
    return listRecords(this.records, kind);
  }

  read<K extends Kind>(kind: K, id: string) {
    return readRecord(this.records, kind, id);
  }
}

export interface Stage {
  scene: THREE.Scene;
  island: Island;
  me: Walker;
  partners: Partners;
  quests: Quests;
  sound: Sound;
  shared: Shared;
  screen: Store<ScreenState>;
  /** Your name, and an ID that stays the same on this device. */
  name: string;
  person: string;
  view: FollowCamera;
  input: Input;
  /** Milliseconds that the island's clock is ahead of the real one, after sleeping through the night.
   * mood is a time of day (0 to 1) that only you see for a while, such as a sunset; the sky glides there and back. */
  clock: { ahead: number; mood: number | null };
  /** Today's wish for two comes true, if it is this one. */
  grant(pairWish: string): void;
}

export interface Frame {
  dt: number;
  seconds: number;
  /** 0 by day, 1 at night. */
  dark: number;
  camera: THREE.Vector3;
  /** Where you want to go. */
  steering: Steering;
  /** You have just meowed, barked or roared. */
  isSpeaking: boolean;
}

/** One part of the game, such as fishing or the cottage. */
export interface Part {
  /** May change where you go, for example when you hold tails. */
  update(frame: Frame): Steering | void;
  offers?(): Offer[];
  /** Points the arrow somewhere for a while. */
  readonly target?: { x: number; z: number } | null;
  /** Another player has left the island. */
  onGone?(id: string): void;
  dispose(): void;
}

/** For whoever doesn't steer: walk beside the one who does, on the side where you are. */
export function walkAlong(from: THREE.Vector3, partner: Partner, apart: number): Steering | null {
  const { speed } = partner.motion;
  if (speed < 0.25) return null;
  const [sin, cos] = [Math.sin(partner.heading), Math.cos(partner.heading)];
  const dx = from.x - partner.position.x, dz = from.z - partner.position.z;
  const side = dx * cos - dz * sin >= 0 ? 1 : -1;
  // A little ahead of where it is drawn, because the news of it is a moment old
  const lead = speed * 0.25;
  const x = partner.position.x + cos * side * apart + sin * lead - from.x, z = partner.position.z - sin * side * apart + cos * lead - from.z;
  const gap = Math.hypot(x, z) || 1;
  const pace = Math.min(1, gap * 0.9);
  // Keep in step, and close the gap
  const wantedX = sin * 0.75 + (x / gap) * pace, wantedZ = cos * 0.75 + (z / gap) * pace;
  const length = Math.max(1, Math.hypot(wantedX, wantedZ));
  return { x: wantedX / length, z: wantedZ / length, isRunning: speed > 2.4 || gap > 1.6, isJumping: false };
}

/** Keeps two animals together that hold on to each other: whoever strays is drawn back. */
export function stayClose(steering: Steering, from: THREE.Vector3, to: THREE.Vector3, near: number, far: number): Steering {
  const dx = to.x - from.x, dz = to.z - from.z;
  const gap = Math.hypot(dx, dz) || 1;
  const pull = Math.max(0, Math.min(1, (gap - near) / (far - near)));
  const x = steering.x * (1 - 0.6 * pull) + (dx / gap) * pull, z = steering.z * (1 - 0.6 * pull) + (dz / gap) * pull;
  const length = Math.max(1, Math.hypot(x, z));
  return { ...steering, x: x / length, z: z / length, isRunning: steering.isRunning && pull < 0.6, isJumping: steering.isJumping && pull < 0.3 };
}
