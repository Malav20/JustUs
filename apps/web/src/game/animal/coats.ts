// The coats to choose from. A coat also decides whether you are a cat or a dog.

import type { FurStyle } from "./fur";
import type { Build } from "./shape";
import type { Species } from "./skeleton";

export type Pattern = "plain" | "tabby" | "patches" | "lion" | "cheetah" | "golden";
export const PATTERNS: Pattern[] = ["plain", "tabby", "patches", "lion", "cheetah", "golden"];

export interface Coat {
  id: string;
  name: string;
  species: Species;
  build: Build;
  fur: FurStyle;
  pattern: Pattern;
  base: string;
  mark: string;
  light: string;
  /** How much of the light colour there is on face, chest, belly and paws, from 0 to 1. */
  white: number;
  lids: [left: string, right: string];
  nose: string;
  eyes: string;
}

type Choices = "id" | "name" | "pattern" | "base" | "mark" | "light" | "white" | "lids" | "eyes";

const cat = (c: Pick<Coat, Choices> & Partial<Coat>): Coat =>
  ({ species: "cat", build: "cat", fur: "short", nose: "#e58f8c", ...c });

const golden = (c: Pick<Coat, "id" | "name" | "base" | "mark" | "light">): Coat =>
  ({ species: "dog", build: "dog", fur: "golden", pattern: "golden", white: 0.85, lids: [c.base, c.base], nose: "#1d1817", eyes: "#6b3d1c", ...c });

export const COATS: Coat[] = [
  cat({ id: "ginger", name: "Ginger", pattern: "tabby", base: "#e99a4a", mark: "#b85c1c", light: "#fff3e2", white: 0.75, lids: ["#e2924a", "#e2924a"], eyes: "#8fb339" }),
  cat({ id: "calico", name: "Calico", pattern: "patches", base: "#fff6ea", mark: "#e08a3c", light: "#33291f", white: 0, lids: ["#e08a3c", "#3d3027"], eyes: "#d9a92c" }),
  cat({ id: "tuxedo", name: "Tuxedo", pattern: "plain", base: "#2b2a30", mark: "#2b2a30", light: "#fffaf2", white: 1, lids: ["#2b2a30", "#2b2a30"], nose: "#c77b7f", eyes: "#a9c84a" }),
  cat({ id: "tabby", name: "Grey tabby", pattern: "tabby", base: "#a3a19c", mark: "#4b4946", light: "#f3f0ea", white: 0.45, lids: ["#8f8d88", "#8f8d88"], nose: "#c98078", eyes: "#8cbf5a" }),
  cat({ id: "black", name: "Black", pattern: "plain", base: "#2a292f", mark: "#2a292f", light: "#2a292f", white: 0, lids: ["#2a292f", "#2a292f"], nose: "#3a3338", eyes: "#e8b62f" }),
  cat({ id: "white", name: "White", pattern: "plain", base: "#fffaf2", mark: "#fffaf2", light: "#ffffff", white: 0, lids: ["#f6eee2", "#f6eee2"], nose: "#efa3a3", eyes: "#5aa9d6" }),
  cat({ id: "lion", name: "Lion cub", build: "cub", fur: "lion", pattern: "lion", base: "#e2b26a", mark: "#8f4f22", light: "#fdeccb", white: 0.7, lids: ["#d9a75f", "#d9a75f"], nose: "#8c5a4e", eyes: "#c98a26" }),
  cat({ id: "cheetah", name: "Cheetah cub", build: "cub", fur: "cheetah", pattern: "cheetah", base: "#e8b566", mark: "#2e211a", light: "#fff0d4", white: 0.7, lids: ["#e3b36a", "#e3b36a"], nose: "#5a4038", eyes: "#d08a2a" }),
  golden({ id: "golden", name: "Golden retriever", base: "#e8b063", mark: "#c4813a", light: "#fff0cd" }),
  golden({ id: "cream", name: "Cream retriever", base: "#f1d9ae", mark: "#d9b27a", light: "#fff6e2" }),
  golden({ id: "red", name: "Red retriever", base: "#b8672c", mark: "#8a4318", light: "#e2a765" }),
];

export const findCoat = (id: string): Coat => COATS.find((c) => c.id === id) || COATS[0];
