"""How a dog and a cat walk, trot and gallop, built from how real ones do it: which paw lands when, how long it
stays down, how the wrist folds and the heel lifts, and what the back, the shoulders and the head do meanwhile.

While a paw is down it goes backwards exactly as fast as the animal goes forwards, so it never slides.
One round of steps goes from 0 to 1 and starts when the left hind paw lands. Metres are those of the model."""
import numpy as np
from body import INDEX, LEGS, Body, turn, unit
from bones import ORDER, PARENT

X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
lift = lambda a: turn(X, -a)  # a positive angle lifts the front
wave = lambda t, top, times=1: np.cos(2 * np.pi * times * (t - top))  # 1 at `top`

# stride: how far one round gets it. down: the share of the round that a paw is on the ground, hind and front.
# lands: when each paw lands. high: how far a paw is lifted. wide: how far from the middle it is put down.
GAITS = {
    "dog": {
        # Paws of one side after each other, hind before front
        "amble": dict(speed=.55, frames=24, stride=.60, down=(.67, .67), lands=dict(hindL=0, frontL=.23, hindR=.5, frontR=.73), high=(.035, .045), wide=(.092, .078)),
        "walk": dict(speed=1.35, frames=24, stride=.92, down=(.585, .58), lands=dict(hindL=0, frontL=.21, hindR=.5, frontR=.71), high=(.05, .065), wide=(.08, .068)),
        # Across: a hind paw together with the front paw of the other side
        "trot": dict(speed=2.25, frames=20, stride=1.13, down=(.42, .43), lands=dict(hindL=0, frontR=.01, hindR=.5, frontL=.51), high=(.085, .10), wide=(.062, .052)),
        # Round: both hind paws, a leap, both front paws, and gathered in the air
        "run": dict(speed=4.3, frames=24, stride=1.92, down=(.25, .24), lands=dict(hindL=0, hindR=.10, frontR=.43, frontL=.56), high=(.15, .14), wide=(.07, .05)),
    },
    "cat": {
        "amble": dict(speed=.5, frames=24, stride=.50, down=(.67, .67), lands=dict(hindL=0, frontL=.24, hindR=.5, frontR=.74), high=(.03, .035), wide=(.055, .042)),
        "walk": dict(speed=1.25, frames=24, stride=.77, down=(.595, .59), lands=dict(hindL=0, frontL=.22, hindR=.5, frontR=.72), high=(.04, .05), wide=(.045, .034)),
        "trot": dict(speed=2.2, frames=20, stride=.98, down=(.41, .40), lands=dict(hindL=0, frontR=.0, hindR=.5, frontL=.5), high=(.06, .07), wide=(.04, .032)),
        "run": dict(speed=5.2, frames=24, stride=1.85, down=(.215, .21), lands=dict(hindL=0, hindR=.075, frontR=.44, frontL=.54), high=(.115, .115), wide=(.055, .04)),
    },
}
# How the trunk goes with it. low: how much lower it is carried. bob: up and down. roll, yaw: of the hips.
# sway: from side to side. pitch: nose down over the front paws. fold: how the back rounds and stretches.
TRUNK = {
    "dog": {
        "amble": dict(low=.012, bob=.006, roll=.03, yaw=.035, sway=.009, nod=.02, neck=-.16),
        "walk": dict(low=.016, bob=.009, roll=.04, yaw=.055, sway=.007, nod=.035, neck=-.2),
        "trot": dict(low=.022, bob=.016, roll=.018, yaw=.03, sway=.002, nod=.012, neck=-.12),
        "run": dict(low=.045, bob=.012, pitch=.085, fold=.17, straight=.03, nod=.0, neck=-.42),
    },
    "cat": {
        "amble": dict(low=.014, bob=.004, roll=.035, yaw=.05, sway=.006, nod=.012, neck=-.36),
        "walk": dict(low=.018, bob=.006, roll=.045, yaw=.075, sway=.005, nod=.02, neck=-.42),
        "trot": dict(low=.024, bob=.011, roll=.02, yaw=.04, sway=.001, nod=.008, neck=-.42),
        "run": dict(low=.045, bob=.01, pitch=.08, fold=.26, straight=.05, nod=.0, neck=-.6),
    },
}
# The angle of a paw and of its toes over one step: below zero the heel is up. The moments are 0 to 1 while it is
# down, and 1 to 2 while it swings forwards.
ROLL = {
    "hind": [(0, .16, .10), (.12, .10, 0), (.5, -.08, 0), (.78, -.34, 0), (1, -.74, -.36), (1.16, -.98, -1.05), (1.42, -.80, -.95), (1.7, -.18, -.15), (1.88, .16, .16)],
    "front": [(0, .20, .10), (.10, .10, 0), (.5, -.05, 0), (.78, -.32, 0), (1, -.80, -.42), (1.17, -1.30, -1.30), (1.36, -1.42, -1.70), (1.58, -.92, -1.15), (1.80, -.12, -.12), (1.93, .18, .10)],
}


