// Cat looks: every look in the shop has painted cats, Sunny and Luna stay easy to tell apart,
// and the cats stand out from the board tiles they sit on (src/paint.js and the palettes in src/game.html).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const CatPaint = require("../../src/paint.js");

const root = path.join(__dirname, "../..");
const game = fs.readFileSync(path.join(root, "src/game.html"), "utf8");
const ids = [...game.slice(game.indexOf("var SKINS = [")).matchAll(/\{ id: "(\w+)"/g)].map(m => m[1]).filter((id, i, a) => a.indexOf(id) === i);
const looks = ids.filter(id => id !== "cozy");
function vars(block) { const o = {}; for (const m of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) o[m[1]] = m[2].trim(); return o; }
const palette = id => vars((game.match(new RegExp(':root\\[data-skin="' + id + '"\\] \\{([^}]*)\\}')) || [])[1] || "");
const lab = hex => CatPaint.toLab(CatPaint.hex(hex));
const furLab = (ramp) => CatPaint.toLab(CatPaint.at(ramp, .6)); // the main fur color sits near 60% of each ramp
const dE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test("the shop has its looks", () => {
  assert.ok(ids.length >= 20, "found " + ids.length + " looks in SKINS");
  assert.equal(ids[0], "cozy");
});

test("every look but Cozy repaints both cats; Cozy keeps the original pictures", () => {
  assert.equal(CatPaint.LOOKS.cozy, undefined);
  for (const id of looks) {
    const L = CatPaint.LOOKS[id];
    assert.ok(L && L.sun && L.moon, id + " has no painted look in src/paint.js");
    for (const kind of ["sun", "moon"]) assert.ok(Array.isArray(L[kind].fur), id + " " + kind + " has no fur ramp");
  }
  for (const id of Object.keys(CatPaint.LOOKS)) assert.ok(ids.includes(id), id + " is painted but not in the shop");
});

test("every color and pattern in the looks is valid", () => {
  const ramp = (v, where) => {
    assert.ok(Array.isArray(v) && v.length, where + " is not a ramp");
    for (const s of v) { const c = typeof s === "string" ? s : s[1]; assert.match(c, /^#[0-9a-f]{6}$/i, where + ": " + c); }
    assert.equal(CatPaint.lut(v).length, 768, where);
  };
  for (const id of looks) for (const kind of ["sun", "moon"]) {
    const L = CatPaint.LOOKS[id][kind], w = id + " " + kind;
    for (const k of ["fur", "ear", "mark", "iris", "lid", "nose", "line"]) if (L[k]) ramp(L[k], w + " " + k);
    for (const k of ["blush", "rim", "glow"]) if (L[k]) assert.match(L[k][0], /^#[0-9a-f]{6}$/i, w + " " + k);
    for (const p of L.pat || []) {
      assert.ok(CatPaint.PATTERNS.includes(p.t), w + ": unknown pattern " + p.t);
      if (p.r) ramp(p.r, w + " " + p.t);
      for (const r of p.rs || []) ramp(r, w + " " + p.t);
      if (p.mode !== "shade") assert.ok(p.r || p.rs, w + ": a color pattern needs a ramp (" + p.t + ")");
    }
    for (const d of L.dots || []) for (const c of d.c) assert.match(c, /^#[0-9a-f]{6}$/i, w + " dots");
  }
});

test("Sunny and Luna never look alike", () => {
  for (const id of looks) {
    const L = CatPaint.LOOKS[id], d = dE(furLab(L.sun.fur), furLab(L.moon.fur));
    assert.ok(d >= .1, id + ": Sunny and Luna fur are too close (" + d.toFixed(3) + ")");
  }
});

test("the cats stand out from their tiles and the board", () => {
  for (const id of looks) {
    const p = palette(id), surface = lab(p.surface);
    for (const kind of ["sun", "moon"]) {
      const fur = furLab(CatPaint.LOOKS[id][kind].fur);
      for (const t of ["tile", "given"]) assert.ok(p[t + "-" + kind], id + " sets no --" + t + "-" + kind);
      const tile = lab(p["tile-" + kind]), given = lab(p["given-" + kind]), dL = Math.abs(fur[0] - tile[0]), gL = Math.abs(fur[0] - given[0]);
      // Lightness carries most of it; a strong change of hue makes up for a little less.
      assert.ok(dL >= .12 || (dL >= .07 && dE(fur, tile) >= .15), id + " " + kind + " blends into --tile-" + kind + " (dL " + dL.toFixed(3) + ")");
      // Starting cats sit on a stronger tile, which may come a little closer to the cat but never matches it.
      assert.ok(gL >= .07 || dE(fur, given) >= .1, id + " " + kind + " blends into --given-" + kind + " (dL " + gL.toFixed(3) + ")");
      assert.ok(dE(tile, given) >= .03, id + " " + kind + ": starting tiles look the same as the others");
      // A light cat on a dark board (or the other way round) needs its own tile to sit on, not the bare board.
      assert.ok(Math.abs(lab(p["tile-" + kind])[0] - surface[0]) >= .02, id + " " + kind + " tile vanishes into the board");
    }
  }
});

test("the build inlines the painter and the cats' parts maps", () => {
  const build = fs.readFileSync(path.join(root, "build.py"), "utf8");
  assert.ok(build.includes("src/paint.js") && build.includes("-parts.webp"));
  for (const k of ["sun", "moon"]) assert.ok(fs.existsSync(path.join(root, "src/cat-" + k + "-parts.webp")), "src/cat-" + k + "-parts.webp is missing: run tools/cat-parts.py");
  assert.ok(game.includes("/*PAINT*/") && game.includes("/*CAT_SUN_PARTS*/") && game.includes("/*CAT_MOON_PARTS*/"));
  assert.doesNotMatch(fs.readFileSync(path.join(root, "src/paint.js"), "utf8"), /[^\x00-\x7e]/, "keep src/paint.js plain ASCII");
});
