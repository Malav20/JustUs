// Eyes, eyelids, nose, whiskers, tongue and collar.

import * as THREE from "three";
import type { Coat } from "./coats";
import type { Skeleton, Vec } from "./skeleton";

const LID_OPEN = -0.95;
const LID_CLOSED = 0.62;

function eyeTexture(color: string, isRound: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#120d0b";
  g.fillRect(0, 0, 256, 256);

  const iris = new THREE.Color(color);
  const css = (c: THREE.Color) => `#${c.getHexString()}`;
  const glow = g.createRadialGradient(128, 158, 10, 128, 128, 108);
  glow.addColorStop(0, css(iris.clone().lerp(new THREE.Color("#fff6c8"), 0.55)));
  glow.addColorStop(0.55, css(iris));
  glow.addColorStop(1, css(iris.clone().multiplyScalar(0.35)));
  g.fillStyle = glow;
  g.beginPath();
  g.arc(128, 128, 118, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = "#0c0908";
  g.beginPath();
  if (isRound) g.arc(128, 128, 62, 0, Math.PI * 2);
  else g.ellipse(128, 128, 46, 80, 0, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = "rgba(255,255,255,0.96)";
  g.beginPath();
  g.ellipse(97, 82, 25, 28, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.65)";
  g.beginPath();
  g.arc(160, 168, 11, 0, Math.PI * 2);
  g.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** A ball whose picture is projected from the front. */
function eyeballGeometry(radius: number): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(radius, 28, 20);
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i) / radius / 2 + 0.5, position.getY(i) / radius / 2 + 0.5);
  }
  return geometry;
}

export interface Face {
  /** 0 is wide open, 1 is shut. */
  setLids(closed: number): void;
  /** For the tongue: how far the mouth is open, and seconds that keep counting. */
  setMouth(open: number, time: number): void;
  setCollar(color: string | null): void;
  setDetail(isClose: boolean): void;
  dispose(): void;
}

