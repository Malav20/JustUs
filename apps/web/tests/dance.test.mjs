import test from "node:test";
import assert from "node:assert/strict";
import { SONGS, hertz, pitchOf, scoreOf, secondsOf, timeAt, tonesOf } from "../src/game/rules/songs.ts";
import { BOW, DANCE_STEPS, FIGURE, bodyAt, callFor, figuresOf, introOf, isInStep, lengthOf, nextStart, stepAt, withChange } from "../src/game/rules/dancing.ts";
import { DATE_PARTS, dateMark, isWholeDate, wholeDateMark } from "../src/game/rules/date.ts";
import { countHearts, readMarks } from "../src/game/rules/progress.ts";

const barsOf = (text) => text.split("|").map((bar) => bar.trim().split(/\s+/));

test("every bar is full, and tune and chords are equally long", () => {
  for (const song of SONGS) {
    for (const { chords, melody } of song.parts) {
      const [harmony, tune] = [barsOf(chords), barsOf(melody)];
      assert.equal(harmony.length, tune.length, `${song.id}: ${chords}`);
      tune.forEach((bar) => assert.equal(bar.reduce((sum, word, i) => sum + (i % 2 ? Number(word) : 0), 0), song.beats, `${song.id}: ${bar.join(" ")}`));
      harmony.forEach((bar) => assert.equal(song.beats % bar.length, 0));
    }
    const seconds = secondsOf(song);
    assert.ok(seconds >= 45 && seconds <= 60, `${song.id} lasts ${seconds.toFixed(1)} s`);
  }
});

test("the tune fits its chords", () => {
  for (const song of SONGS) {
    const { melody, chords } = scoreOf(song);
    let strong = 0, passing = 0;
    melody.forEach((note, i) => {
      const beat = note.at % song.beats;
      if (beat !== 0 && !(song.beats === 4 && beat === 2)) return;
      strong++;
      const { chord } = chords.find((c) => note.at >= c.at && note.at < c.at + c.long);
      if (tonesOf(chord).tones.includes(note.pitch % 12)) return;
      // Then it has to come and go by a step
      passing++;
      const [before, after] = [melody[i - 1], melody[i + 1]];
      assert.ok(before && after && Math.abs(before.pitch - note.pitch) <= 2 && Math.abs(after.pitch - note.pitch) <= 2, `${song.id}: beat ${note.at} over ${chord}`);
    });
    assert.ok(passing / strong < 0.12, `${song.id}: ${passing} of ${strong}`);
  }
});

test("the tunes can be sung, and end at home", () => {
  const home = { waltz: "G", swing: "F6", slow: "D" };
  for (const song of SONGS) {
    const { melody, second, chords } = scoreOf(song);
    const pitches = melody.map((note) => note.pitch);
    assert.ok(Math.min(...pitches) >= pitchOf("D4") && Math.max(...pitches) <= pitchOf("B5"), song.id);
    let wide = 0;
    for (let i = 1; i < pitches.length; i++) if (Math.abs(pitches[i] - pitches[i - 1]) > 9) wide++;
    assert.ok(wide <= 4, `${song.id}: ${wide} wide leaps`);
    assert.equal(chords.at(-1).chord, home[song.id]);
    assert.equal(melody.at(-1).pitch % 12, tonesOf(home[song.id]).root);
    assert.ok(second.length > 8, "there is a second voice");
    second.forEach((note) => {
      const { chord } = chords.find((c) => note.at >= c.at && note.at < c.at + c.long);
      assert.ok(tonesOf(chord).tones.includes(note.pitch % 12) && note.pitch < melody.find((m) => m.at === note.at).pitch);
    });
  }
  assert.equal(Math.round(hertz(pitchOf("A4"))), 440);
});

test("swinging only moves what is off the beat", () => {
  const [waltz, swing] = SONGS;
  assert.equal(timeAt(waltz, 1.5), 1.5 * (60 / 138));
  assert.equal(timeAt(swing, 3), 3 * (60 / 144));
  assert.ok(Math.abs(timeAt(swing, 0.5) - (2 / 3) * (60 / 144)) < 1e-9);
  for (let b = 0; b < 4; b += 0.125) assert.ok(timeAt(swing, b + 0.125) > timeAt(swing, b));
});

test("steps change on the beat, and a twirl is finished first", () => {
  let changes = [{ from: 0, step: 0 }];
  assert.equal(nextStart(changes, 6.2), 7);
  changes = withChange(changes, { from: 7, step: 1 });
  assert.equal(stepAt(changes, 6.9).now.step, 0);
  assert.equal(stepAt(changes, 7).now.step, 1);
  assert.equal(nextStart(changes, 8.5), 7 + FIGURE);
  changes = withChange(withChange(changes, { from: 11, step: 2 }), { from: 11, step: 3 });
  assert.deepEqual(changes.map((c) => c.step), [0, 1, 3], "the last wish counts");
});

test("nobody jumps from one place to another", () => {
  for (const song of SONGS) {
    const end = lengthOf(song);
    let changes = [{ from: 0, step: 0 }];
    for (const [at, step] of [[9.4, 1], [15.2, 2], [18.3, 3], [21.5, 1], [23, 0], [25.7, 3], [26.1, 1]]) changes = withChange(changes, { from: nextStart(changes, at), step });
    let last = bodyAt(changes, 0, end, 1);
    for (let p = 0.02; p < end - BOW; p += 0.02) {
      const body = bodyAt(changes, p, end, 1);
      for (const key of ["side", "near", "up", "pitch", "roll"]) assert.ok(Math.abs(body[key] - last[key]) < 0.09, `${key} at ${p.toFixed(2)}: ${last[key]} to ${body[key]}`);
      const turned = Math.abs(Math.atan2(Math.sin(body.turn - last.turn), Math.cos(body.turn - last.turn)));
      assert.ok(turned < 0.2, `turn at ${p.toFixed(2)}: ${turned}`);
      last = body;
    }
    assert.ok(bodyAt(changes, end - 0.5, end, 1).isBowing);
  }
});

test("being in step is seen the same on both devices, and the band only calls real steps", () => {
  SONGS.forEach((song, i) => {
    const figures = figuresOf(song);
    assert.ok(figures >= 12 && figures <= 20, `${song.id}: ${figures} figures`);
    const mine = [{ from: 0, step: 0 }], theirs = withChange(mine, { from: introOf(song) + 2 * FIGURE, step: 1 });
    assert.ok(isInStep(mine, theirs, song, 1) && !isInStep(mine, theirs, song, 2));
    assert.equal(isInStep(mine, theirs, song, 2), isInStep(theirs, mine, song, 2));
    const calls = Array.from({ length: figures }, (_, f) => callFor(i, f)).filter((call) => call !== null);
    assert.ok(calls.length >= 4 && calls.every((call) => call > 0 && call < DANCE_STEPS.length));
  });
});

test("a date night takes all three on one day, and counts once", () => {
  const marks = new Set(DATE_PARTS.slice(0, 2).map(({ id }) => dateMark("20270214", id)));
  marks.add(dateMark("20270215", "dance"));
  assert.ok(!isWholeDate("20270214", marks));
  marks.add(dateMark("20270214", "dance")).add(wholeDateMark("20270214"));
  assert.ok(isWholeDate("20270214", marks));
  assert.equal(countHearts(marks), 4 * 5 + 15);
  assert.equal(readMarks([...marks]).size, marks.size);
});
