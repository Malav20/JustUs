"""The sailboat far out in the bay, by Sergei (Sketchfab, CC BY): boat.bin and boat.webp.

  python -I boat.py <folder of unpacked downloads> <boat.npz, see dump.py> <out folder>"""

import json
import os
import struct
import sys

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from plants import Mesh, load, packed  # noqa: E402  (adds the folder of PIL and numpy too)
import numpy as np
from PIL import Image


def main(downloads, shapes, out):
    m = load(shapes)[0]
    p = m.p / 100
    print("reaches", p.min(0).round(2), p.max(0).round(2))
    # The bow to +z, the water line at 0
    p[:, [0, 2]] -= (p[:, [0, 2]].min(0) + p[:, [0, 2]].max(0)) / 2
    t = m.t - np.floor(m.t.min(0))
    header, blob = [], []
    packed(Mesh(p, m.n, np.stack([t[:, 0], 1 - t[:, 1]], 1), 0.0), "boat", header, blob)
    text = json.dumps(header, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    open(f"{out}/boat.bin", "wb").write(struct.pack("<I", len(text)) + text + b"".join(blob))
    Image.open(f"{downloads}/sailboat/textures/01_-_Default_baseColor.png").convert("RGB").resize((256, 256), Image.BOX).save(f"{out}/boat.webp", quality=88)


main(*sys.argv[1:])
