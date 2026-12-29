"""The animations of a downloaded animal: where every joint is, and how it is turned, at any moment."""
import numpy as np
from glb import Glb


def matrix(q):
    x, y, z, w = np.moveaxis(q / np.linalg.norm(q, axis=-1, keepdims=True), -1, 0)
    return np.stack([1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w), 2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w), 2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)], -1).reshape(*x.shape, 3, 3)


class Source:
    def __init__(self, path):
        self.glb = Glb(open(path, "rb").read()); j = self.glb.json; self.nodes = j["nodes"]
        self.parent = [-1] * len(self.nodes)
        for i, n in enumerate(self.nodes):
            for c in n.get("children", []): self.parent[c] = i
        self.name = [n.get("name", str(i)) for i, n in enumerate(self.nodes)]; self.at = {n: i for i, n in enumerate(self.name)}
        self.order = []; todo = [i for i, p in enumerate(self.parent) if p < 0]
        while todo: i = todo.pop(); self.order.append(i); todo += self.nodes[i].get("children", [])
        self.clips = {a["name"]: a for a in j.get("animations", [])}
        self.length = {k: max(float(j["accessors"][s["input"]]["max"][0]) for s in a["samplers"]) for k, a in self.clips.items()}

    def pose(self, clip, times):
        """World turns (frames, nodes, 3, 3) without size, and places (frames, nodes, 3)."""
        F, N = len(times), len(self.nodes); T, R, Z = np.zeros((F, N, 3)), np.zeros((F, N, 4)), np.ones((F, N, 3))
        for i, n in enumerate(self.nodes):
            T[:, i] = n.get("translation", [0, 0, 0]); R[:, i] = n.get("rotation", [0, 0, 0, 1]); Z[:, i] = n.get("scale", [1, 1, 1])
        if clip:
            a = self.clips[clip]
            for c in a["channels"]:
                s = a["samplers"][c["sampler"]]; t = self.glb.read(s["input"]).ravel(); v = self.glb.read(s["output"]).astype(float)
                if s.get("interpolation") == "CUBICSPLINE": v = v[1::3]
                k = np.clip(np.searchsorted(t, times, "right") - 1, 0, max(0, len(t) - 2)); m = np.minimum(k + 1, len(t) - 1)
                f = np.clip((times - t[k]) / np.maximum(1e-9, t[m] - t[k]), 0, 1)[:, None]; A, B = v[k], v[m]
                if c["target"]["path"] == "rotation": B = np.where((A * B).sum(1, keepdims=True) < 0, -B, B)
                out = A + (B - A) * f; i = c["target"]["node"]
                {"translation": T, "rotation": R, "scale": Z}.get(c["target"]["path"])[:, i] = out
        L = matrix(R); W, P, S = np.zeros((F, N, 3, 3)), np.zeros((F, N, 3)), np.ones((F, N, 3))
        for i in self.order:
            p = self.parent[i]
            m = self.nodes[i].get("matrix")
            if m is not None:
                M = np.array(m).reshape(4, 4).T; s = np.linalg.norm(M[:3, :3], axis=0); L[:, i] = M[:3, :3] / s; T[:, i] = M[:3, 3]; Z[:, i] = s
            if p < 0: W[:, i], P[:, i], S[:, i] = L[:, i], T[:, i], Z[:, i]
            else:
                W[:, i] = W[:, p] @ L[:, i]; S[:, i] = S[:, p] * Z[:, i]
                P[:, i] = P[:, p] + np.einsum("fij,fj->fi", W[:, p], T[:, i] * S[:, p])
        return W, P
