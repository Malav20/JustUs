"""How the hair grows: python fur.py <work folder> writes public/models/paws/{dog,cat}-fur.bin

Eight signed bytes for each corner of the mesh, after build.py: which way the hair lies, how long it is
(127 is LONGEST), and which way the body faces there without the folds of the skin. None grows on the eyes, the nose, in the mouth or under the paws."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from PIL import Image
from bones import ORDER
from build import EYES, OUT, picture
from even import around, smooth

LONGEST = .06
mix = lambda a, b, t: a + (b - a) * t


def main(kind, work):
    z = np.load(f"{work}/fit/{kind}-s.npz"); v, n, W, at, uv = (z[k].astype(np.float32) for k in ("v", "n", "W", "at", "uv"))
    share = lambda *names: W[:, [i for i, o in enumerate(ORDER) if any(o.startswith(a) or o.endswith(a) for a in names)]].sum(1)
    J = lambda name: at[ORDER.index(name)]
    x, y, d = np.abs(v[:, 0]), v[:, 1], v[:, 2]; up, ahead = n[:, 1], n[:, 2]
    ears, head = share("ear"), share("head", "jaw", "ear"); tail = share("tail"); leg = share("Lower", "Paw", "Toe"); paw = share("Paw", "Toe")
    eyes, size = EYES[kind]; nose = v[d.argmax()]

    # Back along the body, down the legs, away from the nose, and out along the tail
    lie = np.tile(np.float32([0, -.45, -1]), (len(v), 1)); one = lambda a: a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-9); t = lambda a: a[:, None]
    lie = mix(one(lie), np.float32([0, -.96, -.28]), t(leg)); lie = mix(lie, one(one(v - nose) + np.float32([0, -.3, 0])), t(np.clip(head, 0, 1))); lie = mix(lie, np.float32([0, -1, -.1]), t(ears))
    tails = [J(f"tail{i}") for i in range(7)]; ends = tails[1:] + [tails[-1] * 2 - tails[-2]]
    along = sum(t(W[:, ORDER.index(f"tail{i}")]) * one(b - a) for i, (a, b) in enumerate(zip(tails, ends))); lie = mix(lie, one(along + np.float32([0, -.35, 0])), t(np.clip(tail, 0, 1)))

    if kind == "dog":
        long = mix(.017, .026, smooth(-.2, -.8, up))
        long = mix(long, .034, smooth(.24, .34, d) * smooth(.34, .44, y) * smooth(-.1, .5, ahead))  # the bib
        long = mix(long, .024, smooth(.58, .66, y))
        long = mix(long, .034, smooth(-.26, -.36, d) * smooth(-.1, -.7, ahead) * smooth(.24, .34, y))  # trousers
        long = mix(long, mix(.006, .011, smooth(.08, .24, y)) + .02 * smooth(0, -.7, ahead) * smooth(.12, .24, y), np.clip(leg * 1.2, 0, 1)); long = mix(long, mix(.018, .04, smooth(.4, -.5, up)), tail)
        face = mix(.012, .003, smooth(.47, .58, d)); long = mix(long, face, np.clip(head, 0, 1)); long = mix(long, .013, ears)
        photo = (np.asarray(picture(work + "/fit", "dog-0").convert("RGB").resize((1024, 1024), Image.LANCZOS), np.float32) / 255) ** 2.2
        c = photo[np.clip((uv[:, 1] * 1024).astype(int), 0, 1023), np.clip((uv[:, 0] * 1024).astype(int), 0, 1023)]
        fur = smooth(.06, .13, c @ [.3, .59, .11]) * smooth(2.0, 1.7, c[:, 0] / (c[:, 1] + 1e-3))
        fur = np.where((head > .4) | (paw > .4), fur, 1)
    else:
        long = mix(.010, .015, smooth(-.2, -.8, up)); long = mix(long, .02, smooth(.16, .26, d) * smooth(.3, .4, y)); long = mix(long, mix(.004, .008, smooth(.06, .2, y)), np.clip(leg * 1.2, 0, 1)); long = mix(long, .016, tail)
        face = mix(.010, .003, smooth(.34, .43, d)); long = mix(long, face, np.clip(head, 0, 1)); long = mix(long, .003, ears)
        fur = smooth(.012, .022, np.linalg.norm(v - np.float32([.004, .588, .463]), axis=1))
    eye = np.min([np.linalg.norm((v - np.float32(e)) * [1, 1, .5], axis=1) for e in eyes], 0)
    fur = fur * smooth(size * 1.15, size * 1.9, eye) * smooth(.004, .02, y)
    # Neighbours agree on the length, but what is bare stays bare
    ones = np.ones(len(v), np.float32); long = around(v, t(long.astype(np.float32)), ones, .012)[:, 0] * np.minimum(fur, around(v, t(fur.astype(np.float32)), ones, .005)[:, 0])
    soft = one(around(v, n, ones, .022)); thin = np.clip(np.maximum(ears, head * .8) + paw, 0, 1); soft = one(mix(soft, n, t(thin)))  # both sides of an ear are too close
    long = long * smooth(.1, .6, (soft * n).sum(1))  # none out of a fold
    lie = around(v, lie.astype(np.float32), ones, .015); lie = one(lie - soft * (lie * soft).sum(1, keepdims=True))
    out = np.c_[lie, long / LONGEST, soft, np.zeros(len(v))]; np.round(np.clip(out, -1, 1) * 127).astype(np.int8).tofile(f"{OUT}/{kind}-fur.bin")
    print(kind, len(v), "longest", long.max().round(3), "usual", np.median(long).round(4))


if __name__ == "__main__":
    for kind in ("dog", "cat"): main(kind, sys.argv[1])
