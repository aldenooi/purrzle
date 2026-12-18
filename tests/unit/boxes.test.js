// Mystery Box guarantees (src/boxes.js): a Legendary and one more Epic or better in the first 3 boxes,
// then Epic or better at least every 10 boxes.
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../../src/boxes.js");

const ALL = ["mythic", "legendary", "epic", "rare", "common"];
const ODDS = { common: 59, rare: 27, epic: 10, legendary: 3, mythic: 1 };
// Plays boxes the way the game does, with a seeded random so every run is the same.
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
function open(box, found, random, tiers) {
  const rule = B.rule(box, found, tiers || ALL), draw = rule.tiers;
  let tot = 0, x, r = draw[draw.length - 1];
  draw.forEach(k => { tot += ODDS[k]; });
  x = random() * tot;
  for (const k of draw) { x -= ODDS[k]; if (x < 0) { r = k; break; } }
  return { r, why: rule.why };
}

test("every new player finds a Legendary and another Epic or better in their first 3 boxes", () => {
  for (let seed = 1; seed <= 3000; seed++) {
    const random = rng(seed);
    let box = { n: 0, dry: 0 }; const found = [];
    for (let i = 0; i < 3; i++) { const o = open(box, found, random); found.push(o.r); box = B.after(box, o.why); }
    assert.ok(found.some(r => r === "legendary" || r === "mythic"), "seed " + seed + ": " + found);
    assert.ok(found.filter(B.isTop).length >= 2, "seed " + seed + ": " + found);
  }
});

test("the first box is a normal roll, and a lucky early find counts toward the guarantee", () => {
  assert.deepEqual(B.rule({ n: 0, dry: 0 }, [], ALL).tiers, ALL);
  // Two plain finds would leave too few boxes, so the second box is Epic or better.
  assert.deepEqual(B.rule({ n: 1, dry: 1 }, ["common"], ALL).tiers, ["mythic", "legendary", "epic"]);
  // An Epic on the second box: the third must be Legendary or better.
  assert.deepEqual(B.rule({ n: 2, dry: 0 }, ["common", "epic"], ALL).tiers, ["mythic", "legendary"]);
  // A Legendary straight away: one more Epic or better is still owed, by box 3.
  assert.deepEqual(B.rule({ n: 1, dry: 0 }, ["legendary"], ALL).tiers, ALL);
  assert.deepEqual(B.rule({ n: 2, dry: 1 }, ["legendary", "rare"], ALL).tiers, ["mythic", "legendary", "epic"]);
  // Both found early: the third box is a normal roll.
  assert.deepEqual(B.rule({ n: 2, dry: 0 }, ["mythic", "epic"], ALL).tiers, ALL);
});

test("players who already opened boxes get what is left of the welcome run, never a second one", () => {
  // Opened 3 or more: the usual rule only.
  assert.deepEqual(B.welcome({ n: 3, dry: 3 }, ["common", "rare", "common"]), { left: 0, legend: false, top: 0 });
  assert.deepEqual(B.rule({ n: 5, dry: 5 }, ["common", "rare", "common", "rare", "common"], ALL).tiers, ALL);
  // Looks owned from before the box counter existed still count as opened boxes.
  assert.equal(B.welcome({ n: 0, dry: 0 }, ["common", "rare", "epic", "rare"]).left, 0);
  // Opened 2 plain boxes: the last welcome box is the Legendary.
  assert.deepEqual(B.rule({ n: 2, dry: 2 }, ["common", "rare"], ALL).tiers, ["mythic", "legendary"]);
});

test("every 10th box is Epic or better, and the countdown goes down with every box", () => {
  const found = ["legendary", "epic", "common"];
  assert.deepEqual(B.rule({ n: 11, dry: 8 }, found, ALL).tiers, ALL);
  assert.deepEqual(B.rule({ n: 12, dry: 9 }, found, ALL), { tiers: ["mythic", "legendary", "epic"], why: "pity" });
  assert.deepEqual(B.after({ n: 12, dry: 9 }, "pity"), { n: 13, dry: 0 });
  // A lucky Epic along the way doesn't start the countdown over.
  assert.deepEqual(B.after({ n: 12, dry: 3 }, ""), { n: 13, dry: 4 });
  // Played out: whatever is found, the shop's count drops by one per box until the guaranteed box.
  for (let seed = 1; seed <= 200; seed++) {
    const random = rng(seed); let box = { n: 3, dry: 0 }; const f = found.slice(), notes = [];
    for (let i = 0; i < 25; i++) {
      const t = B.note(box, f, ALL); notes.push(/^Next box/.test(t) ? 1 : +t.match(/\d+/)[0]);
      const o = open(box, f, random); f.push(o.r); box = B.after(box, o.why);
    }
    for (let i = 1; i < notes.length; i++) assert.equal(notes[i], notes[i - 1] === 1 ? 10 : notes[i - 1] - 1, "seed " + seed + ": " + notes);
  }
});

