// Works out skins in the background (see buildAhead in body.ts).

import type { FurStyle } from "./fur";
import type { Build } from "./shape";
import { measureSkin } from "./skin";

self.onmessage = ({ data }: MessageEvent<{ key: string; build: Build; fur: FurStyle }>) => {
  self.postMessage({ key: data.key, skin: measureSkin(data.build, data.fur) });
};
