"""Where the joints are inside the downloaded dog and cat, once each stands along z with its left at +x.

The names are those of src/game/animal/skeleton.ts, plus shoulder blades and toes."""

TAIL = 7


def _pair(name, right, left):
    return {f"{name.replace('*', 'R')}": right, f"{name.replace('*', 'L')}": left}


DOG = {
    "hips": (-.045, .56, -.28), "spine1": (-.05, .585, -.13), "spine2": (-.05, .585, .03), "chest": (-.05, .575, .16),
    "neck": (-.045, .62, .29), "head": (-.01, .765, .415), "jaw": (.045, .735, .47),
    "earR": (-.07, .855, .485), "earL": (.10, .855, .35),
    **_pair("front*Shoulder", (-.105, .64, .20), (.005, .64, .20)), **_pair("front*Upper", (-.15, .46, .34), (.045, .46, .34)),
    **_pair("front*Lower", (-.165, .355, .215), (.052, .355, .215)), **_pair("front*Paw", (-.166, .095, .295), (.05, .095, .295)),
    **_pair("front*Toe", (-.167, .035, .35), (.06, .035, .35)),
    **_pair("hind*Upper", (-.115, .52, -.31), (.03, .52, -.30)), **_pair("hind*Lower", (-.15, .345, -.215), (.085, .345, -.185)),
    **_pair("hind*Paw", (-.143, .17, -.372), (.103, .17, -.332)), **_pair("hind*Toe", (-.185, .04, -.335), (.125, .04, -.285)),
    **{f"tail{i}": p for i, p in enumerate([(-.035, .555, -.39), (-.02, .51, -.435), (0, .468, -.485), (.02, .437, -.535), (.045, .41, -.585), (.065, .385, -.63), (.08, .355, -.67)])},
}
CAT = {
    "hips": (-.01, .46, -.23), "spine1": (-.005, .475, -.12), "spine2": (0, .475, .0), "chest": (.005, .465, .115),
    "neck": (.005, .50, .20), "head": (.015, .605, .275), "jaw": (-.05, .575, .335),
    "earR": (-.055, .705, .27), "earL": (.04, .705, .385),
    **_pair("front*Shoulder", (-.06, .535, .13), (.075, .535, .13)), **_pair("front*Upper", (-.085, .38, .235), (.105, .38, .235)),
    **_pair("front*Lower", (-.078, .27, .15), (.118, .27, .155)), **_pair("front*Paw", (-.052, .085, .182), (.108, .085, .185)),
    **_pair("front*Toe", (-.05, .03, .222), (.108, .03, .228)),
    **_pair("hind*Upper", (-.08, .42, -.25), (.065, .42, -.25)), **_pair("hind*Lower", (-.14, .26, -.165), (.095, .26, -.165)),
    **_pair("hind*Paw", (-.15, .145, -.293), (.09, .145, -.293)), **_pair("hind*Toe", (-.168, .03, -.245), (.11, .03, -.24)),
    **{f"tail{i}": p for i, p in enumerate([(-.025, .51, -.315), (-.05, .585, -.355), (-.08, .66, -.39), (-.10, .735, -.418), (-.10, .80, -.42), (-.075, .845, -.395), (-.035, .85, -.355)])},
}
# Where the last bones of a chain end
ENDS = {
    "dog": {"head": (.15, .77, .58), "jaw": (.14, .675, .56), "earR": (-.04, .73, .53), "earL": (.12, .73, .33), "frontRToe": (-.167, .02, .405), "frontLToe": (.062, .02, .41), "hindRToe": (-.21, .02, -.27), "hindLToe": (.135, .02, -.215), "tail6": (.088, .32, -.71)},
    "cat": {"head": (-.10, .62, .40), "jaw": (-.105, .565, .395), "earR": (-.08, .775, .24), "earL": (.063, .765, .415), "frontRToe": (-.05, .02, .255), "frontLToe": (.108, .02, .262), "hindRToe": (-.172, .02, -.205), "hindLToe": (.113, .02, -.20), "tail6": (.0, .84, -.31)},
}
PLACES = {"dog": DOG, "cat": CAT}


def parent(name):
    if name == "hips": return None
    if name.startswith("tail"): return f"tail{int(name[4:]) - 1}" if name != "tail0" else "hips"
    for leg, top in (("front", "chest"), ("hind", "hips")):
        if name.startswith(leg):
            chain = ["Shoulder", "Upper", "Lower", "Paw", "Toe"] if leg == "front" else ["Upper", "Lower", "Paw", "Toe"]
            side, part = name[len(leg)], name[len(leg) + 1:]
            i = chain.index(part)
            return f"{leg}{side}{chain[i - 1]}" if i else top
    return {"spine1": "hips", "spine2": "spine1", "chest": "spine2", "neck": "chest", "head": "neck", "jaw": "head", "earL": "head", "earR": "head"}[name]


ORDER = ["hips", "spine1", "spine2", "chest", "neck", "head", "jaw"]
for _s in "LR":
    ORDER += [f"ear{_s}"] + [f"front{_s}{p}" for p in ("Shoulder", "Upper", "Lower", "Paw", "Toe")] + [f"hind{_s}{p}" for p in ("Upper", "Lower", "Paw", "Toe")]
ORDER += [f"tail{i}" for i in range(TAIL)]
PARENT = [ORDER.index(parent(n)) if parent(n) else -1 for n in ORDER]


def tip(kind, name):
    """Where the bone ends: at the next joint of its chain."""
    if name in ENDS[kind]: return ENDS[kind][name]
    follow = {"hips": "tail0", "spine1": "spine2", "spine2": "chest", "chest": "neck", "neck": "head"}
    if name in follow: return PLACES[kind][follow[name]]
    return PLACES[kind][next(n for n in ORDER if parent(n) == name)]
