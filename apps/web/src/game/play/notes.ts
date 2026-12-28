// Letters and flowers that you leave on the island for each other.

import * as THREE from "three";
import { tellOfNotes, unreadFor, wayToNote, type WayToNote } from "../rules/letters";
import { NOTE_LENGTH, type NoteValue } from "../rules/records";
import { groundHeight } from "../rules/terrain";
import { Solids } from "../rules/solids";
import { Builder, makeBuildingMaterials } from "../world/builder";
import { Beacons } from "./beacon";
import { freeItem } from "./item-shapes";
import type { Compass, Offer } from "./quests";
import type { Frame, Part, Stage } from "./stage";

const MOST_NOTES = 40;
const REACH = 1.9;
const CHECK_S = 0.4;

const SHAPES: Record<NoteValue["kind"], (b: Builder) => void> = {
  letter(b) {
    b.box(0, -0.2, 0, 0.62, 0.42, 0.05, "#fff6e2");
    const flap = new THREE.BufferGeometry().setFromPoints([[-0.31, 0.22, 0.035], [0, -0.02, 0.045], [0.31, 0.22, 0.035]].map((p) => new THREE.Vector3(...(p as [number, number, number]))));
    b.shape(flap, 0, 0, 0, "#f0dcb4");
    b.ball(0, 0, 0.05, 0.06, "#e0455a", [1, 1, 0.5]);
  },
  rose(b) {
    b.tube(0, -0.45, 0, 0.018, 0.014, 0.72, "#4f8f3a", {}, 6);
    for (const s of [-1, 1]) b.ball(s * 0.09, -0.12 + s * 0.05, 0, 0.08, "#5f9a45", [1.3, 0.35, 0.7], { roll: s * 0.5 });
    b.ball(0, 0.34, 0, 0.13, "#d92f48", [1, 0.95, 1]);
    for (let i = 0; i < 5; i++) b.ball(Math.cos(i * 1.26) * 0.09, 0.3, Math.sin(i * 1.26) * 0.09, 0.09, i % 2 ? "#ee4a62" : "#c92540", [1, 0.9, 1]);
  },
  tulip(b) {
    b.tube(0, -0.45, 0, 0.018, 0.014, 0.7, "#5f9a45", {}, 6);
    for (const s of [-1, 1]) b.ball(s * 0.08, -0.2, 0, 0.17, "#6fae48", [0.25, 1.2, 0.5], { roll: -s * 0.35 });
    for (let i = 0; i < 4; i++) b.ball(Math.cos(i * 1.57) * 0.055, 0.34, Math.sin(i * 1.57) * 0.055, 0.12, i % 2 ? "#ffb347" : "#ff9a3c", [0.7, 1.35, 0.7]);
  },
  heart(b) {
    const heart = new THREE.Shape();
    heart.moveTo(0, -1).bezierCurveTo(-1.6, 0.2, -0.9, 1.25, 0, 0.5).bezierCurveTo(0.9, 1.25, 1.6, 0.2, 0, -1);
    b.shape(new THREE.ExtrudeGeometry(heart, { depth: 0.3, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, -0.15).scale(0.24, 0.24, 0.24), 0, 0, 0, "#f2506e");
  },
};

export class Notes implements Part {
  /** Which way the nearest note is that you haven't read. */
  readonly compass: { current: Compass | null } = { current: null };
  private readonly materials = makeBuildingMaterials();
  private readonly objects = new Map<string, THREE.Object3D>();
  private readonly beacons: Beacons;
  private readonly beacon: THREE.Mesh;
  private notes: [string, NoteValue][] = [];
  private way: WayToNote | null = null;
  private untilCheck = 0;
  private readonly told = new Set<string>();
  /** Notes of yours that were read, to tell you once you are in. */
  private readCount = 0;

  constructor(private readonly stage: Stage) {
    this.beacons = new Beacons(stage.scene, "#7dd3fc");
    this.beacon = this.beacons.put(new THREE.Vector3());
    this.beacon.visible = false;
    stage.shared.watch(() => this.refresh());
    this.refresh();
  }

  private isMine(note: NoteValue): boolean {
    return note.from === this.stage.name;
  }

  private refresh() {
    const before = new Map(this.notes);
    this.notes = this.stage.shared.list("note");
    const ids = new Set(this.notes.map(([id]) => id));
    for (const [id, object] of this.objects) {
      if (ids.has(id)) continue;
      freeItem(object, this.materials);
      this.objects.delete(id);
    }
    for (const [id, note] of this.notes) {
      if (this.isMine(note) && note.isRead && before.get(id) && !before.get(id)!.isRead) this.readCount++;
      if (this.objects.has(id)) continue;
      const b = new Builder(new Solids());
      SHAPES[note.kind](b);
      const object = b.finish(this.materials);
      object.position.set(note.x, note.y, note.z);
      this.stage.scene.add(object);
      this.objects.set(id, object);
    }
    this.untilCheck = 0;
  }

  /** Says what is new, as soon as you are there to hear it. */
  private tell() {
    const { quests, sound, name, input } = this.stage;
    if (input.isPaused) return;
    if (this.readCount) quests.toast("💌", this.readCount > 1 ? `${this.readCount} of your notes have been read` : "Your note has been read");
    this.readCount = 0;
    const found = unreadFor(name, this.notes).filter(([id]) => !this.told.has(id));
    if (!found.length) return;
    found.forEach(([id]) => this.told.add(id));
    quests.toast("💌", tellOfNotes(found.map(([, note]) => note)));
    sound.play("letter");
  }

  private check() {
    const { me, name, screen } = this.stage;
    this.tell();
    this.way = wayToNote(name, this.notes, me.position);
    const { way } = this;
    this.beacon.visible = way !== null;
    if (way) this.beacon.position.set(way.note.x, way.note.y - 0.48, way.note.z);
    const before = screen.read().note;
    // The same words are no news
    if (way && before && before.title === way.title && before.text === way.text && before.more === way.more) return;
    screen.show({ note: way && { icon: way.icon, title: way.title, text: way.text, more: way.more } });
  }

  private aim() {
    const { me, view } = this.stage;
    if (!this.way) {
      this.compass.current = null;
      return;
    }
    const x = this.way.to.x - me.position.x, z = this.way.to.z - me.position.z;
    const turn = view.yaw - Math.atan2(x, z);
    this.compass.current = { turn: Math.atan2(Math.sin(turn), Math.cos(turn)), metres: Math.hypot(x, z) };
  }

  /** Puts a note down in front of you. */
  leave(kind: NoteValue["kind"], text: string) {
    const { me, island, shared, quests, sound, name } = this.stage;
    const words = text.trim().slice(0, NOTE_LENGTH);
    if (kind === "letter" && !words) return;
    if (this.notes.length >= MOST_NOTES) return quests.toast("💌", "The island is full of notes. Take an old one down first");
    const x = me.position.x + Math.sin(me.heading) * 0.95, z = me.position.z + Math.cos(me.heading) * 0.95;
    const floor = Math.max(groundHeight(x, z), island.solids.floorAt(x, z, me.position.y + 0.3));
    // Over an edge or in the water it lies at your feet instead
    const isFine = Math.abs(floor - me.position.y) < 1.2 && floor > 0;
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    shared.change("note", id, {
      kind, text: words, from: name, written: Date.now(), isRead: false,
      x: isFine ? x : me.position.x, y: (isFine ? floor : me.position.y) + 0.48, z: isFine ? z : me.position.z,
    });
    sound.play("letter");
    quests.sparkles.burst(x, me.position.y + 0.6, z, ["#ff9fb4", "#ffffff"], 18, 1.6);
    quests.toast("💌", "Left it here. An arrow will show the way to it");
  }

  takeDown(id: string) {
    this.stage.shared.change("note", id, null);
  }

  offers(): Offer[] {
    const { me } = this.stage;
    return this.notes.flatMap(([id, note]) => {
      const distance = Math.hypot(me.position.x - note.x, me.position.y + 0.48 - note.y, me.position.z - note.z);
      if (distance > REACH) return [];
      const isMine = this.isMine(note);
      return [{ distance: distance + (isMine ? 0.8 : 0), action: isMine ? "Look at your note" : `Read ${note.from || "a friend"}'s note`, use: () => this.open(id, note, isMine) }];
    });
  }

  private open(id: string, note: NoteValue, isMine: boolean) {
    const { quests, shared, sound } = this.stage;
    sound.play("letter");
    quests.open({ kind: "note", id, note, isMine });
    if (!isMine && !note.isRead) shared.change("note", id, { ...note, isRead: true });
  }

  /** The server can't be reached, so nobody else can see your notes for now. */
  tellOfTrouble() {
    this.stage.quests.toast("📮", "Your note is safe here, but couldn't be sent yet. It will try again");
  }

  update({ dt, seconds, camera }: Frame) {
    this.untilCheck -= dt;
    if (this.untilCheck < 0) {
      this.untilCheck = CHECK_S;
      this.check();
    }
    this.aim();
    this.beacons.shimmer(seconds);
    Beacons.thin(this.beacon, camera);
    for (const [id, note] of this.notes) {
      const object = this.objects.get(id)!;
      object.visible = camera.distanceTo(object.position) < 60;
      if (!object.visible || note.kind === "rose" || note.kind === "tulip") continue;
      object.position.y = note.y + 0.07 * Math.sin(seconds * 2 + note.x);
      object.rotation.y = seconds * (note.isRead || this.isMine(note) ? 0.25 : 1.1);
    }
  }

  dispose() {
    this.beacon.removeFromParent();
    this.beacons.dispose();
    this.objects.forEach((object) => freeItem(object, this.materials));
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}
