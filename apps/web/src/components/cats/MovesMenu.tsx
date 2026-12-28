"use client";

import { aboveDock, beside, besidePanel } from "./beside";
import type { PoseName } from "@/game/animal/poses";
import type { Species } from "@/game/animal/skeleton";
import type { Input } from "@/game/input";
import type { PairKind } from "@/game/rules/messages";

type Move = { pose: PoseName | "speak"; key: string; icon: string; cat: string; dog: string };

const MOVES: Move[] = [
  { pose: "sit", key: "1", icon: "🐈", cat: "Sit", dog: "Sit" },
  { pose: "lie", key: "2", icon: "🍞", cat: "Loaf", dog: "Lie down" },
  { pose: "nap", key: "3", icon: "💤", cat: "Nap", dog: "Nap" },
  { pose: "paw", key: "4", icon: "🐾", cat: "Wash", dog: "Give a paw" },
  { pose: "stretch", key: "5", icon: "🙆", cat: "Stretch", dog: "Play bow" },
  { pose: "shake", key: "6", icon: "💦", cat: "Shake", dog: "Shake" },
  { pose: "speak", key: "F", icon: "💬", cat: "Meow", dog: "Bark" },
];

const FOR_TWO: { kind: PairKind; icon: string; name: string }[] = [
  { kind: "nuzzle", icon: "💞", name: "Nuzzle" },
  { kind: "wash", icon: "🛁", name: "Wash each other" },
  { kind: "tails", icon: "➰", name: "Hold tails" },
  { kind: "hide", icon: "🙈", name: "Hide and seek" },
  { kind: "dance", icon: "💃", name: "Dance" },
];

interface MovesProps {
  input: Input;
  species: Species;
  showKeys: boolean;
  /** Whether somebody else is on the island. */
  hasFriend: boolean;
  onAsk: (kind: PairKind) => void;
  onNote: () => void;
  onPhoto: () => void;
  onClose: () => void;
}

const tile = "relative flex min-h-[5.6rem] phone:min-h-[4.1rem] phone:text-xs flex-col items-center justify-center gap-1 rounded-2xl px-1 text-center text-sm font-semibold leading-tight text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300";

export function MovesMenu({ input, species, showKeys, hasFriend, onAsk, onNote, onPhoto, onClose }: MovesProps) {
  // Your own moves leave the menu open: you watch them beside it, and try the next one
  const button = (key: string, icon: string, name: string, shortcut: string | null, use: () => void, tint = "bg-white/10 hover:bg-white/25") => (
    <button key={key} type="button" role="menuitem" onClick={(e) => { e.currentTarget.blur(); use(); }} className={`${tile} ${tint}`}>
      <span aria-hidden="true" className="text-3xl leading-none phone:text-2xl">{icon}</span>
      {name}
      {showKeys && shortcut && <kbd className="absolute right-2 top-1.5 text-xs font-normal text-white/60">{shortcut}</kbd>}
    </button>
  );
  return (
    <div className={`${beside} ${showKeys ? aboveDock : ""}`}>
      <div role="menu" aria-label="Moves" className={`${besidePanel} space-y-3 overflow-y-auto rounded-3xl bg-slate-900/80 p-4 phone:space-y-2 phone:p-3 shadow-2xl backdrop-blur-md`}>
        <div className="flex items-center justify-between text-white">
          <h2 className="text-lg font-bold">Moves</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="-m-1 h-11 w-11 rounded-full text-2xl font-bold hover:bg-white/15">×</button>
        </div>
        <div className="grid grid-cols-4 gap-2.5 phone:gap-2 phone:grid-cols-7">
          {MOVES.map((move) => button(move.pose, move.icon, move[species], move.key, () => (move.pose === "speak" ? input.speak() : input.takeUp(move.pose))))}
        </div>
        <p className="pt-1 text-sm font-semibold text-rose-200">{hasFriend ? "For the two of you" : "For two, when your partner is here"}</p>
        <div className="grid grid-cols-5 gap-2">
          {FOR_TWO.map((move) => button(move.kind, move.icon, move.name, null, () => { onClose(); onAsk(move.kind); }, hasFriend ? "bg-rose-400/30 hover:bg-rose-400/50" : "bg-white/5 opacity-60"))}
        </div>
        <div className="grid grid-cols-2 gap-2.5 pt-1 phone:gap-2 phone:pt-0 phone:[&>button]:min-h-[3rem] phone:[&>button]:flex-row phone:[&>button]:gap-2">
          {button("note", "💌", "Leave a note", "N", onNote)}
          {button("photo", "📸", "Take a photo", "P", () => { onClose(); onPhoto(); })}
        </div>
      </div>
    </div>
  );
}
