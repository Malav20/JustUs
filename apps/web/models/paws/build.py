"""Makes public/models/paws/{dog,cat}.glb from the downloaded animals: python build.py dog <work folder>

The work folder holds what weights.py and the unpacking left there. The GLB has the mesh in three levels of
detail, and in its extras the joints and every move as turns of the bones (see src/game/animal/real/)."""
import io, json, os, struct, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from PIL import Image
from bones import ORDER, PARENT, TAIL
from body import INDEX
from clips import Source
from gait import GAITS
from moves import RATE, moves
from stance import straighten, tidy

RAW = "E:/JustUs-world/paws/"
OUT = os.path.join(HERE, "..", "..", "public", "models", "paws")
EYES = {"dog": ([(-.038, .813, .558), (.050, .813, .558)], .0155), "cat": ([(-.039, .641, .415), (.049, .641, .415)], .0185)}


def quaternions(m):
    m = np.asarray(m); t = np.trace(m, axis1=-2, axis2=-1)
    q = np.stack([np.sqrt(np.maximum(0, 1 + m[..., 0, 0] - m[..., 1, 1] - m[..., 2, 2])), np.sqrt(np.maximum(0, 1 - m[..., 0, 0] + m[..., 1, 1] - m[..., 2, 2])),
                  np.sqrt(np.maximum(0, 1 - m[..., 0, 0] - m[..., 1, 1] + m[..., 2, 2])), np.sqrt(np.maximum(0, 1 + t))], -1) / 2
    # The largest part is the safest to divide by
    k = q.argmax(-1); x, y, z, w = (q[..., i] for i in range(4)); a = lambda i, j, s: m[..., i, j] + s * m[..., j, i]
    d = 4 * q.max(-1)
    options = np.stack([np.stack([4*x*x, a(0, 1, 1), a(0, 2, 1), a(2, 1, -1)], -1), np.stack([a(0, 1, 1), 4*y*y, a(1, 2, 1), a(0, 2, -1)], -1),
                        np.stack([a(0, 2, 1), a(1, 2, 1), 4*z*z, a(1, 0, -1)], -1), np.stack([a(2, 1, -1), a(0, 2, -1), a(1, 0, -1), 4*w*w], -1)], -2)
    out = np.take_along_axis(options, k[..., None, None], -2)[..., 0, :] / d[..., None]
    return out / np.linalg.norm(out, axis=-1, keepdims=True)


class Writer:
    def __init__(self): self.bin = bytearray(); self.json = {"asset": {"version": "2.0", "generator": "Paw Island"}, "bufferViews": [], "accessors": [], "images": [], "extensionsUsed": ["KHR_mesh_quantization", "EXT_texture_webp"]}

    def view(self, data):
        while len(self.bin) % 4: self.bin.append(0)
        self.json["bufferViews"].append({"buffer": 0, "byteOffset": len(self.bin), "byteLength": len(data)}); self.bin += data
        return len(self.json["bufferViews"]) - 1

    def add(self, a, kind, normalized=False, limits=False):
        code = {"i1": 5120, "u1": 5121, "i2": 5122, "u2": 5123, "u4": 5125, "f4": 5126}[a.dtype.str[1:]]
        entry = {"bufferView": self.view(a.tobytes()), "componentType": code, "count": len(a), "type": kind}
        if normalized: entry["normalized"] = True
        if limits: entry["min"], entry["max"] = a.min(0).tolist(), a.max(0).tolist()
        self.json["accessors"].append(entry); return len(self.json["accessors"]) - 1

    def save(self, path):
        self.json["buffers"] = [{"byteLength": len(self.bin)}]; j = json.dumps(self.json, separators=(",", ":")).encode(); j += b" " * (-len(j) % 4); b = bytes(self.bin) + b"\0" * (-len(self.bin) % 4)
        with open(path, "wb") as f: f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(b)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(b), 0x004E4942) + b)


def webp(image, size, quality):
    out = io.BytesIO(); image.convert("RGB").resize((size, size), Image.LANCZOS).save(out, "WEBP", quality=quality, method=6); return out.getvalue()


def picture(work, name):
    return Image.open(next(os.path.join(work, f) for f in os.listdir(work) if f.startswith(name + ".")))


