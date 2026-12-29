"""Paints the other coats from the two photos: python coats.py <work folder> [coat ...]

The hairs, their light and shade, and what is not fur (eyes, nose, mouth, ears) stay as they are in
the photo. Only the colours change, and for some coats where the markings are."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from PIL import Image
from build import EYES, OUT, picture
from even import even, seams

SIZE = 2048
LUMA = np.array([.3, .59, .11], np.float32)
hexed = lambda c: (np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255) ** 2.2
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def blur(a, r):
    """Three times a plain average is nearly a soft blur, and quick."""
    k = max(1, round(r))
    for axis in (0, 1) * 3:
        pad = [(0, 0)] * a.ndim; pad[axis] = (k + 1, k); c = np.cumsum(np.pad(a, pad, "edge").astype(np.float64), axis); n = a.shape[axis]
        a = ((np.take(c, range(2 * k + 1, 2 * k + 1 + n), axis) - np.take(c, range(n), axis)) / (2 * k + 1)).astype(np.float32)
    return a


def unfold(z, size=SIZE // 4):
    """For every pixel of the picture: which point of the resting animal it is on, and which way that faces."""
    uv, v, n, ix = z["uv"] * size, z["v"], z["n"], z["ix"]; out = np.zeros((size, size, 6), np.float32); hit = np.zeros((size, size), bool); all_ = np.c_[v, n].astype(np.float32)
    for tri in ix:
        a, b, c = uv[tri]; x0, y0 = np.floor(np.minimum(np.minimum(a, b), c) - 1).astype(int); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c) + 1).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, size), min(y1, size); area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if x1 <= x0 or y1 <= y0 or abs(area) < 1e-9: continue
        X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5); w1 = ((X - a[0]) * (c[1] - a[1]) - (Y - a[1]) * (c[0] - a[0])) / area; w2 = ((b[0] - a[0]) * (Y - a[1]) - (b[1] - a[1]) * (X - a[0])) / area; w0 = 1 - w1 - w2
        ok = (w0 > -.35) & (w1 > -.35) & (w2 > -.35); inside = (w0 >= 0) & (w1 >= 0) & (w2 >= 0); here = ok & (inside | ~hit[y0:y1, x0:x1])
        out[y0:y1, x0:x1][here] = (w0[..., None] * all_[tri[0]] + w1[..., None] * all_[tri[1]] + w2[..., None] * all_[tri[2]])[here]; hit[y0:y1, x0:x1] |= inside
    return np.stack([np.asarray(Image.fromarray(out[..., i], "F").resize((SIZE, SIZE), Image.BILINEAR)) for i in range(6)], -1)


def noise(p, scale, seed=0):
    """Soft patches in space, about 1 / scale wide, from 0 to 1."""
    q = p * scale + seed * 17.3; i = np.floor(q).astype(np.int64); f = q - i; f = f * f * (3 - 2 * f); total = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = ((i[..., 0] + dx) * 73856093 ^ (i[..., 1] + dy) * 19349663 ^ (i[..., 2] + dz) * 83492791 ^ seed * 2654435761) & 0xffffffff; h = (h ^ (h >> 13)) * 1274126177 & 0xffffffff
                w = (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]) * (f[..., 2] if dz else 1 - f[..., 2]); total = total + w * ((h ^ (h >> 16)) & 0xffff) / 65535
    return total.astype(np.float32)


def spots(p, scale, seed=0):
    """How far it is to the nearest spot, in spot widths, and a number for that spot."""
    q = p * scale; i = np.floor(q).astype(np.int64); best = np.full(p.shape[:2], 9, np.float32); who = np.zeros(p.shape[:2], np.float32)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = i + [dx, dy, dz]; h = ((c[..., 0] * 73856093) ^ (c[..., 1] * 19349663) ^ (c[..., 2] * 83492791) ^ seed) & 0xffffffff
                r = [((h * m & 0xffffffff) ^ ((h * m & 0xffffffff) >> 15)) & 1023 for m in (1274126177, 2246822519, 3266489917)]
                d = np.linalg.norm(q - (c + .5 + (np.stack(r, -1) / 1023 - .5) * .62), axis=-1); near = d < best; best = np.where(near, d, best); who = np.where(near, r[0] / 1023, who)
    return best.astype(np.float32), who.astype(np.float32)


def save(name, linear):
    linear = linear[tuple(edges)]
    out = Image.fromarray((np.clip(linear, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8)); out.save(os.path.join(OUT, name + ".webp"), "WEBP", quality=82, method=4)
    out.resize((out.width // 2, out.height // 2), Image.BOX).save(os.path.join(OUT, name + "-small.webp"), "WEBP", quality=82, method=6)  # for phones


edges = None


def main(work, only):
    global edges
    wanted = lambda name: not only or name in only
    for kind in ("cat", "dog"):
        names = ("ginger", "calico", "tuxedo", "tabby", "black", "white", "lion", "cheetah") if kind == "cat" else ("golden", "cream", "red")
        if not any(map(wanted, names)): continue
        z = np.load(f"{work}/fit/{kind}-s.npz"); photo = (np.asarray(picture(work + "/fit", f"{kind}-0").convert("RGB").resize((SIZE, SIZE), Image.LANCZOS), np.float32) / 255) ** 2.2
        edges = seams(z["uv"], z["ix"], SIZE)
        kept = f"{work}/fit/{kind}-at.npy"  # takes a minute, and only changes with the model
        if not os.path.exists(kept) or os.path.getmtime(kept) < os.path.getmtime(f"{work}/fit/{kind}-s.npz"): np.save(kept, unfold(z).astype(np.float16))
        at = np.load(kept).astype(np.float32); p, facing = at[..., :3], at[..., 3:]; light = photo @ LUMA; colour = (photo.max(-1) - photo.min(-1)) / (photo.max(-1) + 1e-4)
        eyes, size = EYES[kind]; eye = np.min([np.linalg.norm((p - e) * [1, 1, .5], axis=-1) for e in eyes], 0)
        soft = blur(light, 10); hair = np.clip(light / (soft + .012), .35, 2.2)  # each hair against its neighbours
        if kind == "dog":
            head = smooth(.33, .42, p[..., 2]) * smooth(.62, .68, p[..., 1])
            keep = np.maximum(smooth(size * 1.5, size * 1.05, eye), smooth(.12, .05, light) * smooth(.5, .54, p[..., 2]) * head)  # eyes, nose, lips
            red = photo[..., 0] / (photo[..., 1] + 1e-3); pink = smooth(1.75, 2.1, red) * smooth(1.35, 1.0, photo[..., 1] / (photo[..., 2] + 1e-3)) * head; keep = blur(np.clip(np.maximum(keep, pink), 0, 1), 1.5)[..., None]
            photo = even(photo, p, facing, keep); light = photo @ LUMA
            if wanted("golden"): save("golden", photo); print("golden")
            for name, tint, gain, power in (("cream", (1.0, .8, .52), 1.6, .8), ("red", (.86, .41, .15), .62, 1.12)):
                if not wanted(name): continue
                base = np.array(tint, np.float32); base = base / base.max(); grey = (light * gain)[..., None] ** power; fur = grey * base / (base @ LUMA)
                save(name, photo * keep + (fur * .86 + photo * .14) * (1 - keep)); print(name)
            continue
        if wanted("ginger"): save("ginger", photo); print("ginger")
        # The cat: what is white, what is stripe, what isn't fur
        white = blur(smooth(.42, .2, colour) * smooth(.2, .4, light), 2); head = smooth(.27, .33, p[..., 2]) * smooth(.53, .57, p[..., 1])
        nose = smooth(.02, .012, np.linalg.norm(p - [.004, .588, .463], axis=-1)); inner = smooth(.67, .69, p[..., 1]) * smooth(.15, .45, facing[..., 2]) * smooth(.72, .5, colour) * smooth(.045, .06, np.abs(p[..., 0]))
        keep = np.clip(np.maximum(smooth(size * 1.32, size * 1.02, eye), np.maximum(nose, inner * .85)), 0, 1); keep = blur(keep, 1.5)[..., None]
        around = blur(light * (1 - white), 60) / (blur(1 - white, 60) + .02); stripe = smooth(1.02, .62, blur(light, 3) / (around + 1e-3)) * (1 - white)
        shade = np.clip(hair, .5, 1.7)[..., None]; mix = lambda a, b, t: a * (1 - t[..., None]) + b * t[..., None]; whole = np.ones_like(light)[..., None]
        ivory = photo * white[..., None] + (hexed("#efe6da") * shade ** .7) * (1 - white[..., None]); warm = p * np.array([1, 1, 1], np.float32)
        def done(name, fur): save(name, photo * keep + fur * (1 - keep)); print(name)
        if wanted("tabby"): done("tabby", mix(mix(hexed("#a69f94") * whole, hexed("#38332e") * whole, stripe) * shade, photo * [.97, 1, 1.03], white))
        if wanted("tuxedo"): done("tuxedo", mix(mix(hexed("#2b2829") * whole, hexed("#1f1d1f") * whole, stripe) * shade ** 1.5, photo, white))
        if wanted("black"): done("black", mix(mix(hexed("#2c292a") * whole, hexed("#201e20") * whole, stripe) * shade ** 1.5, hexed("#353134") * whole * shade, white))
        if wanted("white"): done("white", ivory)
        if wanted("calico"):
            wobble = np.stack([noise(warm, 9, s) for s in (1, 2, 3)], -1) - .5; q = warm + wobble * .07; a, b = noise(q, 5.2, 11), noise(q, 6.1, 23); up = smooth(-.55, .35, facing[..., 1]) * smooth(.12, .3, p[..., 1])
            orange, black = smooth(.5, .53, a * (.55 + .5 * up)), smooth(.47, .54, b * (.55 + .5 * up)); fur = mix(ivory, photo * [1.05, .98, .9], orange * (1 - white * .85)); done("calico", mix(fur, mix(hexed("#2d2624") * whole, hexed("#1f1a19") * whole, stripe) * shade ** 1.4, black * (1 - white * .85)))
        sand = lambda base, pale: mix(mix(hexed(base) * whole, hexed(pale) * whole, smooth(.1, -.55, facing[..., 1]) * smooth(.45, .3, p[..., 1])) * (shade * .92 + .08), photo, white * .9)
        if wanted("lion"):
            faint = stripe * .22; tip = smooth(-.56, -.6, p[..., 2]) if p[..., 2].min() < -.56 else smooth(.86, .9, p[..., 1]); done("lion", mix(mix(sand("#d3a262", "#f0dcb6"), hexed("#8a5a2c") * whole * shade, faint), hexed("#4a2c1a") * whole * shade, tip))
        if wanted("cheetah"):
            far, who = spots(warm + (np.stack([noise(warm, 30, s) for s in (4, 5, 6)], -1) - .5) * .012, 27); small, who2 = spots(warm, 48, 5); face = head * smooth(.36, .4, p[..., 2])
            dots = smooth(.36, .29, far * (.9 + .35 * who)) * (1 - head) + smooth(.3, .22, small) * head * (1 - face); tail = p[..., 2] < -.33; rings = smooth(.2, .5, np.sin(p[..., 1] * 95)) * tail; dots = np.where(tail, rings, dots)
            tear = np.max([smooth(.0052, .0025, np.abs(p[..., 0] - (e[0] * .72 - np.sign(e[0]) * 0 + (p[..., 1] - .6) * np.sign(e[0]) * .22))) * smooth(.642, .632, p[..., 1]) * smooth(.566, .576, p[..., 1]) for e in eyes], 0) * face
            done("cheetah", mix(sand("#d9a85c", "#f6e9cf"), hexed("#221813") * whole * shade, np.clip(np.maximum(dots * (1 - white * .8), tear), 0, 1)))


if __name__ == "__main__": main(sys.argv[1], sys.argv[2:])
