// Going in and out of your cottage, and moving the furniture about.

import * as THREE from "three";
import { COTTAGE, FURNITURE, ROOM, insideRoom, type Furniture } from "../rules/pastimes";
import type { PlaceValue } from "../rules/records";
import { box, type Solid } from "../rules/solids";
import { Solids } from "../rules/solids";
import { Builder, makeBuildingMaterials } from "../world/builder";
import { COTTAGE_DOOR, ROOM_DOOR, buildRoom } from "../world/cottage";
import { FURNITURE_SHAPES } from "./furniture-shapes";
import { freeItem } from "./item-shapes";
import type { Offer } from "./quests";
import type { Frame, Part, Shared, Stage } from "./stage";

/** Where things stand before anybody has moved them. */
const AT_FIRST: Record<string, PlaceValue> = { rug: { x: 0, z: 0.4, turn: 0 }, bed: { x: -4.6, z: -3.2, turn: 0.5 } };

/** Where the basket for two stands, and how high you lie in it. Null while it is put away. */
export function basketSpot(shared: Shared): { x: number; y: number; z: number; turn: number } | null {
  const at = shared.all.has("home-bed") ? shared.read("home", "bed") : AT_FIRST.bed;
  if (!at) return null;
  const { x, z } = insideRoom(at.x, at.z, FURNITURE.find((item) => item.id === "bed")!.size, at.turn);
  return { x: COTTAGE.x + x, y: ROOM.y + 0.2, z: COTTAGE.z + z, turn: at.turn };
}

interface Placed {
  item: Furniture;
  at: PlaceValue;
  object: THREE.Object3D;
  solid: Solid | null;
}

