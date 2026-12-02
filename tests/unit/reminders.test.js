// Daily reminder messages: which ones are picked, and when they are sent.
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../../src/reminders.js");

const NOW = new Date(2026, 11, 2, 20, 30); // Dec 2, 8:30 PM
const plain = { level: 24, unfinished: null, giftLeft: 7, boxReady: false };

test("a week of reminders, one each morning at 9 starting tomorrow", () => {
  const list = R.plan(plain, NOW);
  assert.equal(list.length, 7);
  list.forEach((m, i) => {
    assert.equal(m.id, i + 1);
    assert.deepEqual([m.at.getFullYear(), m.at.getMonth(), m.at.getDate(), m.at.getHours(), m.at.getMinutes()], [2026, 11, 3 + i, 9, 0]);
  });
  // Opening the game early in the morning still waits until tomorrow.
  assert.equal(R.plan(plain, new Date(2026, 11, 2, 7, 0))[0].at.getDate(), 3);
});

test("with nothing special waiting, the four everyday messages take turns", () => {
  const titles = R.plan(plain, NOW).map(m => m.title);
  assert.equal(new Set(titles.slice(0, 4)).size, 4, "no repeats in the first four days");
  for (let i = 0; i < 3; i++) assert.equal(titles[i + 4], titles[i]);
  for (const m of R.plan(plain, NOW)) assert.doesNotMatch(m.title + m.body, /\{n\}/);
  assert.ok(R.plan(plain, NOW).some(m => /Level 24/.test(m.title + m.body)));
  // A different day starts the turn somewhere else.
  assert.notEqual(R.plan(plain, new Date(2026, 11, 3, 20))[0].title, titles[0]);
});

test("an unfinished level, a close gift and a Mystery Box come first, in that order", () => {
  const list = R.plan({ level: 24, unfinished: { level: 24, half: true }, giftLeft: 2, boxReady: true }, NOW);
  assert.deepEqual(list.slice(0, 3).map(m => m.title), [
    "Your puzzle is right where you left it \u{1f43e}", "A gift is getting close \u{1f381}", "You have enough stars for a Mystery Box ✨"]);
  assert.equal(list[0].body, "Level 24 is half solved. Sunny kept your spot warm.");
  assert.equal(list[1].body, "Just 2 levels until your next gift.");
  assert.equal(list[2].body, "There might be a new cat look inside.");
  assert.equal(list.length, 7);
  assert.equal(new Set(list.map(m => m.title)).size, 7, "each day is different");
});

test("each special message is only sent when it is true", () => {
  const few = R.plan({ level: 3, unfinished: { level: 3, half: false }, giftLeft: 1, boxReady: false }, NOW);
  assert.equal(few[0].body, "You've started Level 3. Sunny kept your spot warm.");
  assert.equal(few[1].body, "Just 1 level until your next gift.");
  assert.ok(!few.some(m => /Mystery Box/.test(m.title)));
  for (const left of [0, 4, 10]) assert.ok(!R.plan(Object.assign({}, plain, { giftLeft: left }), NOW).some(m => /gift/.test(m.title)), "giftLeft " + left);
});

test("no message pressures the player", () => {
  const all = R.plan({ level: 9, unfinished: { level: 9, half: true }, giftLeft: 1, boxReady: true }, NOW).concat(R.plan(plain, NOW));
  for (const m of all) assert.doesNotMatch(m.title + " " + m.body, /\b(streak|lose|lost|last chance|hurry|only today|expires?|miss(ed)?)\b/i);
});
