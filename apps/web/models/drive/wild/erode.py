"""The land in the north before the roads: a mountain that lifts out of the ground while rain and rivers carve it.

    python -P erode.py <apps/web/src/drive/rules/wild-land.ts> [picture.png]

What comes out is a small map of heights, written as text into a TypeScript file, so that the game, its tests and
Blender all stand on the same land."""
import base64
import sys

import numpy as np

X, Z, STEP = (-1200, 2600), (-2060, -400), 10
nx, nz = (X[1] - X[0]) // STEP + 1, (Z[1] - Z[0]) // STEP + 1
xs, zs = np.meshgrid(np.arange(nx) * STEP + X[0], np.arange(nz) * STEP + Z[0])
random = np.random.default_rng(11)


def noise(long, seed):
    """Soft noise: random numbers on a grid with this many metres between them."""
    dice = np.random.default_rng(seed).random((int(9000 / long) + 4, int(9000 / long) + 4))
    u, v = (xs + 2000) / long, (zs + 3000) / long
    i, j = np.floor(v).astype(int), np.floor(u).astype(int)
    s, t = v - i, u - j
    s, t = s ** 3 * (s * (s * 6 - 15) + 10), t ** 3 * (t * (t * 6 - 15) + 10)
    return ((dice[i, j] * (1 - t) + dice[i, j + 1] * t) * (1 - s) + (dice[i + 1, j] * (1 - t) + dice[i + 1, j + 1] * t) * s) * 2 - 1


step = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
warp_x, warp_z = xs + 90 * noise(420, 1), zs + 90 * noise(420, 2)
# Where it lifts: a long back, a shoulder in the west, a hill in the east
back = 1 - step(0.0, 1, np.hypot((warp_x - 260) / 660, (warp_z + 1215) / 440))
west = 1 - step(0.0, 1, np.hypot((warp_x + 420) / 420, (warp_z + 1130) / 380))
east = 1 - step(0.0, 1, np.hypot((warp_x - 1330) / 300, (warp_z + 1200) / 260))
lift = back + 0.55 * west + 0.26 * east + 0.02
country = 13 + 9 * noise(480, 3) + 5 * noise(210, 4) + 2 * noise(95, 5)

height = 4 + 3 * noise(300, 6) + random.random((nz, nx)) * 1.5 + lift * 25
fixed = np.zeros((nz, nx), bool)
fixed[[0, -1]] = True
fixed[:, [0, -1]] = True
height[fixed] = 0
around = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
far = np.array([np.hypot(*a) for a in around]) * STEP
n = nx * nz
for turn in range(150):
    # Each place drains to its steepest neighbour. Hollows fill up by a little rain-washed earth
    pad = np.pad(height, 1, constant_values=1e9)
    drop = np.stack([(height - pad[1 + a:nz + 1 + a, 1 + b:nx + 1 + b]) / d for (a, b), d in zip(around, far)])
    best = drop.argmax(0)
    steep = drop.max(0)
    offset = np.array([a * nx + b for a, b in around])
    to = np.arange(n) + offset[best].ravel()
    is_end = (steep <= 0).ravel() | fixed.ravel()
    to[is_end] = np.arange(n)[is_end]
    order = np.argsort(-height.ravel(), kind="stable")
    water = np.full(n, float(STEP * STEP)).tolist()
    goes, ends = to.tolist(), is_end.tolist()
    for k in order.tolist():
        if not ends[k]:
            water[goes[k]] += water[k]
    # From below upwards, implicit, so that large steps in time stay calm
    old, long = (height + lift * 2.4 * ~fixed).ravel().tolist(), far[best].ravel().tolist()
    for k in order[::-1].tolist():
        if ends[k]:
            continue
        f = 0.042 * water[k] ** 0.42 / long[k] * 1.0
        old[k] = (old[k] + f * old[goes[k]]) / (1 + f)
    height = np.array(old).reshape(nz, nx)
    pits = (steep <= 0) & ~fixed
    pad = np.pad(height, 1, mode="edge")
    mean = (pad[:-2, 1:-1] + pad[2:, 1:-1] + pad[1:-1, :-2] + pad[1:-1, 2:]) / 4
    height = np.where(pits, np.maximum(height, mean + 0.05), height + (mean - height) * 0.055)
    # Nothing stays steeper than loose rock can
    for a, b, d in ((0, 1, STEP), (1, 0, STEP)):
        diff = np.diff(height, axis=1 if b else 0)
        over = np.sign(diff) * np.maximum(0, np.abs(diff) - 0.95 * d) * 0.25
        if b:
            height[:, :-1] += over; height[:, 1:] -= over
        else:
            height[:-1] += over; height[1:] -= over
print("carved", height.min(), height.max())
height = height * 205 / height.max()
share = step(6, 40, height)
land = country * (1 - 0.75 * share) + height
land = np.round(np.clip(land, 0, 300) * 200).astype("<u2")
text = base64.b64encode(land.tobytes()).decode()
with open(sys.argv[1], "w", encoding="utf8", newline="\n") as file:
    file.write("// The heights of the land in the north, made by models/drive/wild/erode.py. Not written by hand.\n\n")
    file.write(f"export const WILD = {{ x: {X[0]}, z: {Z[0]}, step: {STEP}, wide: {nx}, deep: {nz}, unit: {1 / 200} }};\n\n")
    file.write("/** Two bytes for each place, row by row from north to south. */\n")
    file.write(f'export const HEIGHTS =\n  "{text}";\n')
print(len(text) // 1024, "KB", land.max() / 200)
