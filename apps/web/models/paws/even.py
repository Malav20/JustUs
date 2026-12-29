"""Makes a photo of fur healthy: one soft run of colour over the body, without the pale bands, bald looking
patches and dark folds that the photo has. The single hairs stay."""
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_erosion, distance_transform_edt, gaussian_filter, map_coordinates

LUMA = np.array([.3, .59, .11], np.float32)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
hexed = lambda c: (np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255) ** 2.2


def around(p, value, weight, radius, cell=.005):
    """The mean of value near every point in space, so that it knows nothing of the seams of the picture."""
    ok = weight > .01; q = p[ok]; low = q.min(0) - 6 * radius; size = np.ceil((q.max(0) + 6 * radius - low) / cell).astype(int) + 1
    i = np.round((q - low) / cell).astype(int); flat = np.ravel_multi_index(i.T, size); w = weight[ok]
    grid = lambda a: gaussian_filter(np.bincount(flat, a, int(np.prod(size))).reshape(size).astype(np.float32), radius / cell, truncate=3)
    total = grid(w); at = ((p.reshape(-1, 3) - low) / cell).T
    out = np.stack([map_coordinates(grid(value[ok][:, c] * w) / (total + 1e-6), at, order=1, mode="nearest") for c in range(value.shape[-1])], -1)
    return out.reshape(value.shape).astype(np.float32)


def golden(p, facing):
    """The colour of a well kept golden retriever at every point: rich on the back, cream where the hair is long."""
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]; up, ahead = facing[..., 1], facing[..., 2]
    head = smooth(.36, .46, z) * smooth(.62, .70, y); tail = smooth(-.38, -.46, z); leg = smooth(.42, .26, y) * (1 - tail)
    back, side, cream = hexed("#b87f48"), hexed("#c99a63"), hexed("#e3c59b")
    light = np.zeros_like(y)
    for part in (smooth(-.15, -.8, up) * (1 - head),                                         # the belly
                 smooth(.24, .36, z) * smooth(.66, .48, y) * smooth(-.1, .6, ahead) * (1 - head),  # the chest
                 leg * smooth(.1, -.7, ahead) * .8, leg * smooth(.22, .04, y) * .55,          # feathers and paws
                 tail * smooth(.35, -.5, up),                                                 # the flag of the tail
                 smooth(-.24, -.36, z) * smooth(-.1, -.8, ahead) * smooth(.56, .46, y) * (1 - tail) * .85):  # trousers
        light = 1 - (1 - light) * (1 - part)
    rich = smooth(-.1, .85, up) * (1 - leg)
    c = side + (back - side) * rich[..., None]
    return c + (cream - c) * light[..., None], head


def even(photo, p, facing, keep):
    fur = 1 - keep[..., 0]; valid = (np.abs(p).sum(-1) > 1e-4).astype(np.float32)
    near = around(p[::2, ::2], photo[::2, ::2], (fur * valid)[::2, ::2], .009)
    near = np.repeat(np.repeat(near, 2, 0), 2, 1)
    want, head = golden(p, facing); want = around(p[::2, ::2], want[::2, ::2], valid[::2, ::2], .02); want = np.repeat(np.repeat(want, 2, 0), 2, 1)
    # Each hair against the hairs around it, a little softer than in the photo
    hair = np.clip((photo @ LUMA) / (near @ LUMA + .004), .4, 2.0) ** .5
    whole = want * hair[..., None]
    # The face is what makes it a dog: there the photo stays, only a little warmer and more even
    share = (1 - .62 * head)[..., None]
    out = photo * (1 - share) + whole * share
    return photo * keep + out * (1 - keep)


def seams(uv, ix, size):
    """For every pixel the nearest one that is on the animal: around each piece of the picture its own colour
    goes on, or the seams would show from afar and through the fur."""
    mask = Image.new("1", (size, size)); draw = ImageDraw.Draw(mask)
    for tri in (uv * size)[ix]: draw.polygon([tuple(p) for p in tri.tolist()], fill=1)
    return distance_transform_edt(~binary_erosion(np.asarray(mask), iterations=1), return_distances=False, return_indices=True)