def round_curve(moments, values):
    """A smooth curve through the given points that begins again where it ends."""
    t = np.array([moments[-2] - 2, moments[-1] - 2, *moments, moments[0] + 2, moments[1] + 2]); v = np.array([values[-2], values[-1], *values, values[0], values[1]], float)
    d = np.diff(v) / np.diff(t); m = np.zeros(len(v))
    for i in range(1, len(v) - 1):  # flat at the ends of a swing, so that nothing overshoots
        if d[i - 1] * d[i] > 0: h0, h1 = t[i] - t[i - 1], t[i + 1] - t[i]; w0, w1 = 2 * h1 + h0, h1 + 2 * h0; m[i] = (w0 + w1) / (w0 / d[i - 1] + w1 / d[i])
    def at(x):
        k = int(np.clip(np.searchsorted(t, x, "right") - 1, 0, len(t) - 2)); h = t[k + 1] - t[k]; s = (x - t[k]) / h
        return (2*s**3 - 3*s**2 + 1) * v[k] + (s**3 - 2*s**2 + s) * h * m[k] + (3*s**2 - 2*s**3) * v[k + 1] + (s**3 - s**2) * h * m[k + 1]
    return at


CURVES = {leg: [round_curve([p[0] for p in ROLL[leg]], [p[i] for p in ROLL[leg]]) for i in (1, 2)] for leg in ROLL}


def step(t, stride, down, high, isFront):
    """Where a paw is at moment t after it landed: how far ahead of the middle of its step, how high, and the moment on the scale of ROLL."""
    far = stride * down
    if t < down: return far * (.5 - t / down), 0., t / down
    s = (t - down) / (1 - down)
    # It leaves and lands with part of the speed of the ground, as a leg that swings does
    out, back = -stride * (1 - down) * .75, -stride * (1 - down) * .45
    z = (2*s**3 - 3*s**2 + 1) * -far / 2 + (s**3 - 2*s**2 + s) * out + (3*s**2 - 2*s**3) * far / 2 + (s**3 - s**2) * back
    peak = .42 if isFront else .36; k = np.log(.5) / np.log(peak)
    return z, high * np.sin(np.pi * s ** k) ** 1.35, 1 + s


