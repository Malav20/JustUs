// Makes an animal: from photos when those are there, and else drawn by code.

import { Animal, type AnimalLook, type Creature } from "./animal";
import { findCoat } from "./coats";
import { realModel } from "./real/model";
import { RealAnimal } from "./real/real-animal";

export function makeAnimal(look: AnimalLook): Creature {
  const coat = findCoat(look.coat);
  const model = realModel(coat.species, coat.id);
  return model ? new RealAnimal(look, model) : new Animal(look);
}