test("when only Epic or better is left, the shop says every box is", () => {
  assert.equal(B.note({ n: 30, dry: 4 }, ["legendary", "epic"], ["mythic", "legendary", "epic"]), "Every box from here is Epic or better!");
});

test("a guarantee never asks for a rarity with nothing left to find", () => {
  assert.deepEqual(B.rule({ n: 2, dry: 2 }, ["common", "rare"], ["epic", "rare", "common"]).tiers, ["epic"]);
  assert.deepEqual(B.rule({ n: 2, dry: 2 }, ["common", "rare"], ["rare", "common"]).tiers, ["rare", "common"]);
  assert.deepEqual(B.rule({ n: 20, dry: 9 }, [], ["rare", "common"]).tiers, ["rare", "common"]);
});

test("the shop says what the next boxes promise", () => {
  assert.equal(B.note({ n: 0, dry: 0 }, [], ALL), "Legendary + Epic or better within your next 3 boxes!");
  assert.equal(B.note({ n: 1, dry: 0 }, ["epic"], ALL), "Legendary or better guaranteed within 2 boxes!");
  assert.equal(B.note({ n: 2, dry: 2 }, ["common", "rare"], ALL), "Next box is guaranteed Legendary or better!");
  assert.equal(B.note({ n: 1, dry: 0 }, ["legendary"], ALL), "Epic or better guaranteed within 2 boxes.");
  assert.equal(B.note({ n: 2, dry: 1 }, ["legendary", "rare"], ALL), "Next box is guaranteed Epic or better.");
  assert.equal(B.note({ n: 7, dry: 4 }, ["legendary", "epic", "rare"], ALL), "Epic or better guaranteed within 6 boxes.");
  assert.equal(B.note({ n: 7, dry: 4 }, [], ["rare", "common"]), "No repeats: every box is a new look.");
});

test("the odds shrink with the looks already found, and always add up to 100%", () => {
  const FULL = { common: [7, 7], rare: [7, 7], epic: [8, 8], legendary: [7, 7], mythic: [2, 2] };
  const box = { n: 5, dry: 0 }, found = ["legendary", "epic", "common", "common", "rare"];
  const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  // Nothing collected yet: the base odds.
  const fresh = B.chances(box, found, ALL, ODDS, FULL);
  for (const r of ALL) assert.ok(Math.abs(fresh[r] - ODDS[r]) < 1e-9, r);
  // 5 of 7 Commons found: Commons come up at 2/7 of their rate and the rest share what is freed.
  const pool = Object.assign({}, FULL, { common: [2, 7] });
  const o = B.chances(box, found, ALL, ODDS, pool), tot = 59 * 2 / 7 + 27 + 10 + 3 + 1;
  assert.ok(Math.abs(o.common - 59 * 2 / 7 / tot * 100) < 1e-9);
  assert.ok(Math.abs(o.mythic - 1 / tot * 100) < 1e-9);
  assert.ok(o.rare > ODDS.rare && o.epic > ODDS.epic);
  assert.ok(Math.abs(sum(o) - 100) < 1e-9);
  // A finished rarity is 0%.
  const noCommon = B.chances(box, found, ["mythic", "legendary", "epic", "rare"], ODDS, Object.assign({}, FULL, { common: [0, 7] }));
  assert.equal(noCommon.common, 0); assert.ok(Math.abs(sum(noCommon) - 100) < 1e-9);
  // The 10th box is guaranteed Epic or better, so Common and Rare show 0%.
  const pity = B.chances({ n: 20, dry: 9 }, found, ALL, ODDS, FULL);
  assert.equal(pity.common, 0); assert.equal(pity.rare, 0); assert.ok(Math.abs(sum(pity) - 100) < 1e-9);
});
