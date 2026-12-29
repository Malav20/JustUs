"""Makes the small pictures on the cars from those that came with the models.

    python -P car-pictures.py <folder with the raw cars> <folder with the opened models> <apps/web/public/drive/cars>
"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

RAW, SOURCE, TARGET = sys.argv[1:4]
SIZE = {"tyre": 1024, "tail": 1024, "dials": 512, "map": 512, "signs1": 1024, "signs2": 1024, "signs3": 256, "speaker": 256, "belt": 256, "rug": 256, "taillight": 64}

for car in ("porsche", "bmw"):
    os.makedirs(f"{TARGET}/{car}", exist_ok=True)
    for key, files in json.load(open(f"{RAW}/{car}.json"))["pictures"].items():
        for name, file in (("", files["color"]), ("-slope", files["slope"])):
            if not file or key == "plate":
                continue
            image = Image.open(f"{SOURCE}/{car}/textures/{file}").convert("RGB")
            if car == "porsche" and key == "carbon":
                image = image.getchannel("G").convert("RGB")  # it only holds how rough the threads are
            most = SIZE.get(key, 512)
            if max(image.size) > most:
                image = image.resize([max(1, round(side * most / max(image.size))) for side in image.size], Image.LANCZOS)
            image.save(f"{TARGET}/{car}/{key}{name}.webp", quality=90 if name else 86, method=6)

# The car came with a real plate from Texas. This one is ours
plate = Image.new("RGB", (512, 256), "#eceef0")
draw = ImageDraw.Draw(plate)
draw.rounded_rectangle((5, 5, 506, 250), 26, outline="#14171c", width=7)
draw.text((256, 134), "JUST US", font=ImageFont.truetype("bahnschrift.ttf", 122), fill="#14171c", anchor="mm")
plate = plate.transpose(Image.FLIP_TOP_BOTTOM)  # the model has it that way up
plate.save(f"{TARGET}/bmw/plate.webp", quality=90)
