"""Lets our dog and cat do what another animal does: the body turns as much, and the paws go where its paws go."""
import numpy as np
from body import INDEX, LEGS, Body, between, turn, unit
from bones import ORDER, PARENT


def _legs(front, hind):
    """For each leg: the bones to take the turns from (shoulder, paw, toe), and the joints that say where it is (top, middle, ball)."""
    return {leg: [n and n.replace("*", leg[-1]) for n in (front if leg.startswith("front") else hind)] for leg in LEGS}


MAPS = {
    "afk": dict(rest="Rest Pose", body=dict(hips="Hips", spine1="Hips", spine2="Spine_1", chest="Spine_2", neck="Spine_3", head="Head", jaw="Chin"),
                legs=_legs(("Front_Leg_Shoulder_*", "Front_Leg_Ankle_*", "Front_Leg_Foot_*", "Front_Leg_Upper_*", "Front_Leg_Lower_*", "Front_Leg_Foot_*"),
                           (None, "Back_Leg_Ankle_*", "Back_Leg_Foot_1_*", "Back_Leg_Pelvis_*", "Back_Leg_Upper_*", "Back_Leg_Foot_*"))),
    "golden": dict(rest=None, body=dict(hips="hips", spine1="hips", spine2="spine1", chest="chest", neck="neck1", head="head", jaw="jaw"),
                   legs=_legs(("clavicle.*", "frontHorselink.*", "frontFoot.*", "frontUpr.*", "frontLwr.*", "frontFoot.*"),
                              (None, "rearHorselink.*", "rearFoot.*", "rearLeg.*_01", "rearLwr.*", "rearFoot.*"))),
    "maine": dict(rest=None, body=dict(hips="hips", spine1="hips", spine2="spine2", chest="chest", neck="neck2", head="head", jaw="jaw"),
                  legs=_legs(("clavicle.*", "frontHorselink.*", "frontFoot.*", "frontUpr.*", "frontLwr.*", "frontFoot.*"),
                             (None, "rearHorselink.*", "rearFoot.*", "rearUpr.*", "rearLwr.*", "rearFoot.*"))),
    "sphynx": dict(rest=None, body=dict(hips="hips", spine1="spine_01", spine2="spine_02", chest="chest", neck="neck_01", head="head", jaw="jaw"),
                   legs=_legs(("scapula.*", "hand.*", "f_digit3_01.*", "upperarm.*", "forearm.*", "f_digit3_01.*"),
                              (None, "foot.*", "h_digit3_01.*", "thigh.*", "shin.*", "h_digit3_01.*"))),
}


def carry(at, source, kind, clip, times, stay=True, reach=1.0, planted=False):
    """World turns (frames, bones, 3, 3) and hips (frames, 3) for our animal whose joints rest at `at`."""
    m = MAPS[kind]; body = Body(at); id_ = source.at
    W, P = source.pose(clip, times); W0, P0 = source.pose(m["rest"], np.zeros(1)); W0, P0 = W0[0], P0[0]
    turned = lambda bone: np.einsum("fij,kj->fik", W[:, id_[bone]], W0[id_[bone]])
    F = len(times); out = np.tile(np.eye(3), (F, len(ORDER), 1, 1))
    for ours, theirs in m["body"].items(): out[:, INDEX[ours]] = turned(theirs)
    for ear in ("earL", "earR"): out[:, INDEX[ear]] = out[:, INDEX["head"]]
    for i in range(7): out[:, INDEX[f"tail{i}"]] = out[:, INDEX["hips"]]
    # Sizes: how high the hips stand
    tops = [m["legs"][l][3] for l in ("hindL", "hindR")]; balls = [m["legs"][l][5] for l in ("hindL", "hindR")]
    theirs = np.mean([P0[id_[t]][1] for t in tops]) - np.mean([P0[id_[b]][1] for b in balls])
    ours = np.mean([at[INDEX[l + "Upper"]][1] - at[INDEX[l + "Toe"]][1] for l in ("hindL", "hindR")]); size = ours / theirs
    middle, middle0 = np.mean([P[:, id_[t]] for t in tops], 0), np.mean([P0[id_[t]] for t in tops], 0)
    ground0 = np.mean([P0[id_[m["legs"][l][5]]][1] for l in LEGS])
    drift = np.zeros((F, 3))
    if stay and F > 1: drift[:, [0, 2]] = np.linspace(0, 1, F)[:, None] * (middle[-1] - middle[0])[[0, 2]] + (middle[0] - middle0)[[0, 2]]
    ourMiddle = np.mean([at[INDEX[l + "Upper"]] for l in ("hindL", "hindR")], 0)
    hips = np.zeros((F, 3))
    for f in range(F):
        w = out[f]; goal = ourMiddle + (middle[f] - middle0 - drift[f]) * size
        hips[f] = goal - w[0] @ (ourMiddle - at[0])
        for leg in LEGS:
            shoulder, paw, toe, top, mid, ball = m["legs"][leg]
            if shoulder: w[INDEX[leg + "Shoulder"]] = 0.6 * (W[f, id_[shoulder]] @ W0[id_[shoulder]].T) + 0.4 * w[INDEX["chest"]]; u, _, v = np.linalg.svd(w[INDEX[leg + "Shoulder"]]); w[INDEX[leg + "Shoulder"]] = u @ v
            parent = w[PARENT[INDEX[leg + "Upper"]]]
            for part in ("Upper", "Lower"): w[INDEX[leg + part]] = parent
            w[INDEX[leg + "Paw"]] = W[f, id_[paw]] @ W0[id_[paw]].T; w[INDEX[leg + "Toe"]] = W[f, id_[toe]] @ W0[id_[toe]].T
            step = (P[f, id_[ball]] - P0[id_[ball]] - drift[f]) * size; step[[0, 2]] *= reach
            if planted and step[1] < .09: step[1] = 0
            goal = at[INDEX[leg + "Toe"]] + step; goal[1] = max(goal[1], at[INDEX[leg + "Toe"]][1] * .8)
            ankle = goal - w[INDEX[leg + "Paw"]] @ body.offset[INDEX[leg + "Toe"]]
            a, b, c = P[f, id_[top]], P[f, id_[mid]], P[f, id_[paw]]
            bend = b - a - unit(c - a) * ((b - a) @ unit(c - a)); own = parent @ np.array([0, 0, -1. if leg.startswith("front") else 1.])
            body.reach(w, hips[f], leg, ankle, unit(bend) + own * .8)
    return out, hips
