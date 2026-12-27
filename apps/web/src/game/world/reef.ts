// What there is to see under water, between the two islands. It is only drawn while the camera
// is under water itself: from above, the sea hides it all.

import type { Site, WorldPart } from "./island";
import { makeCreatures } from "./reef/creatures";
import { growGarden } from "./reef/garden";
import { makeWater } from "./reef/water";
import { buildWreck } from "./reef/wreck";
import { REEF } from "../rules/reef";

const SEEN_FROM = 55; // metres from the edge of the reef

export function fillReef({ scene, solids, maps, sky }: Site): WorldPart {
  const [garden, wreck, creatures, water] = [growGarden(solids, sky), buildWreck(solids, sky), makeCreatures(sky), makeWater(maps, sky)];
  const parts = [garden, wreck, creatures];
  [...parts, water].forEach(({ group }) => {
    group.visible = false;
    scene.add(group);
  });
  return {
    update(moment) {
      const { x, y, z } = moment.camera.position;
      const isUnder = y < 0 && moment.focus.y < 100;
      water.group.visible = isUnder;
      if (isUnder) water.update(moment.camera);
      const away = Math.max(Math.abs(x - REEF.x), Math.abs(z - REEF.z)) - REEF.size / 2;
      const isNear = isUnder && away < SEEN_FROM;
      parts.forEach(({ group }) => { group.visible = isNear; });
      if (isNear) creatures.update(moment);
    },
    dispose() {
      [...parts, water].forEach((part) => {
        part.group.removeFromParent();
        part.dispose();
      });
    },
  };
}