export function makeFace(coat: Coat, eyeColor: string, collarColor: string | null, bones: THREE.Bone[], skeleton: Skeleton): Face {
  const { measures } = skeleton;
  const isDog = coat.species === "dog";
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(thing: T): T => (trash.push(thing), thing);
  const paint = (options: THREE.MeshStandardMaterialParameters) => keep(new THREE.MeshStandardMaterial(options));
  /** Fixes something to a bone, at a point of the resting body. */
  const place = (object: THREE.Object3D, bone: string, [x, y, z]: Vec) => {
    const from = skeleton.at(bone);
    object.position.set(x - from[0], y - from[1], z - from[2]);
    bones[skeleton.index(bone)].add(object);
  };

  // Eyes
  const radius = measures.eyeRadius;
  const picture = keep(eyeTexture(eyeColor, isDog));
  const eyeMaterial = paint({ map: picture, roughness: 0.12, emissive: 0xffffff, emissiveMap: picture, emissiveIntensity: 0.22 });
  const ball = keep(eyeballGeometry(radius));
  const lidShape = keep(new THREE.SphereGeometry(radius * 1.04, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2));
  const lashShape = keep(new THREE.TorusGeometry(radius * 1.04, 0.0036, 6, 32));
  const lashMaterial = paint({ color: "#1c1210", roughness: 0.9 });
  const lids: THREE.Object3D[] = [];
  const sockets: THREE.Object3D[] = [];
  [1, -1].forEach((side, i) => {
    const socket = new THREE.Group();
    place(socket, "head", [measures.eye[0] * side, measures.eye[1], measures.eye[2]]);
    socket.rotation.set(-0.03, 0.2 * side, 0);
    socket.add(new THREE.Mesh(ball, eyeMaterial));
    const lid = new THREE.Group();
    lid.add(new THREE.Mesh(lidShape, paint({ color: new THREE.Color(coat.lids[i]).multiplyScalar(0.8), roughness: 1 })));
    const lash = new THREE.Mesh(lashShape, lashMaterial);
    lash.rotation.x = Math.PI / 2;
    lid.add(lash);
    // A dog's outer corners hang a little, which makes it look kind
    if (isDog) lid.rotation.z = -0.16 * side;
    socket.add(lid);
    lids.push(lid);
    sockets.push(socket);
  });

  // Nose: a ball squeezed into a soft triangle
  const noseShape = keep(new THREE.SphereGeometry(1, 16, 12));
  const nosePoints = noseShape.getAttribute("position");
  for (let i = 0; i < nosePoints.count; i++) {
    nosePoints.setX(i, nosePoints.getX(i) * (0.72 + (isDog ? 0.2 : 0.4) * nosePoints.getY(i)));
  }
  noseShape.computeVertexNormals();
  const nose = new THREE.Mesh(noseShape, paint({ color: coat.nose, roughness: isDog ? 0.3 : 0.45 }));
  if (isDog) nose.scale.set(0.034, 0.023, 0.022);
  else nose.scale.set(0.02, 0.0125, 0.012);
  place(nose, "head", isDog ? [0, 0.772, 0.69] : [0, 0.602, 0.589]);

  const whiskers = isDog ? null : makeWhiskers(coat.id === "white", keep);
  if (whiskers) place(whiskers, "head", [0, 0, 0]);

  // Tongue: it lies in the lower jaw and hangs out over the edge
  const tongue = new THREE.Group();
  if (isDog) {
    const tongueShape = keep(new THREE.SphereGeometry(1, 18, 14));
    const points = tongueShape.getAttribute("position");
    for (let i = 0; i < points.count; i++) {
      const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)];
      const drop = Math.max(0, z - 0.1);
      points.setXYZ(i, x * 0.021, y * 0.0065 - drop * drop * 0.05 - (1 - Math.abs(x)) * 0.002, z * 0.062);
    }
    tongueShape.computeVertexNormals();
    tongue.add(new THREE.Mesh(tongueShape, paint({ color: "#ef8793", roughness: 0.4 })));
    place(tongue, "jaw", [0, 0.702, 0.625]);
  }

  // Collar with a bell for cats, and a tag for dogs
  const collar = new THREE.Group();
  collar.rotation.x = 0.55;
  const collarMaterial = paint({ roughness: 0.55 });
  const band = new THREE.Mesh(keep(new THREE.TorusGeometry(isDog ? 0.13 : 0.117, isDog ? 0.0135 : 0.0125, 10, 40)), collarMaterial);
  band.rotation.x = Math.PI / 2;
  band.scale.z = 1.5;
  const gold = paint({ color: "#f2c14e", metalness: 0.65, roughness: 0.28 });
  const charm = new THREE.Mesh(
    keep(isDog ? new THREE.CylinderGeometry(0.026, 0.026, 0.005, 24).rotateX(Math.PI / 2) : new THREE.SphereGeometry(0.021, 16, 12)),
    gold,
  );
  charm.position.set(0, isDog ? -0.034 : -0.022, isDog ? 0.172 : 0.128);
  collar.add(band, charm);
  collar.traverse((o) => { o.castShadow = true; });
  place(collar, "neck", isDog ? [0, 0.6, 0.335] : [0, 0.486, 0.308]);

  const face: Face = {
    setLids(closed) {
      const angle = THREE.MathUtils.lerp(LID_OPEN, LID_CLOSED, Math.max(0, Math.min(1, closed)));
      for (const lid of lids) lid.rotation.x = angle;
      for (const socket of sockets) socket.scale.z = 1 - 0.3 * Math.max(0, Math.min(1, closed)); // an eye that is shut bulges less
    },
    setMouth(open, time) {
      if (!isDog) return;
      tongue.visible = open > 0.12;
      const pant = open > 0.5 ? Math.sin(time * 15) * 0.06 : 0;
      tongue.scale.set(1, 1, 0.45 + 0.6 * open + pant);
      tongue.position.z = 0.625 - skeleton.at("jaw")[2] + 0.012 * open;
    },
    setCollar(color) {
      collar.visible = Boolean(color);
      if (color) collarMaterial.color.set(color);
    },
    setDetail(isClose) {
      if (whiskers) whiskers.visible = isClose;
    },
    dispose: () => trash.forEach((thing) => thing.dispose()),
  };
  face.setLids(0);
  face.setMouth(0, 0);
  face.setCollar(collarColor);
  return face;
}

function makeWhiskers(isOnWhite: boolean, keep: <T extends { dispose(): void }>(thing: T) => T): THREE.Group {
  const whiskers = new THREE.Group();
  const material = keep(new THREE.MeshBasicMaterial({ color: isOnWhite ? "#b9b2a8" : "#fffdf8", transparent: true, opacity: 0.75 }));
  for (const side of [1, -1]) {
    for (let i = 0; i < 3; i++) {
      const rise = (1 - i) * 0.022;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0.042 * side, 0.577 + rise * 0.35, 0.572),
        new THREE.Vector3(0.115 * side, 0.582 + rise * 1.3, 0.59),
        new THREE.Vector3(0.185 * side, 0.562 + rise * 2.2, 0.545),
      );
      whiskers.add(new THREE.Mesh(keep(new THREE.TubeGeometry(curve, 8, 0.0011, 4)), material));
    }
  }
  return whiskers;
}
