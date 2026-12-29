"""A skinned body in numpy: turning its bones, legs that reach for a place, and bending the skin."""
import numpy as np
from bones import ORDER, PARENT

INDEX = {n: i for i, n in enumerate(ORDER)}
LEGS = ("frontL", "frontR", "hindL", "hindR")


def unit(v): return v / (np.linalg.norm(v) + 1e-12)


def turn(axis, angle):
    x, y, z = unit(np.asarray(axis, float)); c, s = np.cos(angle), np.sin(angle); C = 1 - c
    return np.array([[c + x*x*C, x*y*C - z*s, x*z*C + y*s], [y*x*C + z*s, c + y*y*C, y*z*C - x*s], [z*x*C - y*s, z*y*C + x*s, c + z*z*C]])


def between(a, b):
    """The shortest turn from one direction to another."""
    a, b = unit(a), unit(b); axis = np.cross(a, b); s, c = np.linalg.norm(axis), float(a @ b)
    return np.eye(3) if s < 1e-9 else turn(axis, np.arctan2(s, c))


class Body:
    """at: where each joint is at rest. No bone is turned at rest."""

    def __init__(self, at): self.at = np.asarray(at, float); self.offset = np.array([self.at[i] - (self.at[p] if p >= 0 else 0) for i, p in enumerate(PARENT)])

    def places(self, world, hips):
        """World turns of all bones, and where the hips are, to the place of every joint."""
        out = np.zeros_like(self.at)
        for i, p in enumerate(PARENT): out[i] = hips if p < 0 else out[p] + world[p] @ self.offset[i]
        return out

    def reach(self, world, hips, leg, ankle, bend):
        """Turns the upper and lower leg so that the paw joint gets to `ankle`; the middle joint points along `bend`."""
        up, low, paw = (INDEX[leg + p] for p in ("Upper", "Lower", "Paw"))
        root = self.places(world, hips)[up]
        a, b = np.linalg.norm(self.offset[low]), np.linalg.norm(self.offset[paw])
        way = ankle - root; d = np.clip(np.linalg.norm(way), abs(a - b) * 1.02 + 1e-4, (a + b) * .999); way = unit(way)
        bend = unit(bend - way * (bend @ way)); angle = np.arccos(np.clip((a*a + d*d - b*b) / (2*a*d), -1, 1))
        knee = way * np.cos(angle) + bend * np.sin(angle)
        for i, want, rest in ((up, knee, self.offset[low]), (low, unit(way * d - knee * a), self.offset[paw])):
            world[i] = between(world[i] @ unit(rest), want) @ world[i]
        return world

    def skin(self, points, weights, world, hips, normals=None):
        at = self.places(world, hips); shift = at - np.einsum("bij,bj->bi", world, self.at)
        M = np.einsum("vb,bij->vij", weights, world)
        out = np.einsum("vij,vj->vi", M, points) + weights @ shift
        if normals is None: return out
        n = np.einsum("vij,vj->vi", M, normals)
        return out, n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)
