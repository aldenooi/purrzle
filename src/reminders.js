// Daily reminder messages. Plain JavaScript, no DOM, so it can be tested on its own.
// `plan` picks a week of morning notifications from what is true about the player's game right now.
// The game calls it whenever it starts, goes to the background or a level is won, so every message
// still holds when it shows. Playing reschedules the week; a week without opening the game uses it up,
// and then nothing more is sent until the next time the game is opened.
var PurrzleReminders = (function () {
  var DAYS = 7, HOUR = 9, FIRST_ID = 1;
  // The everyday messages, one per day in turn. {n} is the next level.
  var ROTATION = [
    { title: "Puzzle break? ☕", body: "One little grid, two sleepy cats. Level {n} is up next." },
    { title: "Luna's curled up by Level {n} 🌙", body: "Come solve it whenever you like." },
    { title: "Sunny found a sunny spot ☀️", body: "A nice moment for a puzzle." },
    { title: "Sunny and Luna say hi 🐱", body: "Level {n} is ready when you are." }
  ];
  function fill(m, n) { return { title: m.title.replace("{n}", n), body: m.body.replace("{n}", n) }; }
  // info: { level: next level to play, unfinished: { level, half } or null, giftLeft: levels to the next gift,
  //         boxReady: enough stars for a Mystery Box with looks still to find }
  // Returns the messages in the order they will be sent, the ones about the player's own game first.
  function messages(info, seed) {
    var out = [], n = info.level, u = info.unfinished;
    if (u) out.push({ title: "Your puzzle is right where you left it 🐾",
      body: (u.half ? "Level " + u.level + " is half solved." : "You've started Level " + u.level + ".") + " Sunny kept your spot warm." });
    if (info.giftLeft >= 1 && info.giftLeft <= 3) out.push({ title: "A gift is getting close 🎁",
      body: "Just " + info.giftLeft + (info.giftLeft === 1 ? " level" : " levels") + " until your next gift." });
    if (info.boxReady) out.push({ title: "You have enough stars for a Mystery Box ✨", body: "There might be a new cat look inside." });
    // The everyday ones start at a different place each day, so the week never reads the same twice.
    var start = ((seed % ROTATION.length) + ROTATION.length) % ROTATION.length;
    for (var i = 0; out.length < DAYS; i++) out.push(fill(ROTATION[(start + i) % ROTATION.length], u ? u.level : n));
    return out;
  }
  // now: a Date. Returns [{ id, title, body, at }]: one a day at 9 AM local time, starting tomorrow.
  function plan(info, now) {
    var seed = Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 864e5);
    return messages(info, seed).map(function (m, i) {
      var at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1 + i, HOUR, 0, 0, 0);
      return { id: FIRST_ID + i, title: m.title, body: m.body, at: at };
    });
  }
  // Every id this version and earlier ones may have scheduled (1 was the old morning one, 2 the old streak one).
  var IDS = [];
  for (var k = 0; k < DAYS; k++) IDS.push(FIRST_ID + k);
  return { plan: plan, messages: messages, ids: IDS, rotation: ROTATION };
})();
if (typeof module !== "undefined") module.exports = PurrzleReminders;