def lids(kind, v, n, uv):
    """The place in the picture just above each eye: what an eyelid looks like."""
    out = []
    for x, y, z in EYES[kind][0]:
        d = np.linalg.norm(v[:, :2] - [x, y + EYES[kind][1] * 1.45], axis=1) + 10 * ((n[:, 2] < .2) | (np.abs(v[:, 2] - z) > .05)); out.append([round(float(c), 5) for c in uv[d.argmin()]])
    return out


def fit(kind, at, v, ix):
    """Where hats, glasses and collars go, measured on the animal itself."""
    neck, head = at[INDEX["neck"]], at[INDEX["head"]]; along = (head - neck) / np.linalg.norm(head - neck); tilt = float(np.arctan2(along[2], along[1]))
    middle = neck + (head - neck) * (.5 if kind == "dog" else .4); ahead = np.array([0, -np.sin(tilt), np.cos(tilt)])  # across the neck, to the throat
    # Points all over the skin: the corners alone leave gaps
    chance = np.random.default_rng(1); share = chance.dirichlet((1, 1, 1), 400000); d = np.einsum("nk,nkc->nc", share, v[ix[chance.integers(0, len(ix), 400000)]]) - middle
    slab = d[(np.abs(d @ along) < .016) & (np.linalg.norm(d, axis=1) < .26)]
    # The outline of the neck, all the way around from the throat
    for _ in range(3):
        across, front = slab[:, 0], slab @ ahead; a = np.arctan2(across, front); r = np.hypot(across, front); radii = []
        for k in range(24):
            near = np.abs((a - k * np.pi / 12 + np.pi) % (2 * np.pi) - np.pi) < .2; radii.append(np.percentile(r[near], 55) if near.any() else np.nan)
        radii = np.array(radii); known = ~np.isnan(radii); radii = np.interp(np.arange(24), np.arange(24)[known], radii[known], period=24); print(kind, "gaps", 24 - known.sum()) if not known.all() else None; radii = (radii + radii[(-np.arange(24)) % 24]) / 2
        shift = (radii[0] - radii[12]) / 2; middle = middle + ahead * shift; slab = slab - ahead * shift
    for _ in range(2): radii = (np.roll(radii, 1) + 2 * radii + np.roll(radii, -1)) / 4
    radii *= 1 - .1 * np.maximum(0, -np.cos(np.arange(24) * np.pi / 12))  # deeper in the fur of the nape, which folds when the head goes up
    side, low, high = radii[6], -radii[12], radii[0]
    eyes, size = EYES[kind]; apart = (eyes[1][0] - eyes[0][0]) / 2; mid = (eyes[1][0] + eyes[0][0]) / 2
    crowns = v[(np.abs(v[:, 0]) < .02) & (np.abs(v[:, 2] - (eyes[0][2] - (.085 if kind == "dog" else .07))) < .015)]
    n = lambda a: [round(float(x), 4) for x in a]
    out = {"crown": n([0, crowns[:, 1].max() - (.022 if kind == "dog" else .006), eyes[0][2] - (.1 if kind == "dog" else .075)]), "eye": n([apart, eyes[0][1], eyes[0][2] + (.036 if kind == "dog" else .03)]), "lens": round(size * 2.1, 4),
           "neck": n(middle + ahead * (low + high) / 2), "neckSides": round(float(side), 4), "neckDepth": round(float(high - low) / 2, 4), "neckTilt": round(tilt, 4), "neckOutline": n(radii)}
    print(kind, out); return out