export class Home implements Part {
  private readonly materials = makeBuildingMaterials();
  private readonly room: THREE.Object3D;
  private readonly glow = new THREE.PointLight("#ffd9a0", 0, 16, 1.2);
  private readonly placed = new Map<string, Placed>();
  private moving: { item: Furniture; object: THREE.Object3D; turn: number } | null = null;
  private isHome = false;
  private readonly picture: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  constructor(private readonly stage: Stage, private readonly onMove: (heading: number) => void) {
    const b = new Builder(stage.island.solids);
    buildRoom(b);
    this.room = b.finish(this.materials);
    this.materials.glow.emissiveIntensity = 0.35;
    this.glow.position.set(COTTAGE.x, ROOM.y + 3.3, COTTAGE.z);
    stage.scene.add(this.room, this.glow);
    this.picture = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.74), new THREE.MeshBasicMaterial({ color: "#cfc4b0" }));
    this.picture.position.set(0, 1.09, 0.062);
    stage.shared.watch(() => this.refresh());
    this.refresh();
  }

  /** What hangs in the picture frame. */
  setPicture(url: string) {
    new THREE.TextureLoader().load(url, (map) => {
      map.colorSpace = THREE.SRGBColorSpace;
      this.picture.material.map?.dispose();
      this.picture.material.map = map;
      this.picture.material.color.set("#ffffff");
      this.picture.material.needsUpdate = true;
    });
  }

  private placeOf(item: Furniture): PlaceValue | null {
    const { shared, quests } = this.stage;
    if (!item.isOwned(quests.read().marks)) return null;
    if (shared.all.has(`home-${item.id}`)) return shared.read("home", item.id);
    return AT_FIRST[item.id] ?? null;
  }

  private make(item: Furniture): THREE.Object3D {
    const b = new Builder(new Solids());
    FURNITURE_SHAPES[item.id](b);
    const object = b.finish(this.materials);
    if (item.id === "picture") object.add(this.picture);
    this.stage.scene.add(object);
    return object;
  }

  private free(object: THREE.Object3D) {
    this.picture.removeFromParent(); // it is used again
    freeItem(object, this.materials);
  }

  /** Brings the room in line with what was changed, here or on the other device. */
  refresh() {
    const { solids } = this.stage.island;
    for (const item of FURNITURE) {
      const at = this.moving?.item === item ? null : this.placeOf(item);
      const old = this.placed.get(item.id);
      if (old && at && old.at.x === at.x && old.at.z === at.z && old.at.turn === at.turn) continue;
      if (old) {
        this.free(old.object);
        if (old.solid) solids.remove(old.solid);
        this.placed.delete(item.id);
      }
      if (!at) continue;
      const object = this.make(item);
      const { x, z } = insideRoom(at.x, at.z, item.size, at.turn);
      object.position.set(COTTAGE.x + x, ROOM.y, COTTAGE.z + z);
      object.rotation.y = at.turn;
      let solid: Solid | null = null;
      if (item.size) {
        solid = box(COTTAGE.x + x, COTTAGE.z + z, item.size[0], item.size[1], ROOM.y, ROOM.y + (item.top ?? 1.4), at.turn);
        solids.add(solid);
      }
      this.placed.set(item.id, { item, at, object, solid });
    }
  }

  // ── moving furniture ──────────────────────────────────────────────────────
  /** Takes a piece out of the cupboard, or up from the floor. */
  pickUp(id: string) {
    const item = FURNITURE.find((f) => f.id === id);
    if (!item || !this.isHome || !item.isOwned(this.stage.quests.read().marks)) return;
    this.putDown();
    const turn = this.placeOf(item)?.turn ?? 0;
    this.moving = { item, object: this.make(item), turn };
    this.refresh();
    this.stage.screen.show({ placing: { id: item.id, name: item.name } });
    this.stage.sound.play("jump");
  }

  turn() {
    if (this.moving) this.moving.turn = (this.moving.turn + Math.PI / 4) % (Math.PI * 2);
  }

  putDown() {
    const { moving } = this;
    if (!moving) return;
    this.finishMoving({ ...this.spotAhead(moving.item, moving.turn), turn: moving.turn });
  }

  putAway() {
    this.finishMoving(null);
  }

  private finishMoving(place: PlaceValue | null) {
    const { moving } = this;
    if (!moving) return;
    this.moving = null;
    this.free(moving.object);
    this.stage.screen.show({ placing: null });
    this.stage.shared.change("home", moving.item.id, place);
    this.refresh();
    this.stage.sound.play("heart");
  }

  private spotAhead(item: Furniture, turn: number): { x: number; z: number } {
    const { me } = this.stage;
    const reach = 0.75 + Math.max(...(item.size ?? [0.6, 0.6])) / 2;
    const spot = insideRoom(me.position.x + Math.sin(me.heading) * reach - COTTAGE.x, me.position.z + Math.cos(me.heading) * reach - COTTAGE.z, item.size, turn);
    const round = (v: number) => Math.round(v * 100) / 100;
    return { x: round(spot.x), z: round(spot.z) };
  }

  // ── in and out ────────────────────────────────────────────────────────────
  private go(isIn: boolean) {
    const { me, sound, screen } = this.stage;
    if (!isIn) this.putDown();
    const heading = isIn ? Math.PI : COTTAGE.yaw;
    if (isIn) me.placeAt(ROOM_DOOR.x, ROOM_DOOR.z, ROOM.y);
    else me.placeAt(COTTAGE_DOOR.x, COTTAGE_DOOR.z);
    me.heading = heading;
    this.isHome = isIn;
    screen.show({ isHome: isIn });
    sound.play("heart");
    this.onMove(heading);
  }

  offers(): Offer[] {
    const { me } = this.stage;
    const { x, y, z } = me.position;
    if (!this.isHome) {
      const distance = Math.hypot(x - COTTAGE_DOOR.x, z - COTTAGE_DOOR.z);
      return distance < 1.9 && y < ROOM.y - 100 ? [{ distance, action: "Go inside", use: () => this.go(true) }] : [];
    }
    if (me.seat) return []; // asleep in the basket
    if (this.moving) return [{ distance: -1, action: "Put it here", use: () => this.putDown() }];
    const offers: Offer[] = [];
    const toDoor = Math.hypot(x - ROOM_DOOR.x, z - ROOM_DOOR.z);
    if (toDoor < 1.3) offers.push({ distance: toDoor, action: "Go outside", use: () => this.go(false) });
    for (const { item, object } of this.placed.values()) {
      const distance = Math.hypot(x - object.position.x, z - object.position.z);
      const reach = item.size ? Math.max(...item.size) / 2 + 0.75 : 0.7;
      if (distance < reach) offers.push({ distance: distance + (item.size ? 1 : 3), action: `Move: ${item.name}`, use: () => this.pickUp(item.id) });
    }
    return offers;
  }

  update({ seconds }: Frame) {
    const { me } = this.stage;
    // Also true after a reload, or when somebody was moved by other means
    const isHome = me.position.y > ROOM.y - 50;
    if (isHome !== this.isHome) {
      this.isHome = isHome;
      this.stage.screen.show({ isHome });
    }
    const near = me.position.y > ROOM.y - 100;
    this.room.visible = near;
    this.glow.intensity = near ? 13 + Math.sin(seconds * 6) * 0.4 : 0;
    this.placed.forEach(({ object }) => { object.visible = near; });
    const { moving } = this;
    if (!moving) return;
    const { x, z } = this.spotAhead(moving.item, moving.turn);
    moving.object.position.set(COTTAGE.x + x, ROOM.y + 0.16 + 0.05 * Math.sin(seconds * 4), COTTAGE.z + z);
    moving.object.rotation.y = moving.turn;
  }

  dispose() {
    this.placed.forEach(({ object }) => this.free(object));
    if (this.moving) this.free(this.moving.object);
    this.room.removeFromParent();
    this.room.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.glow.removeFromParent();
    this.glow.dispose();
    this.picture.geometry.dispose();
    this.picture.material.map?.dispose();
    this.picture.material.dispose();
    this.materials.plain.dispose();
    this.materials.glow.dispose();
  }
}
