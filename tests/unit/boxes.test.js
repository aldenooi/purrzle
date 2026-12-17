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
  const draw = B.rule(box, found, tiers || ALL).tiers;
  let tot = 0, x, r = draw[draw.length - 1];
  draw.forEach(k => { tot += ODDS[k]; });
  x = random() * tot;
  for (const k of draw) { x -= ODDS[k]; if (x < 0) { r = k; break; } }
  return r;
}

test("every new player finds a Legendary and another Epic or better in their first 3 boxes", () => {
  for (let seed = 1; seed <= 3000; seed++) {
    const random = rng(seed);
    let box = { n: 0, dry: 0 }; const found = [];
    for (let i = 0; i < 3; i++) { const r = open(box, found, random); found.push(r); box = B.after(box, r); }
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

test("after the welcome run, Epic or better comes at least every 10 boxes", () => {
  const found = ["legendary", "epic", "common"];
  assert.deepEqual(B.rule({ n: 11, dry: 8 }, found, ALL).tiers, ALL);
  assert.deepEqual(B.rule({ n: 12, dry: 9 }, found, ALL).tiers, ["mythic", "legendary", "epic"]);
  assert.deepEqual(B.after({ n: 12, dry: 9 }, "epic"), { n: 13, dry: 0 });
  assert.deepEqual(B.after({ n: 12, dry: 3 }, "rare"), { n: 13, dry: 4 });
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