def main(kind, work):
    os.makedirs(OUT, exist_ok=True)
    z, w = np.load(f"{work}/fit/{kind}.npz"), np.load(f"{work}/fit/{kind}-w.npz"); k, first = w["k"], w["first"]
    W = tidy(kind, w["W"], z["v"][first])[k]; v, n, at = straighten(kind, z["v"], z["n"], W); ix = z["ix"].astype(np.uint32)
    files = {"afk": RAW + "dog.glb", "golden": RAW + "golden-retriever-rigged.glb", "maine": RAW + "maine-coon-cat-rigged.glb", "sphynx": f"{work}/in/sphynx.glb"}; open_ = {}
    source = lambda name: open_.setdefault(name, None) or open_.__setitem__(name, Source(files[name])) or open_[name]
    done, steps = moves(kind, at, v, W, source)

    g = Writer(); four = np.argsort(-W, 1)[:, :4]; share = np.take_along_axis(W, four, 1); bytes_ = np.floor(share * 255).astype(int); bytes_[:, 0] += 255 - bytes_.sum(1)
    assert np.abs(v).max() < 1
    attributes = {
        "POSITION": g.add(v.astype("f4"), "VEC3", False, True),
        "NORMAL": g.add(n.astype("f4"), "VEC3"),
        "TEXCOORD_0": g.add(np.round(np.clip(z["uv"], 0, 1) * 65535).astype("u2"), "VEC2", True),
        "JOINTS_0": g.add(four.astype("u1"), "VEC4"), "WEIGHTS_0": g.add(bytes_.astype("u1"), "VEC4", True)}
    # Welded points, so that seams stay shut
    welded = v[first][k].astype("f4"); base = f"{work}/fit/{kind}-lod"; welded.tofile(base + ".f32"); z["uv"].astype("f4").tofile(base + "-uv.f32"); ix.tofile(base + ".u32")
    subprocess.run(["node", os.path.join(HERE, "lod.mjs"), base + ".f32", base + "-uv.f32", base + ".u32", base, "10000", "3000"], check=True)
    levels = [ix.ravel()] + [np.fromfile(f"{base}{i}.u32", np.uint32) for i in (1, 2)]; index = [g.add(np.ascontiguousarray(l.astype("u2")) if len(v) < 65536 else l, "SCALAR") for l in levels]
    normal, rough = picture(work + "/fit", f"{kind}-2"), picture(work + "/fit", f"{kind}-1"); print(kind, "pictures", normal.size, rough.size)
    for data in (webp(normal, 1024, 88), webp(rough, 512, 80)): g.json["images"].append({"bufferView": g.view(data), "mimeType": "image/webp"})
    texture = lambda i: {"extensions": {"EXT_texture_webp": {"source": i}}}
    g.json |= {"textures": [texture(0), texture(1)], "materials": [{"normalTexture": {"index": 0}, "pbrMetallicRoughness": {"metallicFactor": 0, "metallicRoughnessTexture": {"index": 1}}}],
               "meshes": [{"primitives": [{"attributes": attributes, "indices": index[0], "material": 0}]}], "nodes": [{"mesh": 0, "name": kind}], "scenes": [{"nodes": [0]}], "scene": 0}
    stored = [i for i, name in enumerate(ORDER) if not name.startswith("tail")]; plan = {}
    for name, (turns, hips) in done.items():
        local = np.stack([turns[:, i] if PARENT[i] < 0 else np.einsum("fji,fjk->fik", turns[:, PARENT[i]], turns[:, i]) for i in stored], 1)
        q = quaternions(local)
        plan[name] = {"frames": len(turns), "turns": g.add(np.round(q * 32767).astype("i2").reshape(-1, 4), "VEC4", True), "hips": g.add((hips - at[0]).astype("f4"), "VEC3")}
        if name in steps: plan[name]["stride"] = round(steps[name][0], 4)
        if name in GAITS[kind]: plan[name]["steps"] = {leg: [land, GAITS[kind][name]["down"][leg.startswith("front")]] for leg, land in GAITS[kind][name]["lands"].items()}
    g.json["extras"] = {"kind": kind, "rate": RATE, "joints": [{"name": o, "parent": p, "at": [round(float(c), 5) for c in a]} for o, p, a in zip(ORDER, PARENT, at)], "stored": len(stored), "moves": plan, "levels": index,
                        "eyes": EYES[kind][0], "eyeSize": EYES[kind][1], "lids": lids(kind, v, n, z["uv"]), "fit": fit(kind, at, v, z["ix"])}
    g.save(f"{OUT}/{kind}.glb")  # the pictures of the coats come from coats.py, and the hair from fur.py
    np.savez(f"{work}/fit/{kind}-s.npz", v=v, n=n, at=at, W=W, uv=z["uv"], ix=z["ix"])


if __name__ == "__main__": main(sys.argv[1], sys.argv[2])
