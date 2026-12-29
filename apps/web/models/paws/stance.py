"""Turns the downloaded animals, who look to one side, into an even stance that looks straight ahead."""
import numpy as np
from body import INDEX, LEGS, Body, between, turn, unit
from bones import ORDER, PARENT, PLACES

STANCE = {
    # yaw: how far the head is turned; front, hind: how far apart and how far forward the paws stand; tail: which way each bone goes, up and back
    "dog": dict(middle=-.052, neck=-.38, head=-.72, roll=0, front=.098, hind=.112, tail=[(-.72, .69), (-.66, .75), (-.52, .85), (-.42, .9), (-.32, .95), (-.25, .97), (-.2, .98)]),
    "cat": dict(middle=.003, neck=.38, head=.85, roll=.092, front=.078, hind=.105, tail=[(.88, .47), (.9, .43), (.93, .36), (.98, .18), (.98, -.18), (.72, -.69), (.4, -.9)]),
}


def tidy(kind, W, points):
    """Weights as they should be where the solver can't know: a face doesn't bend."""
    W = W.copy(); at = {n: np.array(p) for n, p in PLACES[kind].items()}; head, jaw = INDEX["head"], INDEX["jaw"]
    yaw = STANCE[kind]["head"]; ahead = np.array([-np.sin(yaw), 0, np.cos(yaw)]); left = np.array([np.cos(yaw), 0, np.sin(yaw)])
    rel = points - at["head"]; f, u, l = rel @ ahead, rel[:, 1], rel @ left
    W[:, head] += W[:, jaw]; W[:, jaw] = 0
    if kind == "dog":
        # Below the line of the lips, which rises a little towards the front
        r = points - at["jaw"]; jf, ju = r @ ahead, r[:, 1]
        share = np.clip((-.012 - ju - .18 * jf) / .016 + .5, 0, 1) * np.clip((jf - .015) / .05, 0, 1) * (np.abs(l) < .055)
        share *= np.clip((ju + .125) / .03, 0, 1); W[:, jaw] = W[:, head] * share; W[:, head] *= 1 - share
        face = np.clip((f - .07) / .04, 0, 1) * np.clip((u + .10) / .03, 0, 1)
    else: face = np.clip((f - .02) / .05, 0, 1) * np.clip((u + .075) / .04, 0, 1)
    others = [i for i in range(len(ORDER)) if i not in (head, jaw, INDEX["earL"], INDEX["earR"])]
    moved = (W[:, others] * face[:, None]).sum(1); W[:, others] *= 1 - face[:, None]; W[:, head] += moved
    # Four bones for each point
    order = np.argsort(-W, 1)[:, 4:]; np.put_along_axis(W, order, 0, 1)
    return W / W.sum(1, keepdims=True)


def straighten(kind, points, normals, W):
    want = STANCE[kind]; body = Body([PLACES[kind][n] for n in ORDER]); world = np.tile(np.eye(3), (len(ORDER), 1, 1)); hips = body.at[0].copy()
    up = np.array([0, 1., 0]); names = {n: i for n, i in INDEX.items()}
    world[names["neck"]] = turn(up, want["neck"])
    # The head comes to stand over the middle
    at = body.places(world, hips); arm = at[names["head"]] - at[names["neck"]]
    world[names["neck"]] = between(arm, [want["middle"] - at[names["neck"]][0], arm[1], arm[2]]) @ world[names["neck"]]
    for n in ("head", "jaw", "earL", "earR"): world[names[n]] = turn((0, 0, 1), want["roll"]) @ turn(up, want["head"])
    for i, (y, z) in enumerate(want["tail"]):
        b = names[f"tail{i}"]; from_ = (body.offset[b + 1] if i < 6 else unit(body.offset[b])); goal = np.array([0, y, -z])
        if i == 0: goal = unit(goal + np.array([(want["middle"] - body.at[b][0]) * 4, 0, 0]))
        world[b] = between(from_, goal)
    for pair in ("front", "hind"):
        ankle = [body.at[names[pair + s + "Paw"]] for s in "LR"]; y, z = (ankle[0][1] + ankle[1][1]) / 2, (ankle[0][2] + ankle[1][2]) / 2
        for s, side in (("L", 1), ("R", -1)):
            leg = pair + s; toe = body.offset[names[leg + "Toe"]]; flat = -np.arctan2(toe[0], toe[2]) + .06 * side
            knee = body.at[names[leg + "Lower"]] - (body.at[names[leg + "Upper"]] + body.at[names[leg + "Paw"]]) / 2; knee[0] *= .3
            body.reach(world, hips, leg, np.array([want["middle"] + side * want[pair], y, z]), knee)
            for p in ("Paw", "Toe"): world[names[leg + p]] = turn(up, flat)
    out, n = body.skin(points, W, world, hips, normals); at = body.places(world, hips)
    low = np.percentile(out[:, 1], .1); shift = np.array([want["middle"], low, 0]); return out - shift, n, at - shift
