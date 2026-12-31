"""Prepare extra Paws Island ground layers from the local Poly Haven CC0 library.

Run python models/world/strand.py <photos> <public/models/world> with ffmpeg on PATH.
Input folders use the same names as the Poly Haven assets. Each contains
diff.jpg and nor_gl.jpg. Keep the OpenGL normals in linear colour space.
"""
from pathlib import Path
from subprocess import run
import sys


def build(photos, destination):
    destination.mkdir(parents=True, exist_ok=True)
    for asset, name in (("coast_sand_02", "strand"), ("concrete_pavers_02", "paving")):
        for channel in ("diff", "nor_gl"):
            for side, suffix in ((1024, ""), (512, "-small")):
                source = photos / asset / f"{channel}.jpg"
                target = destination / f"{name}-{channel}{suffix}.webp"
                run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(source),
                     "-vf", f"scale={side}:{side}:flags=lanczos",
                     "-c:v", "libwebp", "-quality", "88", str(target)], check=True)


if __name__ == "__main__":
    build(Path(sys.argv[1]), Path(sys.argv[2]))
