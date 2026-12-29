"""Measures the walk, trot and run in a finished model: when each paw is down, how much it slides, how high it
lifts, and how much the body moves. Usage: gaitcheck.py <dog|cat>"""
import json, struct, sys
import numpy as np

LEGS = ["hindL", "frontL", "hindR", "frontR"]


def read(path):
    data = open(path, "rb").read()
    n = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + n]); blob = data[28 + n:]
    def accessor(i):
        a = doc["accessors"][i]; v = doc["bufferViews"][a["bufferView"]]
        kind = {5122: "<i2", 5123: "<u2", 5126: "<f4", 5125: "<u4"}[a["componentType"]]
        width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        out = np.frombuffer(blob, kind, a["count"] * width, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, width).astype(float)
        return out / 32767 if a.get("normalized") and kind == "<i2" else out
    return doc, accessor


def mul(a, b):
    ax, ay, az, aw = a.T; bx, by, bz, bw = b.T
    return np.stack([aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx, aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz], 1)


def turn(q, v):
    u = q[:, :3]; t = 2 * np.cross(u, v)
    return v + q[:, 3:] * t + np.cross(u, t)


def places(doc, accessor, name):
    x = doc["extras"]; m = x["moves"][name]; k = x["stored"]
    q = accessor(m["turns"]).reshape(m["frames"], k, 4); hips = accessor(m["hips"])
    J = x["joints"]; at = np.array([j["at"] for j in J]); world, pos = [], []
    for i in range(k):
        qi = q[:, i] / np.linalg.norm(q[:, i], axis=1, keepdims=True); p = J[i]["parent"]
        if p < 0: world.append(qi); pos.append(at[i] + hips)
        else: world.append(mul(world[p], qi)); pos.append(pos[p] + turn(world[p], np.repeat((at[i] - at[p])[None], len(qi), 0)))
    return {j["name"]: pos[i] for i, j in enumerate(J[:k])}, m, x


if __name__ == "__main__":
    doc, accessor = read(f"public/models/paws/{sys.argv[1]}.glb")
    for name in sys.argv[2:] or ["amble", "walk", "trot", "run"]:
        P, m, x = places(doc, accessor, name)
        n = m["frames"]; stride = m["stride"]
        print(f"{sys.argv[1]} {name}: {n} frames, stride {stride:.3f} m, {n / x['rate']:.2f} s as recorded, so {stride / (n / x['rate']):.2f} m/s")
        print(f"   hips up and down {np.ptp(P['hips'][:, 1]) * 100:.1f} cm, side {np.ptp(P['hips'][:, 0]) * 100:.1f}, chest up and down {np.ptp(P['chest'][:, 1]) * 100:.1f}, head {np.ptp(P['head'][:, 1]) * 100:.1f}")
        for leg in LEGS:
            toe = P[leg + "Toe"]; h = toe[:, 1] - toe[:, 1].min(); down = h < .012
            v = np.gradient(np.concatenate([toe[-1:, 2], toe[:, 2], toe[:1, 2]]))[1:-1] * n / stride  # -1 is standing still on the ground
            print(f"   {leg:7} " + "".join("#" if d else "." for d in down) + f"  lifts {h.max() * 100:4.1f} cm, reach {np.ptp(toe[:, 2]):.2f} m, speed while down {v[down].mean():5.2f} +- {v[down].std():.2f}")
