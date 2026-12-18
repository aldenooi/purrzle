// Mystery Box guarantees. Plain JavaScript, no DOM, so it can be tested on its own.
//
// The welcome run: within a player's first 3 boxes they find a Legendary or better, and one more look
// that is Epic or better (so 2 of the first 3 are Epic or better, one of them Legendary or Mythic).
// Each guarantee waits for the last box that can still keep it, so the first box is a normal roll and
// a lucky early find counts. On top of that, every 10th box is guaranteed Epic or better. That countdown
// goes down with every box and only starts over on the guaranteed box itself: a lucky Epic along the way
// doesn't reset it (it used to, which kept the shop's count stuck near 9 or 10 for players who find Epics often).
//
// Boxes opened so far are counted from the looks the player owns as well as the box counter, so a player
// who opened boxes before the counter existed (or before this rule) is not handed a second welcome run.
var PurrzleBoxes = (function () {
  var RULES = { intro: 3, introTop: 2, pity: 10 };
  function isTop(r) { return r === "epic" || r === "legendary" || r === "mythic"; }
  function isLegend(r) { return r === "legendary" || r === "mythic"; }

  // box: { n, dry } from the save. found: the rarity of every look found in boxes so far.
  // Returns the boxes left in the welcome run, whether a Legendary is still owed, and how many Epic-or-better finds are.
  function welcome(box, found) {
    var opened = Math.max(box.n || 0, found.length), left = Math.max(0, RULES.intro - opened);
    if (!left) return { left: 0, legend: false, top: 0 };
    var legend = !found.some(isLegend);
    return { left: left, legend: legend, top: Math.max(legend ? 1 : 0, RULES.introTop - found.filter(isTop).length) };
  }

  // open: rarities that still have looks to find, best first. Returns the rarities the next box draws from
  // (at their usual odds) and which guarantee picked them ("legendary", "welcome", "pity" or "").
  function rule(box, found, open) {
    var w = welcome(box, found), legends = open.filter(isLegend), tops = open.filter(isTop);
    if (w.legend && w.left <= 1 && legends.length) return { tiers: legends, why: "legendary" };
    if (w.top && w.top >= w.left && tops.length) return { tiers: tops, why: "welcome" };
    if ((box.dry || 0) >= RULES.pity - 1 && tops.length) return { tiers: tops, why: "pity" };
    if (!open.some(function (r) { return !isTop(r); })) return { tiers: open, why: "pity" };
    return { tiers: open, why: "" };
  }

  // The line under the shop's Open button.
  function note(box, found, open) {
    var w = welcome(box, found), legends = open.filter(isLegend).length, tops = open.filter(isTop).length;
    if (!tops) return "No repeats: every box is a new look.";
    if (tops === open.length) return "Every box from here is Epic or better!";
    if (w.legend && legends) {
      if (w.left <= 1) return "Next box is guaranteed Legendary or better!";
      return w.top >= 2 ? "Legendary + Epic or better within your next " + w.left + " boxes!" : "Legendary or better guaranteed within " + w.left + " boxes!";
    }
    var toGo = RULES.pity - (box.dry || 0);
    if (w.top) toGo = Math.min(toGo, w.left - w.top + 1);
    return toGo <= 1 ? "Next box is guaranteed Epic or better." : "Epic or better guaranteed within " + toGo + " boxes.";
  }

  // The chance of each rarity in the next box, in percent (they add up to 100).
  // A rarity's base odds shrink with the share of its looks the player has already found: with 2 of 7 Commons
  // left, Commons come up at 2/7 of their usual rate, and the rest of the odds go to the other rarities.
  // A guarantee (rule above) drops the rarities it rules out. odds: base odds per rarity.
  // pool: { rarity: [looks left to find, looks in that rarity] }. open: rarities with looks left, best first.
  function chances(box, found, open, odds, pool) {
    var draw = rule(box, found, open).tiers, w = {}, tot = 0, out = {};
    draw.forEach(function (r) { w[r] = odds[r] * pool[r][0] / pool[r][1]; tot += w[r]; });
    Object.keys(odds).forEach(function (r) { out[r] = w[r] ? w[r] / tot * 100 : 0; });
    return out;
  }

  // What opening a box does to the counters: the countdown starts over only on the guaranteed box.
  function after(box, why) { return { n: (box.n || 0) + 1, dry: why === "pity" ? 0 : (box.dry || 0) + 1 }; }

  return { RULES: RULES, welcome: welcome, rule: rule, note: note, after: after, chances: chances, isTop: isTop };
})();
if (typeof module !== "undefined") module.exports = PurrzleBoxes;
