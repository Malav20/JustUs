// Words for quiet moments: things to ask each other by the fire, and what you dream.

import { randomFrom } from "./random.ts";

const ASKED = [
  "What made you smile today?",
  "What did you dream last night?",
  "Which place shall we travel to first?",
  "What is your favourite memory of the two of us?",
  "What was the first thing you noticed about me?",
  "If we had a real boat, what would we call it?",
  "What would our perfect Sunday look like?",
  "Which song makes you think of me?",
  "What is something small that makes a day good for you?",
  "What do you want to learn together?",
  "Which smell takes you straight back to when you were little?",
  "What were you afraid of as a child?",
  "What is the bravest thing you have ever done?",
  "What should we cook together next?",
  "If you could wake up anywhere tomorrow, where would it be?",
  "What do I do that always makes you laugh?",
  "Which three things would you take to a lonely island?",
  "What did you want to be when you were small?",
  "What is the kindest thing somebody has done for you?",
  "When did you last cry from laughing?",
  "What are you proud of this year?",
  "What would you tell yourself from ten years ago?",
  "Which animal would you really be, and why?",
  "What is your favourite word?",
  "What do you miss when we are apart?",
  "What can I do for you this week?",
  "Which film could you watch again and again?",
  "What does home mean to you?",
  "What is the best present you ever got?",
  "What would you do with one extra hour every day?",
  "What is a silly thing that you believe in?",
  "Tell a story in three sentences. The other one makes up the end.",
  "Which day would you like to live once more?",
  "What do you think we will be doing in ten years?",
  "Name a star after somebody. Who is it, and why?",
  "What have you never told anybody? It can be tiny.",
  "What is the most beautiful thing you have seen this month?",
  "If our story were a book, what would be on its cover?",
  "Which food would you eat every day, for ever?",
  "What makes you feel looked after?",
  "What do you like most about yourself?",
  "Close your eyes. What do you hear?",
];

/** Always in the same mixed order, so that both of you see the same one, and none comes twice too soon. */
export const QUESTIONS: string[] = (() => {
  const random = randomFrom(77);
  const pool = [...ASKED];
  return ASKED.map(() => pool.splice(Math.floor(random() * pool.length), 1)[0]);
})();
export const questionAt = (n: number) => QUESTIONS[((Math.floor(n) % QUESTIONS.length) + QUESTIONS.length) % QUESTIONS.length];

/** While you fall asleep. */
export const DRIFTING = ["Eyes closed. The island hums.", "One wave. Two waves. Three…", "Somebody turns down the stars.", "The blanket smells of smoke and salt."];
export const NAPPING = ["Just a little nap…", "The sun warms your back.", "A bee flies by. It lets you sleep."];
/** With somebody next to you. */
export const SNUGGLED = ["You can feel each other breathe.", "Two noses, one blanket.", "It is warmer with two."];

export const DREAMS = [
  "You dream of a boat with room for exactly two.",
  "You dream that the moon came down to ask for a biscuit. You gave it half of yours.",
  "You dream of a house with a lamp in the window. Somebody inside is already putting the kettle on.",
  "You dream that you can fly, and that somebody is holding your paw.",
  "You dream of a long road. It isn't far at all, with two.",
  "You dream of Pip and Bramble. They wave at you from the other side of the fire.",
  "You dream that all the fish are singing. One of them is out of tune, and very happy.",
  "You dream of snow that is warm, and tastes of vanilla.",
  "You dream of a letter. You can't read it, but you know whose it is.",
  "You dream of a tree that grows a new swing every spring.",
  "You dream that you are both very old, and still race each other to the pier.",
  "You dream of a door in the lighthouse. Behind it is the very first day you met.",
  "You dream of a cloud that follows you home, and may stay.",
  "You dream of nothing at all, and it is lovely there.",
];

const SHOWN_MS = 9000;
/** The words on a sleeper's screen. Read from the clock, so both of you dream the same thing. */
export function dreamAt(now: number, sleptFor: number, isNight: boolean, isTogether: boolean): string {
  const turn = Math.floor(now / SHOWN_MS);
  const from = (list: string[]) => list[turn % list.length];
  if (!isNight) return from(NAPPING);
  if (sleptFor < 6) return from(isTogether ? SNUGGLED : DRIFTING);
  // Every second time a dream, and quiet in between
  return turn % 2 ? from(DREAMS) : from(isTogether ? SNUGGLED : DRIFTING);
}
