// Lets a leg reach for a spot: the upper and the lower bone turn so that the paw gets there, and the
// knee or elbow stays on the side where it was.

import * as THREE from "three";

const { Vector3, Quaternion } = THREE;
const [upper, lower, to, side, across, knee, was, is] = Array.from({ length: 8 }, () => new Vector3());
const swing = new Quaternion();

/**
 * hip, bend and paw are where the joints are now; bend and paw are moved to where they end up.
 * The two turns are how the bones point in the world of the animal, and are turned along.
 */
export function reachFor(goal: THREE.Vector3, hip: THREE.Vector3, bend: THREE.Vector3, paw: THREE.Vector3, upperTurn: THREE.Quaternion, lowerTurn: THREE.Quaternion) {
  const long = upper.subVectors(bend, hip).length(), short = lower.subVectors(paw, bend).length();
  to.subVectors(paw, hip).normalize();
  side.crossVectors(to, upper);
  // A leg that is quite straight bends in the way of the body
  if (side.lengthSq() < 1e-9) side.set(1, 0, 0);
  side.normalize();
  was.copy(to);
  to.subVectors(goal, hip);
  const reach = Math.max(Math.abs(long - short) + 1e-4, Math.min((long + short) * 0.998, to.length()));
  to.normalize();
  side.applyQuaternion(swing.setFromUnitVectors(was, to));
  across.crossVectors(side, to).normalize();
  const cos = Math.max(-1, Math.min(1, (long * long + reach * reach - short * short) / (2 * long * reach)));
  knee.copy(hip).addScaledVector(to, long * cos).addScaledVector(across, long * Math.sqrt(1 - cos * cos));
  is.subVectors(knee, hip).normalize();
  upperTurn.premultiply(swing.setFromUnitVectors(was.copy(upper).normalize(), is));
  bend.copy(knee);
  paw.copy(hip).addScaledVector(to, reach);
  is.subVectors(paw, knee).normalize();
  lowerTurn.premultiply(swing.setFromUnitVectors(was.copy(lower).normalize(), is));
}
