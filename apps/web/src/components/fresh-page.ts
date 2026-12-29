type GamePage = Window & { __justusGame?: string };

/**
 * Both 3D games change how three.js draws, for the whole page, and each in its own way. So the second
 * one needs a page of its own. The call comes back by itself after that, see call/my-call.ts.
 */
export function needsFreshPage(game: "cats" | "drive"): boolean {
  const page = window as GamePage;
  if (page.__justusGame && page.__justusGame !== game) return true;
  page.__justusGame = game;
  return false;
}
