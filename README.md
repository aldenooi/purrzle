# Purrzle

A cozy cat logic puzzle for phones: fill the grid with sun and moon cats so every row and column balances. Unlimited levels, 1-3 stars per level based on solve time, and Mystery Boxes bought with stars that hold 50 collectible cat looks in five rarities. The shop shows the real odds of the next box: each rarity's base odds (59/27/10/3/1%) shrink with the share of its looks you already own, and a guarantee drops the rarities it rules out (`PurrzleBoxes.chances`). A new player's first 3 boxes always hold a Legendary (or Mythic) and one more Epic or better; and every 10th box is Epic or better, with a countdown in the shop (`src/boxes.js`). A box never repeats a look you own, and the price rises by 1 star for each level solved (20 to 35). Opening a box climbs a five-gem rarity ladder (Common to Mythic) under the shaking box, then shows the find under a big rarity headline with a gem row and its odds; Epic and up rain confetti, and Legendary and Mythic add coins and a screen thump. On the board, every Legendary and Mythic look has its own effect when a cat is placed: a few painted pieces that pop up over the square, rise and fade within half a second (a jewelled crown for Royal Court, a storm cloud and bolts for Thunderstorm, the eclipse for Eclipse; `FX` and the `fx-*` artwork in `src/game.html`). Each of these looks also has its own placing sound instead of the bubble pop (a fanfare, a coin ka-ching, a cannon boom, clinking glass...; `PLACE_SOUNDS`), shifted to a random note of the same pentatonic scale. Epic looks send out a plain burst. The pieces move only with `transform` and `opacity` and are skipped when the phone asks for reduced motion.

Every 10th level is a challenge: an 8x8 board (4 of each cat per row and column) with fewer clues, a purple 8×8 tag on the map, and double stars (`src/core.js`). It is also where a gift of bonus stars waits on the map (bigger at 50 and 100). A finished row or column gives a golden shimmer, and the phone vibrates on taps, mistakes and wins (Settings > Vibration).

- `src/core.js`: puzzle generator, solver and rule checker (plain JavaScript).
- `src/game.html`: the game screen.
- `src/paint.js`: paints Sunny and Luna for every look except Cozy, which keeps the plain pictures. Each look is a list of color ramps and patterns in `LOOKS`; the painter maps the plush picture's own light and shade through them, so the fur texture stays. It uses the parts maps `src/cat-sun-parts.webp` and `src/cat-moon-parts.webp` (ears, eyes, nose, lines), made by `python3 tools/cat-parts.py`; run that again only if the cat pictures change.
- Each look's board squares are set in `src/game.html` (`--tile-sun`, `--tile-moon`, `--given-sun`, `--given-moon` in its `:root[data-skin="<id>"]` block). `tests/unit/skins.test.js` fails if a cat would blend into its square, or if Sunny and Luna would look too alike.
- `python3 build.py`: builds `index.html` (installable web app) and refreshes `mobile/www`.
- `crazygames/`: build for the CrazyGames game site (their SDK runs the ads). Zip `crazygames/index.html` and upload it at developer.crazygames.com.
- `mobile/`: Capacitor project for the Android and iOS apps. See `mobile/README.md`.

Every push to `main` builds an Android app file (Actions > Android build > tango-android) and publishes the web app to GitHub Pages.

## Tests and measurements

- `npm test`: puzzle generator, solver, saved-game checks, font coverage and skin contrast (Node 22, no install needed).
- `npm run test:e2e`: plays the built `index.html` in Chromium: keyboard and screen reader support, dialogs, damaged saves, offline start and an axe accessibility audit. Needs `npm ci && npx playwright install chromium` once.
- `npm run perf`: load time, cost of a tap, memory and axe issues on an emulated mid-range phone. Pass a folder holding an older `index.html` to compare builds.
- `npm run perf:anim`: how smooth the busy screens run (level-clear dance and results, the shop idle and scrolling, a Mystery Box opening): frames drawn, long frames, and time spent repainting, on the same emulated phone. Pass a folder holding an older `index.html` to compare builds.
- Keep looping animations to `transform`, `opacity` and `filter`, which the phone's graphics chip runs on its own. Animating a background, a custom property or a box shadow repaints the element (and the cats inside it) on every frame. The accessories' SVG animations share one clock: the shop uses still copies, and the clock stops during the level-clear dance (`accessoryClock` in `src/game.html`).
- `src/state.js` checks a save when the game starts, so a damaged save drops only the broken parts.
- The bundled fonts are cut down to the characters the game uses. If you add text with new characters, the tests say so: add them to `src/font-subset.json` and run `python3 tools/subset-fonts.py` (needs `pip install fonttools brotli`).
