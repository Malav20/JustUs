"""Everything the dog and the cat can do: which clip it comes from, or how the pose is built by hand.

A move is world turns for each bone and where the hips are, frame by frame."""
import numpy as np
from body import INDEX, LEGS, Body, between, turn
from bones import ORDER
from gait import GAITS, gait
from retarget import carry

RATE = 24
X = (1, 0, 0)
lift = lambda a: turn(X, -a)  # a positive angle lifts the front


def pose(at, y=0, z=0, pitch=0, bends=(0, 0, 0), neck=0, head=0, yaw=0, roll=0, neckYaw=0, front=None, hind=None, blades=None):
    """front, hind: where the ankle goes from rest (out, up, ahead), how far the paw is lifted, and optionally the toes.
    Angles of body, neck and head are measured from the ground."""
    body = Body(at); w = np.tile(np.eye(3), (len(ORDER), 1, 1)); hips = at[0] + np.array([0, y, z]); a = pitch
    for bone in ("hips", "spine1", "spine2", "chest"):
        if bone != "hips": a += bends[("spine1", "spine2", "chest").index(bone)]
        w[INDEX[bone]] = lift(a)
    for b in ORDER:
        if "Shoulder" in b: w[INDEX[b]] = lift(blades if blades is not None else a)
        if b.startswith("tail"): w[INDEX[b]] = w[0]
    w[INDEX["neck"]] = turn((0, 1, 0), neckYaw) @ lift(neck)
    for b in ("head", "jaw", "earL", "earR"): w[INDEX[b]] = turn((0, 1, 0), yaw) @ lift(head) @ turn((0, 0, 1), roll)
    for leg in LEGS:
        isFront = leg.startswith("front"); side = 1 if leg.endswith("L") else -1
        what = (front if isFront else hind) or (0, 0, 0, 0)
        if isinstance(what, dict): what = what[leg[-1]]
        out, up, ahead, heel, *toe = what
        for part in ("Upper", "Lower"): w[INDEX[leg + part]] = w[INDEX[leg + "Shoulder"]] if isFront else w[0]
        ankle = at[INDEX[leg + "Paw"]] + np.array([out * side, up, ahead])
        body.reach(w, hips, leg, ankle, np.array([.25 * side if not isFront else .1 * side, .15, -1. if isFront else 1.]))
        w[INDEX[leg + "Paw"]] = lift(heel); w[INDEX[leg + "Toe"]] = lift(toe[0] if toe else heel)
    return w, hips


def still(p): return p[0][None], p[1][None]


