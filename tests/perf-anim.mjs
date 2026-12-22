// Measures how smooth the busy screens are: the level-clear dance and results page, the shop, and a Mystery Box opening.
//   node tests/perf-anim.mjs            (measures ./index.html)
//   node tests/perf-anim.mjs some/dir   (a folder holding index.html, e.g. an older build)
// The phone is emulated (390x844, touch, CPU slowed 4x). For each scene it records a few seconds and reports
// how much main-thread time went to painting, style and script, how long the GPU process spent rastering,
// and how many frames ran long. Numbers are for comparing builds on the same machine, not absolute phone timings.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { serve } from "./serve.mjs";

const arg = process.argv[2] || ".";
const root = path.resolve(arg.endsWith(".html") ? path.dirname(arg) : arg);
const THROTTLE = +(process.env.THROTTLE || 4), RUNS = +(process.env.RUNS || 3);
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const ALL = [...new Set([...html.matchAll(/\{ id: "([a-z0-9]+)", name: /g)].map(m => m[1]))];

function seed(over) {
  return Object.assign({ best: {}, times: {}, wallet: 40, owned: ["cozy"], skin: "cozy", play: null, daily: {}, noAds: false, wins: 0, music: 0, sound: 0, tutDone: true }, over);
}

const MAIN = { Paint: "paint", PrePaint: "paint", PaintImage: "paint", "Layerize": "layers", UpdateLayer: "layers", CompositeLayers: "layers", UpdateLayerTree: "layers",
  UpdateLayoutTree: "style", Layout: "layout", FunctionCall: "script", EvaluateScript: "script", TimerFire: "script", FireAnimationFrame: "script", EventDispatch: "script",
  "Decode Image": "decode", "Decode LazyPixelRef": "decode", ImageDecodeTask: "decode" };

async function scene(browser, url, save, before, during, ms) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  await ctx.addInitScript(s => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("tango:v2", s); sessionStorage.setItem("seeded", "1"); } }, JSON.stringify(save));
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  const errors = [];
  p.on("pageerror", e => errors.push(String(e)));
  await p.goto(url);
  await p.waitForFunction(() => document.getElementById("splash").hidden, null, { timeout: 20000, polling: 20 });
  await before(p);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
  const events = [];
  cdp.on("Tracing.dataCollected", e => events.push(...e.value));
  const done = new Promise(r => cdp.once("Tracing.tracingComplete", r));
  await cdp.send("Tracing.start", { categories: "devtools.timeline,disabled-by-default-devtools.timeline,cc,gpu,viz", transferMode: "ReportEvents" });
  // Frame intervals as the page sees them.
  await p.evaluate(() => { window.__f = []; let last = performance.now(); (function f(t) { window.__f.push(t - last); last = t; window.__raf = requestAnimationFrame(f); })(last); });
  await during(p);
  await p.waitForTimeout(ms);
  const frames = await p.evaluate(() => { cancelAnimationFrame(window.__raf); return window.__f.slice(1); });
  await cdp.send("Tracing.end"); await done;
  await ctx.close();

  // Renderer main thread: find it by its CrRendererMain name.
  const names = {}; for (const e of events) if (e.ph === "M" && e.name === "thread_name") names[e.pid + ":" + e.tid] = e.args.name;
  const mainKey = Object.keys(names).find(k => names[k] === "CrRendererMain" && events.some(e => e.pid + ":" + e.tid === k && e.name === "Paint"))
    || Object.keys(names).find(k => names[k] === "CrRendererMain");
  const out = { paint: 0, layers: 0, style: 0, layout: 0, script: 0, decode: 0, raster: 0, paints: 0 };
  for (const e of events) {
    if (e.ph !== "X" || !e.dur) continue;
    const k = e.pid + ":" + e.tid;
    if (k === mainKey && MAIN[e.name]) { out[MAIN[e.name]] += e.dur / 1000; if (e.name === "Paint") out.paints++; }
    else if (/^(RasterTask|TileManager::RunRasterTask|GpuRasterization|RasterBufferProvider|RasterSource::PlaybackToCanvas)$/.test(e.name) || (e.name === "RasterTask")) out.raster += e.dur / 1000;
    if (k !== mainKey && MAIN[e.name] === "decode") out.decode += e.dur / 1000;
  }
  for (const key in out) out[key] = Math.round(out[key]);
  out.frames = frames.length;
  out.longFrames = frames.filter(f => f > 50).length;
  out.worstFrameMs = Math.round(Math.max(...frames));
  if (errors.length) out.errors = errors;
  return out;
}