def gait(kind, name, at):
    """World turns (frames, bones, 3, 3) and hips (frames, 3), and how far one round gets it."""
    g, b = GAITS[kind][name], TRUNK[kind][name]; body = Body(at); F = g["frames"]; at = body.at
    W, H = np.zeros((F, len(ORDER), 3, 3)), np.zeros((F, 3)); I = INDEX
    middle = (at[I["hindLUpper"]] + at[I["hindRUpper"]]) / 2; isRun = name == "run"; tip = .055 if kind == "dog" else .042
    lands, (dh, df) = g["lands"], g["down"]
    pitch, fold = b.get("pitch", 0), b.get("fold", 0)
    # When the body is over its paws
    over = lambda leg: lands[leg] + (df if leg.startswith("front") else dh) / 2
    fronts = (over("frontL") + over("frontR")) / 2 if isRun else over("frontL")
    for f in range(F):
        t = f / F; w = np.tile(np.eye(3), (len(ORDER), 1, 1))
        if isRun:
            hinds = (over("hindL") + over("hindR")) / 2
            nose = -pitch * wave(t, fronts); bent = b["straight"] + fold * wave(t, .94)
            y = -b["low"] + pitch * .34 * wave(t, fronts) + b["bob"] * wave(t, .37, 2); x = roll = yaw = 0.
            back = [nose + bent * .75, nose + bent * .3, nose - bent * .3, nose - bent * .55]; side = [0, 0, 0, 0]; chestRoll = 0.; nod = 0.
        else:
            isTrot = name == "trot"
            hinds = over("hindL")
            # Walking, the body rises over each straight leg; trotting, it sinks into it and is thrown up again
            up = b["bob"] * wave(t, hinds, 2) * (-1 if isTrot else 1); upFront = b["bob"] * wave(t, fronts, 2) * (-1 if isTrot else 1)
            y = -b["low"] + up; nose = (upFront - up) / (at[I["chest"]][2] - at[0][2])
            x = b["sway"] * wave(t, hinds); roll = b["roll"] * wave(t, hinds)  # over the leg that carries it, and hanging down on the other side
            yaw = -b["yaw"] * wave(t, lands["hindL"])  # the hip goes along with the leg that reaches forwards
            chestYaw = -b["yaw"] * .75 * wave(t, lands["frontL"]); chestRoll = b["roll"] * .6 * wave(t, fronts); nod = b["nod"] * wave(t, fronts + .06, 2) * (.5 if isTrot else 1)
            back = [nose] * 4; side = [yaw, yaw * .55 + chestYaw * .1, yaw * .1 + chestYaw * .55, chestYaw]
        rolls = [roll, roll * .7 + chestRoll * .1, roll * .2 + chestRoll * .6, chestRoll]
        for bone, a, s, r in zip(("hips", "spine1", "spine2", "chest"), back, side, rolls): w[I[bone]] = turn(Y, s) @ lift(a) @ turn(Z, r)
        # The body turns round the hip joints and not round the root
        hips = middle + np.array([x, y, 0]) - w[0] @ (middle - at[0])
        if isRun: hips[2] += .03 * wave(t, .37)
        w[I["neck"]] = turn(Y, side[3] * .4) @ lift(b["neck"] + back[3] * .35 + nod)
        level = lift(b["neck"] * (.12 if kind == "dog" else .06) + back[3] * .1 - nod * .3)
        for bone in ("head", "jaw", "earL", "earR"): w[I[bone]] = level
        for i in range(7): w[I[f"tail{i}"]] = w[0]
        for leg in LEGS:
            isFront = leg.startswith("front"); sideways = 1 if leg.endswith("L") else -1; down = df if isFront else dh
            z, h, moment = step((t - lands[leg]) % 1, g["stride"], down, g["high"][isFront], isFront)
            heel, toes = (curve(moment) for curve in CURVES["front" if isFront else "hind"])
            strong = {"amble": .8, "walk": .95, "trot": 1.0, "run": 1.08}[name]; heel, toes = heel * strong, toes * strong
            parent = w[PARENT[I[leg + "Upper"]]]
            if isFront:
                # The shoulder blade swings along
                blade = w[I["chest"]] @ lift(np.clip(z / (g["stride"] * down) * 2, -1.2, 1.2) * (.2 if not isRun else .3)); w[I[leg + "Shoulder"]] = blade; parent = blade
            for part in ("Upper", "Lower"): w[I[leg + part]] = parent
            w[I[leg + "Paw"]] = lift(heel); w[I[leg + "Toe"]] = lift(toes)
            rest = at[I[leg + "Toe"]]
            centre = (at[I[leg + "Upper"]][2] - (.06 if kind == "dog" else .068) + (-.03 if isRun else 0)) if isFront else at[I[leg + "Upper"]][2] + (.035 if isRun else -.005)
            goal = np.array([g["wide"][isFront] * sideways, rest[1] + h + tip * max(0., np.sin(-toes)) * (1 if moment <= 1 else .35), centre + z])
            ankle = goal - w[I[leg + "Paw"]] @ body.offset[I[leg + "Toe"]]
            body.reach(w, hips, leg, ankle, parent @ np.array([.12 * sideways, 0, -1. if isFront else 1.]))
        W[f], H[f] = w, hips
    return (W, H), g["stride"]


if __name__ == "__main__":
    # How far each leg is stretched, and how steady the joints move
    import sys
    for kind in ("dog", "cat"):
        at = np.load(f"{sys.argv[1]}/fit/{kind}-s.npz")["at"]; body = Body(at)
        for name in GAITS[kind]:
            (w, h), stride = gait(kind, name, at); P = np.array([body.places(a, b) for a, b in zip(w, h)]); out = []
            for leg in ("hindL", "frontL"):
                u, l, p = (INDEX[leg + x] for x in ("Upper", "Lower", "Paw")); full = np.linalg.norm(body.offset[l]) + np.linalg.norm(body.offset[p]); r = np.linalg.norm(P[:, p] - P[:, u], axis=1) / full
                a, b = P[:, u] - P[:, l], P[:, p] - P[:, l]; knee = np.degrees(np.arccos((a * b).sum(1) / np.linalg.norm(a, axis=1) / np.linalg.norm(b, axis=1)))
                out.append(f"{leg}: stretched {r.min():.2f}..{r.max():.3f}, joint {knee.min():.0f}..{knee.max():.0f} deg, fastest {np.abs(np.diff(np.r_[knee, knee[0]])).max():.0f} per frame")
            print(f"{kind} {name:5} {GAITS[kind][name]['speed'] / stride:.2f} rounds/s | " + " | ".join(out))