def ground(points, weights, at, move, clearance=0.0):
    """Lowers or lifts a move so that its lowest point just touches the ground."""
    w, h = move; body = Body(at); keep = weights[:, [i for i, n in enumerate(ORDER) if n.startswith("tail")]].sum(1) < .3
    low = np.mean([np.percentile(body.skin(points[keep], weights[keep], w[f], h[f])[:, 1], .05) for f in range(0, len(w), max(1, len(w) // 6))])
    return w, h - np.array([0, low - clearance, 0])


def cycle(at, source, kind, clip, frames, reach=1.0, backwards=False):
    """One round of steps in evenly spaced frames, starting when the left hind paw lands, and how far it gets in metres."""
    length = source.length[clip]; w, h = carry(at, source, kind, clip, np.linspace(0, length, frames, endpoint=False), reach=reach)
    body = Body(at); balls = np.array([[body.places(w[f], h[f])[INDEX[l + "Toe"]] for l in LEGS] for f in range(frames)])
    speed = (np.roll(balls[:, :, 2], -1, 0) - np.roll(balls[:, :, 2], 1, 0)) / (2 * length / frames)
    low = balls[:, :, 1].min(0); down = balls[:, :, 1] < low + .022
    pace = float(np.median(-speed[down & (speed < 0)])); hl = LEGS.index("hindL"); start = int(np.argmax(balls[:, hl, 2]))
    return (np.roll(w, -start, 0), np.roll(h, -start, 0)), pace * length, pace


def moves(kind, at, points, weights, source):
    out, steps = {}, {}
    G = lambda m, c=0.0: ground(points, weights, at, m, c)
    clip = lambda k, name, t0, t1, **o: carry(at, source(k), k, name, np.arange(t0, t1, 1 / RATE), **o)
    for name in GAITS[kind]:
        out[name], stride = gait(kind, name, at); steps[name] = (stride, GAITS[kind][name]["speed"])
    if kind == "cat":
        out["swim"], stride, pace = cycle(at, source("sphynx"), "sphynx", "Cat_Swim", 16)
        out["stand"] = clip("sphynx", "Cat_Idle", 0, 6)
        lick = clip("sphynx", "Cat_Lick_Paw", 0, 4); out["paw"] = G(lick); out["sit"] = (out["paw"][0][:1], out["paw"][1][:1])
        out["crouch"] = (lambda m: (m[0][:1], m[1][:1]))(clip("sphynx", "Cat_Stalk_Hunt", .2, .3))
        out["rise"], out["fall"] = (air(at, clip("sphynx", "Cat_Leap_Jump", t, t + .02, stay=False)) for t in (.95, 1.5))
        out["nap"] = G(clip("maine", "sleep", 0, 1.58), -.012)
        out["lie"] = G(still(pose(at, y=-.225, pitch=.05, bends=(.02, 0, .05), neck=.02, head=.02, front=(-.012, -.045, .05, .5, .3), hind=(.03, -.105, .06, 1.15, 1.35))), -.012)
        out["eat"] = still(pose(at, y=-.06, z=-.03, pitch=-.33, bends=(-.05, 0, .08), neck=-1.4, head=-.8, front=(.012, 0, .035, 0), hind=(0, 0, .02, .12, 0)))
    else:
        out["swim"], stride, pace = cycle(at, source("sphynx"), "sphynx", "Cat_Swim", 16)
        out["stand"] = still(pose(at)); out["sit"] = G((lambda m: (m[0][:1], m[1][:1]))(clip("afk", "Sit", .3, .4)))
        out["crouch"] = (lambda m: (m[0][:1], m[1][:1]))(clip("afk", "Idle Alert", .4, .5, planted=True))
        out["rise"], out["fall"] = (air(at, clip("afk", "Jump", t, t + .02, stay=False)) for t in (.55, 1.375))
        lie = dict(y=-.31, pitch=.03, bends=(.02, .02, .04), front=(.01, -.05, .17, .45, .2), hind=(.05, -.125, .05, 1.2, 1.35))
        out["lie"] = G(still(pose(at, neck=.02, head=.02, **lie)), -.015)
        out["nap"] = G(still(pose(at, neck=-1.5, head=-.06, roll=.08, **{**lie, "bends": (.02, -.02, -.1)})), -.015)
        out["eat"] = still(pose(at, y=-.08, z=-.03, pitch=-.33, bends=(-.05, 0, .08), neck=-1.6, head=-.85, front=(.025, 0, .06, 0), hind=(0, 0, .02, .1, 0)))
        out["paw"] = give(at, out["sit"])
    out["stretch"] = clip("afk", "Play_Bow", 0, 1.67, planted=True)
    return out, steps


def air(at, move):
    """In the air the game itself carries the animal, so the body stays where it is."""
    w, h = move[0][:1], move[1][:1].copy(); h[0] = at[0]; return w, h


def give(at, sit):
    """Sitting, with the right paw held out."""
    w, h = sit[0][0].copy(), sit[1][0]; body = Body(at); leg = "frontR"
    ankle = body.places(w, h)[INDEX[leg + "Upper"]] + np.array([.02, -.06, .21])
    body.reach(w, h, leg, ankle, np.array([0, -1., -.6])); w[INDEX[leg + "Paw"]] = lift(.15); w[INDEX[leg + "Toe"]] = lift(-.1)
    for b in ("head", "jaw", "earL", "earR"): w[INDEX[b]] = w[INDEX[b]] @ turn((0, 0, 1), .14)
    return still((w, h))
