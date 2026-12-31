// The things that models/world/props.py sculpts and bakes. A street lamp is a post and a lantern, because
// posts are of different heights; a mushroom is a cap and a stem.

export type PropName = "crate" | "barrel" | "bench" | "post" | "lantern" | "cap" | "stem" | "trunk";

/** The colours of caps are kept half as light as they are, because the file has none above 1. */
export const CAP_LIGHT = 2;
