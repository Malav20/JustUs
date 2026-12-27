// A date night: once the balloon, the stars and a dance have all been on one day, there are
// fireworks, and somebody who has watched you says something kind.

import { dayOf } from "../rules/daily";
import { countDates, isWholeDate, wholeDateMark } from "../rules/date";
import { DATE_OUTFITS, findOutfit, ownedOutfits } from "../rules/outfits";
import { findVillager, type VillagerId } from "../rules/villagers";
import type { Part, Stage } from "./stage";

const CHECK_S = 0.5;

const WORDS: { villager: VillagerId; lines: string[] }[] = [
  { villager: "nana", lines: ["I saw your balloon, dears. And then the lanterns, and the two of you going round and round.", "My Theodore and I had an evening like that once. We talked about it for forty years.", "You'll see. It gets longer every time you tell it."] },
  { villager: "captain", lines: ["Up in the sky, flat on your backs, and then dancing. In one night! I counted.", "I've crossed every sea there is. I never found anything better than somebody to say 'look at that' to.", "Look at that. You have one."] },
  { villager: "professor", lines: ["Forgive me, I took notes. Balloon: two passengers. Stars: several thousand. Dance: one, very long, very close.", "I have studied happiness for years, and I believe I have just seen it. It has eight paws."] },
  { villager: "baker", lines: ["Oh, you two! I burnt a whole tray of buns, I was watching you dance.", "Worth it. A good evening is like good dough. You can't rush it, and it needs a warm place.", "You are each other's warm place, aren't you?"] },
  { villager: "sunny", lines: ["BALLOON! STARS! DANCING! That was the best evening ANYBODY has ever had!", "And I wasn't even in it! I just sat here and wagged the whole time!"] },
];

export class DateNight implements Part {
  private untilCheck = 1;
  private readonly told = new Set<string>();
  private owned: Set<string>;

  constructor(private readonly stage: Stage) {
    const { marks } = stage.quests.read();
    this.owned = ownedOutfits(marks);
    // What was over before you came isn't news
    const today = wholeDateMark(dayOf(new Date()));
    if (marks.has(today)) this.told.add(today);
  }

  update({ dt }: { dt: number }) {
    this.untilCheck -= dt;
    if (this.untilCheck > 0) return;
    this.untilCheck = CHECK_S;
    const { quests, screen, me } = this.stage;
    const { marks, popup, toasts } = quests.read();
    this.tellOutfits(marks, toasts.map(({ text }) => text));
    const day = dayOf(new Date()), mark = wholeDateMark(day);
    if (!isWholeDate(day, marks) || this.told.has(mark)) return;
    // Not in the middle of something: the evening ends when you are both back on your paws
    const { dance, gazing } = screen.read();
    if (dance || gazing || me.seat || popup) return;
    this.told.add(mark);
    quests.add(mark);
    this.celebrate(countDates(quests.read().marks));
  }

  private tellOutfits(marks: ReadonlySet<string>, said: string[]) {
    const owned = ownedOutfits(marks);
    for (const id of DATE_OUTFITS) {
      const text = `New in your wardrobe: ${findOutfit(id)?.name}`;
      // The top hat comes with the ending, and is not given away before
      if (id !== "tophat" && owned.has(id) && !this.owned.has(id) && !said.includes(text)) this.stage.quests.toast(findOutfit(id)!.icon, text);
    }
    this.owned = owned;
  }

  private celebrate(count: number) {
    const { quests, sound, me } = this.stage;
    const { x, y, z } = me.position;
    sound.play("finale");
    quests.sparkles.fireworks(x, y + 24, z - 16, 12);
    const { villager, lines } = WORDS[(count - 1) % WORDS.length];
    quests.open({
      kind: "talk", villager: findVillager(villager), lines,
      onEnd: () => {
        if (count === 1) quests.open({ kind: "reward", outfit: "tophat", title: "Your first date night", text: "Balloon, stars and a dance, all in one day. Dress up for the next one!  +15 ❤" });
        else quests.toast("💞", `Date night number ${count}  +15 ❤`);
      },
    });
  }

  dispose() {}
}