const med = rows => { const o = {}; for (const k of Object.keys(rows[0])) { if (k === "errors") continue; const s = rows.map(r => r[k]).sort((a, b) => a - b); o[k] = s[Math.floor(s.length / 2)]; } return o; };

async function main() {
  const browser = await chromium.launch();
  const { url, close } = await serve(root);
  const res = { build: path.relative(process.cwd(), root) || "." };
  const run = async (name, ...a) => { const rows = []; for (let i = 0; i < RUNS; i++) rows.push(await scene(browser, url, ...a)); res[name] = med(rows); console.error(name, JSON.stringify(res[name])); };

  // 1. Solve a level (every square filled by hints but the last), then the dance and 5s of the results page.
  const solve = async p => {
    await p.click("#h-play"); await p.waitForTimeout(300);
    await p.evaluate(() => { const n = document.querySelectorAll("#board .cell").length; for (let k = 0; k < n; k++) { if (document.querySelectorAll("#board .cell:not(.given)").length && document.querySelector("#board .cell:not(.given):not(.v0):not(.v1)") && document.querySelectorAll("#board .cell:not(.given):not(.v0):not(.v1)").length > 1) document.getElementById("hint").click(); } });
    await p.waitForTimeout(400);
  };
  const lastHint = async p => { await p.evaluate(() => { for (let k = 0; k < 5 && document.getElementById("win").hidden && !document.querySelector(".board.solved"); k++) document.getElementById("hint").click(); }); };
  await run("winCozy", seed({}), solve, lastHint, 7000);
  await run("winSkin", seed({ owned: ALL, skin: "prism", wallet: 0 }), solve, lastHint, 7000);

  // 2. The shop with every look owned (Legendary and Mythic cards shine), opened fresh, then scrolled through.
  const openShop = async p => { await p.click('.tab[data-to="store"]'); };
  await run("shopOpen", seed({ owned: ALL, wallet: 0 }), async () => {}, openShop, 5000);
  await run("shopIdle", seed({ owned: ALL, wallet: 0 }), async p => { await openShop(p); await p.waitForTimeout(6000); }, async () => {}, 4000);
  await run("shopScroll", seed({ owned: ALL, wallet: 0 }), async p => { await openShop(p); await p.waitForTimeout(6000); }, async p => {
    await p.evaluate(() => { let y = 0; const id = setInterval(() => { y += 40; window.scrollTo(0, y); document.querySelectorAll("#store, #store *").forEach(e => { if (e.scrollHeight > e.clientHeight + 50) e.scrollTop = y; }); if (y > 6000) clearInterval(id); }, 16); });
  }, 4000);
  await run("shopNewPlayer", seed({ wallet: 0 }), async () => {}, openShop, 5000);

  // 3. A Mystery Box: drop, tap, the ladder, the reveal and a few seconds on the card.
  await run("box", seed({ owned: ["cozy"], wallet: 999, best: { 1: 3 }, wins: 1 }), async p => { await openShop(p); await p.waitForTimeout(3000); },
    async p => { await p.click("#bc-open"); await p.waitForTimeout(700); await p.click("#bo-box"); }, 6000);

  await close(); await browser.close();
  console.log(JSON.stringify(res, null, 2));
}
main().catch(e => { console.error(e); process.exit(1); });
