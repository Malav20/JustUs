// Bramble's island: puts its harbour, landmarks and plants together.

import { SHORE, SHORE_PLACES, SHORE_SPOTS } from "../../rules/shore";
import type { Site, WorldPart } from "../island";
import { growPlants } from "../plants";
import { buildBeacon } from "./beacon";
import { buildBoathouse } from "./boathouse";
import { buildCamp } from "./camp";
import { fillCliffs } from "./cliffs";
import { buildField } from "./fields";
import { buildGorge } from "./gorge";
import { SHORE_FLORA } from "./growth";
import { buildHarbour, buildPier } from "./harbour";
import { buildTree } from "./tree";
import { buildFalls, buildSpring } from "./waters";

/** Every spot that somebody may have to reach, whatever list it is in. */
const SPOTS = Object.values(SHORE_SPOTS).flatMap((spots) => ("x" in spots ? [spots] : Object.values(spots))) as { x: number; z: number }[];

export function buildShore(site: Site): WorldPart {
  const { scene, solids, sky, maps } = site;
  /** Too small to be seen from across the sea. */
  const details = [site.build((b) => buildPier(b)), site.build((b) => buildCamp(b))];
  site.build((b) => buildHarbour(b, maps));
  const parts = [buildTree(site), buildBeacon(site), buildBoathouse(site), buildField(site), buildFalls(site), buildSpring(site), buildGorge(site)];
  maps.clear(SHORE_PLACES.boathouse.x, SHORE_PLACES.boathouse.z + 2.8, 9, 6.4, 0);
  maps.clear(SHORE_PLACES.tree.x, SHORE_PLACES.tree.z, 6.4, 6.4, 0); // no grass in the hollow tree
  maps.clear(SHORE_PLACES.source.x, SHORE_PLACES.source.z, 4.6, 5.4, 0); // nor in the source
  fillCliffs(solids, { x: SHORE.x - 92, z: SHORE.z + 4 }, { x: SHORE.x + 24, z: SHORE.z + 92 });
  const plants = growPlants(scene, solids, sky, [...site.keepClear, ...SPOTS], SHORE_FLORA, site.trees?.take);

  return {
    update(moment) {
      const isNear = moment.isNear("shore");
      details.forEach((group) => { group.visible = isNear; });
      plants.setNear(isNear);
      parts.forEach((part) => part.update(moment));
    },
    dispose() {
      plants.dispose();
      parts.forEach((part) => part.dispose());
    },
  };
}
