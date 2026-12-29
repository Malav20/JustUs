// The places to start from. They are all one world, with roads between them.

export const PLACES = [["circuit", "Circuit"], ["city", "City"], ["coast", "Coast"], ["mountain", "Mountain"]] as const;
export type PlaceId = (typeof PLACES)[number][0];
export const toPlace = (id: unknown): PlaceId => PLACES.find(([known]) => known === id)?.[0] ?? "circuit";
