"""Trees, bushes and rocks for the island, in one file of shapes and two sheets of pictures.

  python -I plants.py <folder of unpacked downloads> <folder of .npz, see dump.py> <folder of normals as .npy> <out folder> [preview.jpg]

plants.bin: the length of a JSON header, the header, then for every shape its points (int16, share of
"size"), normals with 1 for a leaf and 0 for wood (int8), places on the picture (uint16) and triangles.
Olive tree by massive-graphisme and cypress by ElectroNick (both Sketchfab, CC BY), shrubs and rocks by Poly Haven (CC0)."""

import json
import site
import struct
import sys

sys.path.append(site.getusersitepackages())
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

SHEET = 2048
rng = np.random.default_rng(11)


def linear(a):
    return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)


def screen(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)


def photo(path, size, mode="RGBA"):
    """Light colours, and how much each pixel covers, averaged properly."""
    im = Image.open(path).convert("RGBA")
    k = max(1, im.width // (size * 2))
    if k > 1 and mode == "RGB":
        im = im.reduce(k)
    a = np.asarray(im, np.float32) / 255
    if mode == "RGB":
        a = a.copy(); a[..., 3] = 1
    both = np.concatenate([linear(a[..., :3]) * a[..., 3:], a[..., 3:]], -1).astype(np.float32)
    small = np.stack([np.asarray(Image.fromarray(both[..., i]).resize((size, size * im.height // im.width), Image.BOX)) for i in range(4)], -1)
    small[..., :3] /= np.maximum(small[..., 3:], 1e-4)
    return small


def spread(a):
    """Lets the colours of a cut-out run on under its edge."""
    near = ndimage.distance_transform_edt(a[..., 3] < .3, return_distances=False, return_indices=True)
    a = a.copy()
    a[..., :3] = a[..., :3][near[0], near[1]]
    return a


def graded(a, wanted, own=.8, contrast=1.0):
    lum = np.array([.2126, .7152, .0722])
    c, cover = a[..., :3], a[..., 3] > .5
    grey = (c @ lum)[..., None]
    c = grey + (c - grey) * own
    mean, wanted = c[cover].mean(0), np.array(wanted)
    c = c * (wanted / mean) ** .7 * ((wanted @ lum) / (mean @ lum)) ** .3
    light = np.maximum(c @ lum, 1e-4)[..., None]
    a = a.copy()
    a[..., :3] = c * (light / (wanted @ lum)) ** (contrast - 1)
    return a


class Mesh:
    def __init__(self, p, n, t, leaf):
        self.p, self.n, self.t = [np.asarray(v, np.float64) for v in (p, n, t)]
        self.leaf = np.broadcast_to(np.asarray(leaf, np.float64), (len(self.p),)).copy()

    def __add__(self, other):
        return Mesh(*[np.concatenate([getattr(self, k), getattr(other, k)]) for k in ("p", "n", "t", "leaf")])

    def moved(self, scale=1.0, by=(0, 0, 0)):
        return Mesh(self.p * scale + np.array(by), self.n, self.t, self.leaf)

    def on(self, box):
        """Moves its picture to its place on the sheet: left, top, width, height in pixels."""
        x, y, w, h = box
        t = self.t.clip(0, 1)
        return Mesh(self.p, self.n, np.stack([(x + t[:, 0] * w) / SHEET, (y + (1 - t[:, 1]) * h) / SHEET], 1), self.leaf)


def load(file, wanted="", leaf=0.0):
    z = np.load(file)
    names = sorted({k.rsplit("|", 1)[0] for k in z.files if wanted in k})
    return [Mesh(z[n + "|p"], z[n + "|n"], z[n + "|t"], leaf) for n in names]


def pieces(mesh):
    """Which leaf or twig each corner belongs to."""
    _, same = np.unique(np.round(mesh.p, 4), axis=0, return_inverse=True)
    same = same.reshape(-1, 3)
    rows, cols = np.concatenate([same[:, 0], same[:, 1]]), np.concatenate([same[:, 1], same[:, 2]])
    n = same.max() + 1
    _, label = connected_components(coo_matrix((np.ones(len(rows)), (rows, cols)), shape=(n, n)), directed=False)
    return label[same].reshape(-1)


def thinner(mesh, share, larger):
    """Fewer leaves, each larger, so that the crown stays as dense."""
    piece = pieces(mesh)
    keep = rng.random(piece.max() + 1) < share
    middle = np.stack([np.bincount(piece, mesh.p[:, k]) / np.maximum(np.bincount(piece), 1) for k in range(3)], 1)
    k = keep[piece]
    return Mesh((middle[piece] + (mesh.p - middle[piece]) * larger)[k], mesh.n[k], mesh.t[k], mesh.leaf[k])


def rounded(mesh, middle, size, own=.25):
    """Leaves lit as one crown, and not each by itself."""
    out = (mesh.p - np.array(middle)) / np.array(size)
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6)
    n = out * (1 - own) + mesh.n * np.sign((mesh.n * out).sum(1, keepdims=True) + 1e-6) * own + np.array([0, .18, 0])
    return Mesh(mesh.p, n / np.linalg.norm(n, axis=1, keepdims=True), mesh.t, mesh.leaf)


def drawn(mesh, sheet, axis, box, size, least=.45):
    """A picture of a shape from one side, without light. box: left, right, bottom, top in metres."""
    u, d = (0, 2) if axis == "z" else (2, 0)
    side = 1 if axis == "z" else -1
    left, right, low, high = box
    x = (mesh.p[:, u] * side - left) / (right - left) * size
    y = (high - mesh.p[:, 1]) / (high - low) * size
    z = mesh.p[:, d]
    out, depth = np.zeros((size, size, 4), np.float32), np.full((size, size), -1e9)
    X, Y, Z, T = x.reshape(-1, 3), y.reshape(-1, 3), z.reshape(-1, 3), mesh.t.reshape(-1, 3, 2)
    span = depth_range = np.ptp(z)
    for a, b, c, t in zip(X, Y, Z, T):
        x0, x1, y0, y1 = int(max(0, a.min())), int(min(size, a.max() + 2)), int(max(0, b.min())), int(min(size, b.max() + 2))
        area = (a[1] - a[0]) * (b[2] - b[0]) - (a[2] - a[0]) * (b[1] - b[0])
        if x1 <= x0 or y1 <= y0 or abs(area) < 1e-6:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        w1 = ((gx - a[0]) * (b[2] - b[0]) - (a[2] - a[0]) * (gy - b[0])) / area
        w2 = ((a[1] - a[0]) * (gy - b[0]) - (gx - a[0]) * (b[1] - b[0])) / area
        w0 = 1 - w1 - w2
        zz = w0 * c[0] + w1 * c[1] + w2 * c[2]
        place = np.stack([w0, w1, w2], -1) @ t
        s = sheet[(place[..., 1] * SHEET).astype(int).clip(0, SHEET - 1), (place[..., 0] * SHEET).astype(int).clip(0, SHEET - 1)]
        ok = (w0 >= -.01) & (w1 >= -.01) & (w2 >= -.01) & (zz > depth[y0:y1, x0:x1]) & (s[..., 3] > least)
        depth[y0:y1, x0:x1][ok] = zz[ok]
        # What lies deep inside the crown is in the shade
        shade = .5 + .5 * np.clip((zz - (z.max() - span)) / span, 0, 1)
        out[y0:y1, x0:x1][ok] = np.concatenate([s[..., :3] * shade[..., None], np.ones_like(s[..., :1])], -1)[ok]
    return out


def halved(a):
    c = a[..., :3] * a[..., 3:]
    f = lambda v: (v[::2, ::2] + v[1::2, ::2] + v[::2, 1::2] + v[1::2, 1::2]) / 4
    cover = f(a[..., 3:])
    return np.concatenate([f(c) / np.maximum(cover, 1e-4), cover], -1)


def bunch(sprigs, count):
    """Several sprigs that fan out from one foot, those at the back in the shade."""
    size = sprigs[0].shape[0]
    out = np.zeros((size, size, 4))
    for i in range(count):
        a = sprigs[rng.integers(len(sprigs))]
        lean, big = np.radians(rng.uniform(-62, 62)), rng.uniform(.72, 1.0)
        flip = rng.choice([-1, 1])
        # Where each pixel comes from, turned round the foot in the middle of the lower edge
        c, s = np.cos(lean) / big, np.sin(lean) / big
        foot = np.array([size - 1, size / 2])
        m = np.array([[c, s], [-s * flip, c * flip]])
        both = np.concatenate([a[..., :3] * a[..., 3:], a[..., 3:]], -1)
        turned = np.stack([ndimage.affine_transform(both[..., k], m, foot - m @ foot, order=1) for k in range(4)], -1)
        cover = np.clip(turned[..., 3:] * 1.25, 0, 1)
        color = turned[..., :3] / np.maximum(turned[..., 3:], 1e-4) * (.45 + .55 * (i + 1) / count) * rng.uniform(.85, 1.15)
        out = np.concatenate([color * cover + out[..., :3] * (1 - cover), cover + out[..., 3:] * (1 - cover)], -1)
    out[..., :3] /= np.maximum(out[..., 3:], 1e-4)
    return out.astype(np.float32)


def cards(boxes, wide, high, low=0.0):
    """A tree far away: its pictures from the front and from the side, standing in each other."""
    p, n, t = [], [], []
    for k, (x, y, w, h) in enumerate(boxes):
        turn = k * np.pi / len(boxes)
        across = np.array([np.cos(turn), 0, -np.sin(turn)]); front = np.array([np.sin(turn), 0, np.cos(turn)])
        corner = [(-.5, 0), (.5, 0), (.5, 1), (-.5, 0), (.5, 1), (-.5, 1)]
        for a, b in corner:
            p.append(across * a * wide + np.array([0, low + b * (high - low), 0]))
            v = across * a * 1.3 + np.array([0, .25 + .5 * b, 0]) + front * .5
            n.append(v / np.linalg.norm(v))
            t.append(((x + (a + .5) * w) / SHEET, (y + (1 - b) * h) / SHEET))
    return Mesh(p, n, t, 1.0)


def bush(boxes, count, size, wild=.35):
    """Sprigs that stick out of a dome in all directions."""
    p, n, t = [], [], []
    for i in range(count):
        y = rng.uniform(.02, 1) ** .8; a = i * 2.39996 + rng.uniform(-.4, .4)
        flat = np.sqrt(max(0, 1 - y * y))
        out = np.array([np.cos(a) * flat, y, np.sin(a) * flat])
        lumps = 1 + .22 * np.sin(a * 3 + 1.7) * flat + .12 * np.sin(a * 5 + y * 6)
        spot = out * np.array(size) * lumps * rng.uniform(.5, .86)
        way = out * .75 + np.array([0, .55, 0]) + rng.normal(0, wild, 3); way /= np.linalg.norm(way)
        side = np.cross(way, rng.normal(0, 1, 3)); side /= np.linalg.norm(side)
        long = rng.uniform(.34, .52); wide = long * .95
        x, yy, w, h = boxes[rng.integers(len(boxes))]
        face = out * .8 + np.array([0, .35, 0]); face /= np.linalg.norm(face)
        for u, v in [(-.5, 0), (.5, 0), (.5, 1), (-.5, 0), (.5, 1), (-.5, 1)]:
            p.append(spot + side * u * wide + way * (v - .25) * long); n.append(face)
            t.append(((x + (u + .5) * w) / SHEET, (yy + (1 - v) * h) / SHEET))
    return Mesh(p, n, t, 1.0)


def packed(mesh, name, header, blob):
    size = float(np.abs(mesh.p).max()) * 1.0001
    q = np.concatenate([np.round(mesh.p / size * 32767), np.round(mesh.n * 127), np.round(mesh.leaf[:, None] * 127), np.round(mesh.t.clip(0, 1) * 65535)], 1).astype(np.int64)
    rows, index = np.unique(q, axis=0, return_inverse=True)
    index = index.reshape(-1, 3)
    index = index[(index[:, 0] != index[:, 1]) & (index[:, 1] != index[:, 2]) & (index[:, 0] != index[:, 2])]
    out = np.zeros(len(rows), np.dtype([("p", "<i2", 4), ("n", "i1", 4), ("t", "<u2", 2)]))
    out["p"][:, :3], out["n"], out["t"] = rows[:, :3], rows[:, 3:7], rows[:, 7:9]
    wide = "<u4" if len(rows) > 65535 else "<u2"
    parts = [out.tobytes(), index.astype(wide).tobytes()]
    header.append({"name": name, "size": size, "points": len(rows), "corners": int(index.size), "from": sum(map(len, blob))})
    for part in parts:
        blob.append(part + b"\0" * (-len(part) % 4))
    print(f"{name:12} {index.size // 3:6} triangles {len(rows):6} points, reaches {mesh.p.min(0).round(2)} to {mesh.p.max(0).round(2)}")


def main(downloads, shapes, normals, out, preview=None):
    sheet = np.zeros((SHEET, SHEET, 4), np.float32)
    place = {}

    def put(name, a, x, y):
        h, w = a.shape[:2]
        sheet[y:y + h, x:x + w] = a
        place[name] = (x, y, w, h)

    put("olive", spread(graded(photo(f"{downloads}/old_olive_tree/textures/olive-leaves_baseColor.png", 1024), (.14, .165, .075), .9, .85)), 0, 0)
    cyp = photo(f"{downloads}/cypress_tree/textures/Cypress_2_sided_baseColor.png", 1024)
    put("cypress", spread(graded(cyp, (.038, .062, .026), .9, .95)), 1024, 0)
    put("olive bark", graded(photo(f"{downloads}/old_olive_tree/textures/olive-tree-bark_baseColor.png", 512, "RGB"), (.17, .135, .10), .6), 0, 1024)
    bark = photo(f"{downloads}/cypress_tree/textures/Cypress_bark_baseColor.png", 256, "RGB")
    put("cypress bark", graded(np.tile(bark, (2, 2, 1)), (.12, .09, .065), .7), 0, 1536)

    # Sprigs of the two shrubs, seen from the front
    for row, (key, colour) in enumerate((("shrub3", (.10, .14, .035)), ("shrub4", (.095, .125, .05)))):
        folder = f"{downloads}/shrub_0{key[-1]}_4k/textures/shrub_0{key[-1]}"
        c, alpha = photo(f"{folder}_diff_4k.jpg", 1024, "RGB"), Image.open(f"{folder}_alpha_4k.png")
        alpha = np.asarray((alpha if len(alpha.getbands()) == 1 else alpha.getchannel(0)).resize((1024, 1024), Image.BOX), np.float32)
        c[..., 3] = alpha / alpha.max()
        big = np.zeros_like(sheet); big[:1024, :1024] = c
        sprigs = []
        for i, m in enumerate(load(f"{shapes}/{key}.npz")):
            m = m.on((0, 0, 1024, 1024))
            mid, h = (m.p[:, 0].min() + m.p[:, 0].max()) / 2, m.p[:, 1].max()
            sprigs.append(halved(drawn(m, big, "z", (mid - h / 2, mid + h / 2, 0, h), 512)))
        for i in range(4):
            put(f"{key} {i}", spread(graded(bunch(sprigs, 22 if row == 0 else 12), colour, 1.0, .9)), 512 + 256 * i, 1024 + 256 * row)

    header, blob = [], []
    # The olive tree: leaves that hang from every twig
    leaves = sum(load(f"{shapes}/olive-leaves.npz", "olive-leaves", 1.0)[1:], load(f"{shapes}/olive-leaves.npz", "olive-leaves", 1.0)[0]).on(place["olive"])
    middle = np.array([(leaves.p[:, 0].min() + leaves.p[:, 0].max()) / 2, 2.6, (leaves.p[:, 2].min() + leaves.p[:, 2].max()) / 2])
    near = [sum(w[1:], w[0]).on(place["olive bark"]) for w in (load(f"{shapes}/olive-near.npz", "bark"), load(f"{shapes}/olive-far.npz", "bark"))]
    foot = near[0].p[near[0].p[:, 1] < .5].mean(0) * np.array([1, 0, 1])
    shape = lambda m: m.moved(1.0, -foot)
    crown = rounded(leaves, middle, (2.7, 2.0, 2.7))
    olive = [shape(crown + near[0]), shape(rounded(thinner(leaves, .4, 1.5), middle, (2.7, 2.0, 2.7)) + near[1])]
    # The cypress: a dark flame
    leaves = load(f"{shapes}/cypress.npz", "2_sided", 1.0)[0].on(place["cypress"])
    wood = load(f"{shapes}/cypress-bark.npz", "bark")
    for w in wood:
        t = w.t.reshape(-1, 3, 2); t = t - np.floor(t.min(1, keepdims=True))
        w.t = (t / 2).clip(0, .995).reshape(-1, 2)
    wood = sum(wood[1:], wood[0]).on(place["cypress bark"])
    flame = lambda m: rounded(m, (0, 2.6, 0), (.9, 3.2, .9), .2)
    cypress = [flame(thinner(leaves, .5, 1.42)) + wood, flame(thinner(leaves, .16, 2.3))]
    # From far away: two pictures of each
    for name, tree, x in (("olive", olive[0], 1536), ("cypress", cypress[0], 1792 + 0)):
        wide, high = np.abs(tree.p[:, [0, 2]]).max() * 2, tree.p[:, 1].max()
        boxes = []
        for k, axis in enumerate("zx"):
            im = halved(drawn(tree, sheet, axis, (-wide / 2, wide / 2, 0, high), 512, .4))
            put(f"{name} far {k}", spread(im), 512 + 256 * k + (512 if name == "cypress" else 0), 1536)
            boxes.append(place[f"{name} far {k}"])
        (olive if name == "olive" else cypress).append(cards(boxes, wide, high))
    for name, levels in (("olive", olive), ("cypress", cypress)):
        for k, m in enumerate(levels):
            packed(m, f"{name}{k}", header, blob)
    for k, (key, size, count) in enumerate((("shrub3", (.95, .82, .9), 120), ("shrub4", (.8, .7, .85), 110))):
        boxes = [place[f"{key} {i}"] for i in range(4)]
        packed(bush(boxes, count, size), f"bush{k}0", header, blob)
        packed(thinner(bush(boxes, count, size), .45, 1.5), f"bush{k}1", header, blob)

    def save(a, name, quality, **more):
        im = Image.fromarray((np.concatenate([screen(a[..., :3]), a[..., 3:]], -1)[..., :a.shape[-1]] * 255 + .5).clip(0, 255).astype(np.uint8))
        im.save(f"{out}/{name}.webp", quality=quality, method=5, **more)
        im.resize((im.width // 2, im.height // 2), Image.BOX).save(f"{out}/{name}-small.webp", quality=quality, method=5, **more)
        return im
    seen = save(sheet, "plants", 87, exact=True)

    # Rocks, on a sheet of their own that is twice as wide as high: a boulder and a ledge
    rocks, bumps = np.zeros((1024, 2048, 3), np.float32), np.zeros((1024, 2048, 3), np.float32)
    for k, (name, key, colour) in enumerate((("namaqualand_boulder_02", "boulder", (.27, .235, .195)), ("coast_rocks_05", "coast", (.25, .225, .185)))):
        a = photo(f"{downloads}/{name}_4k/textures/{name}_diff_4k.jpg", 1024, "RGB")
        rocks[:, k * 1024:k * 1024 + 1024] = graded(a, colour, .5, .95)[..., :3]
        bumps[:, k * 1024:k * 1024 + 1024] = np.load(f"{normals}/{name}.npy")
        m = load(f"{shapes}/{key}.npz")[0]
        m.t = m.t.clip(0, 1) * np.array([.5, 1]) + np.array([.5 * k, 0]); m.t[:, 1] = 1 - m.t[:, 1]
        mid = (m.p.min(0) + m.p.max(0)) / 2 * np.array([1, 0, 1])
        packed(m.moved(1.0, -mid), f"rock{k}", header, blob)
    save(np.dstack([rocks, np.ones((1024, 2048), np.float32)])[..., :4], "rocks", 84)
    im = Image.fromarray((bumps * 255 + .5).clip(0, 255).astype(np.uint8))
    im.save(f"{out}/rock-bumps.webp", quality=84, method=5)
    im.resize((1024, 512), Image.BOX).save(f"{out}/rock-bumps-small.webp", quality=84, method=5)

    text = json.dumps(header, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    open(f"{out}/plants.bin", "wb").write(struct.pack("<I", len(text)) + text + b"".join(blob))
    if preview:
        back = Image.new("RGB", seen.size, (128, 142, 160)); back.paste(seen, (0, 0), seen)
        back.resize((1400, 1400), Image.LANCZOS).save(preview, quality=88)


if __name__ == "__main__":
    main(*sys.argv[1:])
