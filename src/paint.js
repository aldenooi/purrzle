/* Purrzle cat painter.
   Every look repaints Sunny and Luna once, from the two plush cat pictures, and the board then draws that one picture
   per square (cheaper than blending colors live on every square).
   The picture's own light and shade drives the new colors: each part (fur, inner ears, forehead mark, eyes, nose,
   blush, lines) is mapped through the look's color ramp from dark to light, so the soft 3D fur and its texture stay.
   Looks can add painted patterns (stripes, patches, scales, gems, flames, nebulae), sparkles, gloss and a rim light.
   It loads in Node too (no drawing there), so the tests can check every look's colors against its board. */
var CatPaint = (function () {
  var FULL = 360;

  /* ---------- color ---------- */
  function hex(h) {
    h = h.replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  }
  function lin(c) { return c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); }
  function gam(c) { c = c < 0 ? 0 : c > 1 ? 1 : c; return c <= .0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - .055; }
  // OKLab, so ramps blend evenly to the eye.
  function toLab(rgb) {
    var r = lin(rgb[0]), g = lin(rgb[1]), b = lin(rgb[2]);
    var l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b),
      s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
  }
  function fromLab(L) {
    var l = L[0] + .3963377774 * L[1] + .2158037573 * L[2], m = L[0] - .1055613458 * L[1] - .0638541728 * L[2], s = L[0] - .0894841775 * L[1] - 1.291485548 * L[2];
    l = l * l * l; m = m * m * m; s = s * s * s;
    return [gam(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s), gam(-1.2684380046 * l + 2.6097574011 * m - .3413193965 * s), gam(-.0041960863 * l - .7034186147 * m + 1.707614701 * s)];
  }
  // A ramp is a list of colors from dark to light (evenly spaced), or [position, color] pairs. Returns 256 RGB steps.
  var LUTS = {};
  function lut(stops) {
    var key = JSON.stringify(stops);
    if (LUTS[key]) return LUTS[key];
    if (typeof stops === "string") stops = [stops, stops];
    if (stops.length === 1) stops = [stops[0], stops[0]];
    var pts = stops.map(function (s, i) { return typeof s === "string" ? [i / (stops.length - 1), toLab(hex(s))] : [s[0], toLab(hex(s[1]))]; });
    var out = new Uint8Array(768), k = 0;
    for (var i = 0; i < 256; i++) {
      var t = i / 255;
      while (k < pts.length - 2 && t > pts[k + 1][0]) k++;
      var a = pts[k], b = pts[k + 1], f = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0;
      var c = fromLab([a[1][0] + (b[1][0] - a[1][0]) * f, a[1][1] + (b[1][1] - a[1][1]) * f, a[1][2] + (b[1][2] - a[1][2]) * f]);
      out[i * 3] = c[0] * 255 + .5; out[i * 3 + 1] = c[1] * 255 + .5; out[i * 3 + 2] = c[2] * 255 + .5;
    }
    return (LUTS[key] = out);
  }
  // The color a ramp gives at a point (0..1): the tests use it to check contrast.
  function at(stops, t) { var L = lut(stops), i = Math.round(Math.max(0, Math.min(1, t)) * 255) * 3; return [L[i] / 255, L[i + 1] / 255, L[i + 2] / 255]; }

  /* ---------- seeded randomness, so a look is painted the same on every phone ---------- */
  function rng(seed) {
    var a = seed >>> 0;
    return function () { a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  // Smooth value noise (0..1), a few octaves, on a grid of `cells` across the picture.
  function noise(size, cells, octaves, seed) {
    var out = new Float32Array(size * size), amp = 1, tot = 0, rnd = rng(seed);
    for (var o = 0; o < octaves; o++) {
      var n = cells << o, g = new Float32Array((n + 1) * (n + 1));
      for (var i = 0; i < g.length; i++) g[i] = rnd();
      for (var y = 0; y < size; y++) {
        var fy = y / size * n, iy = fy | 0, ty = fy - iy; ty = ty * ty * (3 - 2 * ty);
        for (var x = 0; x < size; x++) {
          var fx = x / size * n, ix = fx | 0, tx = fx - ix; tx = tx * tx * (3 - 2 * tx);
          var p = iy * (n + 1) + ix, a = g[p] + (g[p + 1] - g[p]) * tx, b = g[p + n + 1] + (g[p + n + 2] - g[p + n + 1]) * tx;
          out[y * size + x] += (a + (b - a) * ty) * amp;
        }
      }
      tot += amp; amp *= .5;
    }
    for (var j = 0; j < out.length; j++) out[j] /= tot;
    return out;
  }
  function boxBlur(src, w, r) {
    var tmp = new Float32Array(src.length), out = new Float32Array(src.length), d = 2 * r + 1, x, y, s;
    for (y = 0; y < w; y++) {
      s = 0;
      for (x = -r; x <= r; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))];
      for (x = 0; x < w; x++) { tmp[y * w + x] = s / d; s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)]; }
    }
    for (x = 0; x < w; x++) {
      s = 0;
      for (y = -r; y <= r; y++) s += tmp[Math.min(w - 1, Math.max(0, y)) * w + x];
      for (y = 0; y < w; y++) { out[y * w + x] = s / d; s += tmp[Math.min(w - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; }
    }
    return out;
  }

  /* ---------- where things are on each cat (in the 360px pictures) ---------- */
  var SPOT = {
    sun: { eyeL: [115, 206], eyeR: [246, 206], nose: [181, 239], mouth: [181, 262], mark: [180, 116], earL: [58, 84], earR: [302, 84], top: 58, chin: 346, cheekL: [86, 256], cheekR: [274, 256] },
    moon: { eyeL: [116, 210], eyeR: [245, 210], nose: [182, 233], mouth: [182, 254], mark: [183, 106], earL: [60, 96], earR: [300, 96], top: 64, chin: 338, cheekL: [86, 240], cheekR: [278, 238] }
  };

  // Tiger stripes for the left half [x0, y0, bend x, bend y, x1, y1, width], drawn mirrored on the right.
  var STRIPES = [
    [124, 60, 128, 84, 144, 112, 8], [100, 70, 104, 94, 118, 124, 7.5], [180, 54, 180, 60, 180, 70, 5, 0],
    [-2, 146, 30, 142, 70, 158, 10], [0, 180, 34, 180, 74, 194, 11], [2, 212, 34, 212, 66, 222, 10],
    [8, 248, 30, 248, 54, 256, 8], [22, 286, 40, 284, 62, 292, 7], [70, 326, 84, 312, 104, 306, 6]
  ];

  /* ---------- pictures ---------- */
  var IMG = {}, ready = false, broken = false;
  function canvas(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h || w; return c; }
  function ctx2d(c) { return c.getContext("2d", { willReadFrequently: true }); }
  function init(urls) {
    if (IMG.started || typeof document === "undefined") return;
    IMG.started = true;
    var keys = Object.keys(urls), left = keys.length;
    keys.forEach(function (k) {
      var im = new Image();
      // decode() unpacks the picture off the main thread, so the first paint doesn't have to.
      im.onload = function () {
        function ok() { IMG[k] = im; if (!--left) { ready = true; pump(); } }
        if (im.decode) im.decode().then(ok, ok); else ok();
      };
      im.onerror = function () { broken = true; };
      im.src = urls[k];
    });
  }
  // Per cat and size: the picture and its parts map. Light ranges and fur texture are worked out the first time a look needs them.
  var DATA = {}, PARTS = { ear: [0, 0], mark: [0, 1], ball: [0, 2], iris: [1, 0], nose: [1, 1], blush: [1, 2], line: [2, 0], rim: [2, 1], rimTop: [2, 2] };
  function data(kind, size) {
    var key = kind + size;
    if (DATA[key]) return DATA[key];
    var c = canvas(size), x = ctx2d(c), n = size * size, i, tiles = [];
    x.imageSmoothingQuality = "high";
    x.drawImage(IMG[kind], 0, 0, size, size);
    var px = x.getImageData(0, 0, size, size).data, mid = ((size >> 1) * size + (size >> 1)) * 4;
    // Some privacy settings hand back blank or scrambled pixels: then the game keeps its simple tinted cats.
    if (px[3] > 8 || px[mid + 3] < 247 || px[mid] + px[mid + 1] + px[mid + 2] > 750) throw new Error("pixels unreadable");
    // The parts map: three tiles of three channels (see tools/cat-parts.py). The last tile also holds the outline's light.
    var pc = canvas(size * 3, size), pcx = ctx2d(pc), row = size * 4;
    pcx.imageSmoothingQuality = "high";
    pcx.drawImage(IMG[kind + "Parts"], 0, 0, size * 3, size);
    var all = pcx.getImageData(0, 0, size * 3, size).data;
    for (var t = 0; t < 3; t++) {
      var tile = new Uint8ClampedArray(n * 4);
      for (var r = 0; r < size; r++) tile.set(all.subarray((r * 3 + t) * row, (r * 3 + t + 1) * row), r * row);
      tiles.push(tile);
    }
    var y = new Uint8Array(n), fur = new Uint8Array(n), t0 = tiles[0], t1 = tiles[1], t2 = tiles[2];
    for (i = 0; i < n; i++) {
      var q = i * 4;
      y[i] = .2126 * px[q] + .7152 * px[q + 1] + .0722 * px[q + 2] + .5;
      fur[i] = px[q + 3] ? Math.max(0, 255 - t0[q] - t0[q + 1] - t0[q + 2] - t1[q + 1] - t2[q]) : 0;
    }
    var D = { size: size, px: px, y: y, fur: fur, tiles: tiles, tabs: {} };
    // A part's weight at pixel i.
    D.part = function (name) { var p = PARTS[name]; return { a: tiles[p[0]], o: p[1] }; };
    // Fine fur texture (light minus its blur): roughens pattern edges so they look like fur, not stickers.
    D.fine = function () {
      if (D.hp) return D.hp;
      var yf = new Float32Array(n);
      for (i = 0; i < n; i++) yf[i] = px[i * 4] * .2126 + px[i * 4 + 1] * .7152 + px[i * 4 + 2] * .0722;
      var bl = boxBlur(yf, size, Math.max(1, Math.round(2 * size / FULL))), hp = new Int16Array(n);
      for (i = 0; i < n; i++) hp[i] = Math.round(yf[i] - bl[i]);
      return (D.hp = hp);
    };
    // Smoothed light (alpha-weighted, so the edge doesn't darken): for metal, sauce and other sleek surfaces.
    D.soft = function () {
      if (D.ys) return D.ys;
      var ya = new Float32Array(n), aa = new Float32Array(n), r = Math.max(1, Math.round(3 * size / FULL));
      for (i = 0; i < n; i++) { aa[i] = px[i * 4 + 3] / 255; ya[i] = y[i] * aa[i]; }
      var by = boxBlur(boxBlur(ya, size, r), size, r), ba = boxBlur(boxBlur(aa, size, r), size, r), ys = new Uint8Array(n);
      for (i = 0; i < n; i++) ys[i] = ba[i] > .02 ? Math.min(255, by[i] / ba[i] + .5) : y[i];
      return (D.ys = ys);
    };
    // Each part's own light range, mapped to 0..255 with the middle tone landing near 60%.
    D.tab = function (name) {
      if (D.tabs[name]) return D.tabs[name];
      var hist = new Float64Array(256), tot = 0, m = name === "fur" ? null : D.part(name);
      for (i = 0; i < n; i++) if ((m ? m.a[i * 4 + m.o] : fur[i]) > 128 && px[i * 4 + 3] > 200) { hist[y[i]]++; tot++; }
      var lo = 0, hi = 255, med = 128, acc = 0;
      for (i = 0; i < 256; i++) { acc += hist[i]; if (acc < tot * .02) lo = i; if (acc < tot * .5) med = i; if (acc < tot * .985) hi = i; }
      hi = Math.max(hi, lo + 10);
      var mt = Math.min(.95, Math.max(.05, (med - lo) / (hi - lo))), g = Math.log(.6) / Math.log(mt), tab = new Uint8Array(256);
      for (i = 0; i < 256; i++) tab[i] = Math.round(255 * Math.pow(Math.min(1, Math.max(0, (i - lo) / (hi - lo))), g));
      return (D.tabs[name] = tab);
    };
    return (DATA[key] = D);
  }

  /* ---------- patterns: drawn white on a scratch canvas in the 360px space, read back as weights ---------- */
  // Smooth weight maps (noise) are worked out at a fraction of the size and drawn up with smoothing.
  function pixels(x, size, f, make) {
    var w = Math.max(24, Math.round(size / f)), c = canvas(w), cx = c.getContext("2d"), img = cx.createImageData(w, w), d = img.data, v = make(w);
    for (var i = 0; i < v.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = v[i]; }
    cx.putImageData(img, 0, 0);
    x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
    x.drawImage(c, 0, 0, size, size); x.restore();
    return true;
  }
  var PAT = {
    // Soft light muzzle and chin.
    muzzle: function (x, k, o) {
      var s = SPOT[k], sc = o.size || 1;
      x.beginPath();
      x.ellipse(s.mouth[0] - 34 * sc, s.mouth[1] - 4, 52 * sc, 40 * sc, -.25, 0, 7);
      x.ellipse(s.mouth[0] + 34 * sc, s.mouth[1] - 4, 52 * sc, 40 * sc, .25, 0, 7);
      x.ellipse(s.mouth[0], s.mouth[1] + 40 * sc, 74 * sc, 52 * sc, 0, 0, 7);
      x.fill();
    },
    // Tuxedo: white muzzle, chin and chest, and a thin blaze up between the eyes.
    tux: function (x, k, o) {
      var s = SPOT[k];
      x.beginPath();
      x.moveTo(s.nose[0] - 16, s.nose[1] - 12);
      x.bezierCurveTo(s.nose[0] - 60, s.nose[1] - 10, s.nose[0] - 112, s.nose[1] + 30, s.nose[0] - 100, 400);
      x.lineTo(s.nose[0] + 100, 400);
      x.bezierCurveTo(s.nose[0] + 112, s.nose[1] + 30, s.nose[0] + 60, s.nose[1] - 10, s.nose[0] + 16, s.nose[1] - 12);
      if (o.blaze) { x.lineTo(s.nose[0] + 9, s.mark[1] + 30); x.quadraticCurveTo(s.nose[0], s.mark[1] + 14, s.nose[0] - 9, s.mark[1] + 30); }
      x.closePath(); x.fill();
    },
    // Darker ears and face, like a Siamese.
    points: function (x, k, o) {
      var s = SPOT[k];
      [s.earL, s.earR].forEach(function (e, i) {
        var g = x.createRadialGradient(e[0] + (i ? 18 : -18), e[1] - 40, 4, e[0], e[1], 90);
        g.addColorStop(0, "#fff"); g.addColorStop(.55, "rgba(255,255,255,.8)"); g.addColorStop(1, "rgba(255,255,255,0)");
        x.fillStyle = g; x.fillRect(0, 0, FULL, FULL);
      });
      if (o.face !== false) {
        var g2 = x.createRadialGradient(s.nose[0], s.nose[1] + 6, 6, s.nose[0], s.nose[1] + 6, o.face || 70);
        g2.addColorStop(0, "rgba(255,255,255,.95)"); g2.addColorStop(1, "rgba(255,255,255,0)");
        x.fillStyle = g2; x.fillRect(0, 0, FULL, FULL);
      }
    },
    // Ear tips (frosted or dipped).
    tips: function (x, k, o) {
      var g = x.createLinearGradient(0, 0, 0, o.to || 110);
      g.addColorStop(0, "#fff"); g.addColorStop(.6, "rgba(255,255,255,.85)"); g.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = g; x.fillRect(0, 0, FULL, o.to || 110);
    },
    // A linear gradient across the cat: [x0, y0, x1, y1] and stops [[pos, alpha]...].
    // With `ramp`, the gray value runs from 0 to 255 along the line instead (to pick between several color ramps).
    grad: function (x, k, o) {
      var g = x.createLinearGradient(o.at[0], o.at[1], o.at[2], o.at[3]);
      if (o.ramp) { g.addColorStop(0, "#000"); g.addColorStop(1, "#fff"); }
      else o.stops.forEach(function (s) { g.addColorStop(s[0], "rgba(255,255,255," + s[1] + ")"); });
      x.fillStyle = g; x.fillRect(0, 0, FULL, FULL);
    },
    // A radial glow: [cx, cy, r] and stops.
    glow: function (x, k, o) {
      var a = typeof o.at === "string" ? SPOT[k][o.at] : o.at, g = x.createRadialGradient(a[0], a[1], 0, a[0], a[1], a[2] || o.rad || 180);
      (o.stops || [[0, 1], [1, 0]]).forEach(function (s) { g.addColorStop(s[0], "rgba(255,255,255," + s[1] + ")"); });
      x.fillStyle = g; x.fillRect(0, 0, FULL, FULL);
    },
    // Tiger stripes: tapered brush strokes on top of the head, down the sides and on the cheeks, mirrored.
    stripes: function (x, k, o) {
      var dy = k === "sun" ? 0 : -6, w = o.w || 1;
      function stroke(x0, y0, cx, cy, x1, y1, w0) {
        var dx = x1 - x0, dyy = y1 - y0, L = Math.sqrt(dx * dx + dyy * dyy), nx = -dyy / L * w0 * w, ny = dx / L * w0 * w;
        x.beginPath(); x.moveTo(x0 + nx, y0 + ny);
        x.quadraticCurveTo(cx + nx * .7, cy + ny * .7, x1, y1);
        x.quadraticCurveTo(cx - nx * .7, cy - ny * .7, x0 - nx, y0 - ny);
        x.closePath(); x.fill();
      }
      (o.at || STRIPES).forEach(function (a) {
        stroke(a[0], a[1] + dy, a[2], a[3] + dy, a[4], a[5] + dy, a[6]);
        if (a[7] !== 0) stroke(FULL - a[0], a[1] + dy, FULL - a[2], a[3] + dy, FULL - a[4], a[5] + dy, a[6]);
      });
    },
    // Pool light: the bright seams of a wobbly cell pattern (Worley F2 - F1), like sun through rippling water.
    caustics: function (x, k, o, size) {
      return pixels(x, size, 2, function (w) {
        var cells = o.cells || 6, cw = w / cells, rnd = rng(o.seed || 4), pts = [], i, j, out = new Uint8ClampedArray(w * w);
        for (j = -1; j <= cells; j++) for (i = -1; i <= cells; i++) pts.push([(i + .15 + rnd() * .7) * cw, (j + .15 + rnd() * .7) * cw]);
        var nx = noise(w, 3, 2, (o.seed || 4) + 1), ny = noise(w, 3, 2, (o.seed || 4) + 2), fade = noise(w, 2, 2, (o.seed || 4) + 3);
        var lw = (o.lw || .2) * cw, warp = (o.warp || .7) * cw, n2 = cells + 2;
        for (var py = 0; py < w; py++) for (var px = 0; px < w; px++) {
          var q = py * w + px, X = px + (nx[q] - .5) * 2 * warp, Y = py + (ny[q] - .5) * 2 * warp;
          var ci = Math.floor(X / cw) + 1, cj = Math.floor(Y / cw) + 1, d1 = 1e9, d2 = 1e9;
          for (var b = -1; b <= 1; b++) for (var a = -1; a <= 1; a++) {
            var ii = ci + a, jj = cj + b;
            if (ii < 0 || jj < 0 || ii >= n2 || jj >= n2) continue;
            var pp = pts[jj * n2 + ii], dx = X - pp[0], dy = Y - pp[1], d = dx * dx + dy * dy;
            if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
          }
          var e = 1 - (Math.sqrt(d2) - Math.sqrt(d1)) / lw;
          if (e <= 0) continue;
          e = e * e * e;
          // Brighter toward the top, where the light comes from, and in patches.
          var top = o.fall ? Math.max(.25, Math.min(1, 1 - (py / w - o.fall[0]) / (o.fall[1] - o.fall[0]) * .75)) : 1;
          out[q] = e * top * (.35 + .65 * fade[q]) * 255;
        }
        return out;
      });
    },
    // Bee bands: bold stripes round the crown and the sides of the head; the face stays clear.
    bands: function (x, k, o) {
      var s = SPOT[k], dy = k === "sun" ? 0 : -4;
      (o.at || [[88, 30], [164, 26], [240, 24], [312, 22]]).forEach(function (b) {
        var y = b[0] + dy, h = b[1];
        x.beginPath();
        x.moveTo(-10, y + 26); x.quadraticCurveTo(180, y - 34, 370, y + 26);
        x.lineTo(370, y + 26 + h); x.quadraticCurveTo(180, y - 34 + h * 1.1, -10, y + 26 + h);
        x.closePath(); x.fill();
      });
      // Clear the face: eyes, nose and muzzle stay plain fur.
      x.globalCompositeOperation = "destination-out";
      var g = x.createRadialGradient(s.nose[0], s.nose[1] - 18, 10, s.nose[0], s.nose[1] - 18, o.face || 118);
      g.addColorStop(0, "#fff"); g.addColorStop(.62, "#fff"); g.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = g; x.save(); x.translate(s.nose[0], s.nose[1] - 18); x.scale(1.12, .9); x.translate(-s.nose[0], -(s.nose[1] - 18));
      x.fillRect(-50, -50, 460, 460); x.restore();
      x.globalCompositeOperation = "source-over";
    },
    // Nebula clouds: noise, banded into soft clouds (read back as weights).
    clouds: function (x, k, o, size) {
      var lo = o.lo || .45, hi = o.hi || .7;
      return pixels(x, size, 4, function (w) {
        var n = noise(w, o.cells || 3, 4, o.seed || 1), out = new Uint8ClampedArray(n.length);
        for (var i = 0; i < n.length; i++) { var v = Math.max(0, Math.min(1, (n[i] - lo) / (hi - lo))); out[i] = v * v * (3 - 2 * v) * 255; }
        return out;
      });
    },
    // Rows of overlapping scales (as light and shade), round the crown and sides and fading out toward the face.
    scales: function (x, k, o) {
      function shield(cx, cy, r, h) {
        x.beginPath(); x.moveTo(cx - r, cy - h * .8); x.lineTo(cx - r, cy); x.bezierCurveTo(cx - r, cy + h * .45, cx - r * .45, cy + h * .62, cx, cy + h * .62);
        x.bezierCurveTo(cx + r * .45, cy + h * .62, cx + r, cy + h * .45, cx + r, cy); x.lineTo(cx + r, cy - h * .8); x.closePath(); x.fill();
      }
      var r = o.rad || 16, s = SPOT[k], h = r * 1.2, rows = Math.ceil(((o.to || 390) - (o.from || 20)) / (h * .72));
      // Bottom row first, so each row overlaps the one below like roof tiles and every scale shows its rounded edge.
      for (var row = rows; row >= 0; row--) {
        var yy = (o.from || 20) + row * h * .72;
        for (var xx = (row % 2 ? r : 0) - r; xx < FULL + r; xx += r * 2) {
          // Each scale: a rounded shield with a crisp dark rim along its lower edge, lit toward the top.
          x.fillStyle = "rgb(58,58,58)"; shield(xx, yy, r, h);
          var g = x.createLinearGradient(0, yy - h * .6, 0, yy + h * .5);
          g.addColorStop(0, "rgb(196,196,196)"); g.addColorStop(.7, "rgb(150,150,150)"); g.addColorStop(1, "rgb(118,118,118)");
          x.fillStyle = g; shield(xx, yy - h * .1, r * .86, h * .9);
          x.fillStyle = "rgba(232,232,232,.85)"; x.beginPath(); x.ellipse(xx - r * .22, yy - h * .02, r * .28, h * .11, -.35, 0, 7); x.fill();
        }
      }
      if (o.face === false) return;
      x.globalCompositeOperation = "destination-out";
      var cx = s.nose[0], cy = s.nose[1] + (o.dy || 0), g2 = x.createRadialGradient(cx, cy, 10, cx, cy, o.face || 140);
      g2.addColorStop(0, "#fff"); g2.addColorStop(.55, "#fff"); g2.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = g2; x.fillRect(-50, -50, 460, 460);
      x.globalCompositeOperation = "source-over";
    },
    // Moon craters (as light and shade): a dark floor, a shadowed upper wall and a lit rim, light from the top left.
    craters: function (x, k, o) {
      (o.at[k] || o.at).forEach(function (c) {
        var cx = c[0], cy = c[1], r = c[2], g;
        // the raised rim, lit on its upper left
        g = x.createRadialGradient(cx - r * .25, cy - r * .25, r * .9, cx, cy, r * 1.45);
        g.addColorStop(0, "rgb(200,200,200)"); g.addColorStop(1, "rgba(200,200,200,0)");
        x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r * 1.45, 0, 7); x.fill();
        x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
        x.fillStyle = "rgb(62,62,62)"; x.fillRect(cx - r, cy - r, r * 2, r * 2);
        g = x.createRadialGradient(cx + r * .3, cy + r * .3, r * .1, cx + r * .22, cy + r * .22, r * .95);
        g.addColorStop(0, "rgb(120,120,120)"); g.addColorStop(.75, "rgb(112,112,112)"); g.addColorStop(1, "rgb(170,170,170)");
        x.fillStyle = g; x.beginPath(); x.arc(cx + r * .22, cy + r * .22, r * .95, 0, 7); x.fill();
        x.restore();
      });
    },
    // Cut-gem facets: a jittered triangle mesh, each facet flat and lit a little differently.
    facets: function (x, k, o) {
      var rnd = rng(o.seed || 7), step = o.step || 46, pts = [], cols = Math.ceil(FULL / step) + 2, rows = cols, i, j;
      for (j = 0; j < rows; j++) { pts.push([]); for (i = 0; i < cols; i++) pts[j].push([(i - .5 + (j % 2) * .5) * step + (rnd() - .5) * step * .5, (j - .5) * step * .86 + (rnd() - .5) * step * .4]); }
      for (j = 0; j < rows - 1; j++) for (i = 0; i < cols - 1; i++) {
        var a = pts[j][i], b = pts[j][i + 1], c = pts[j + 1][i], d = pts[j + 1][i + 1];
        [[a, b, j % 2 ? d : c], j % 2 ? [a, d, c] : [b, d, c]].forEach(function (t) {
          var cx = (t[0][0] + t[1][0] + t[2][0]) / 3, cy = (t[0][1] + t[1][1] + t[2][1]) / 3;
          // Facets facing up and left catch more light.
          var v = .55 + .3 * (1 - (cx + cy) / (2 * FULL)) + (rnd() - .5) * .5, g = Math.max(0, Math.min(255, v * 255)) | 0;
          x.fillStyle = "rgb(" + g + "," + g + "," + g + ")";
          x.strokeStyle = x.fillStyle; x.lineWidth = 1;
          x.beginPath(); x.moveTo(t[0][0], t[0][1]); x.lineTo(t[1][0], t[1][1]); x.lineTo(t[2][0], t[2][1]); x.closePath(); x.fill(); x.stroke();
        });
      }
    },
    // Facet edges, as thin bright lines (same mesh as `facets` with the same seed).
    facetEdges: function (x, k, o) {
      var rnd = rng(o.seed || 7), step = o.step || 46, pts = [], cols = Math.ceil(FULL / step) + 2, rows = cols, i, j;
      for (j = 0; j < rows; j++) { pts.push([]); for (i = 0; i < cols; i++) pts[j].push([(i - .5 + (j % 2) * .5) * step + (rnd() - .5) * step * .5, (j - .5) * step * .86 + (rnd() - .5) * step * .4]); }
      x.strokeStyle = "#fff"; x.lineWidth = o.lw || 1.6; x.lineJoin = "round";
      for (j = 0; j < rows - 1; j++) for (i = 0; i < cols - 1; i++) {
        var a = pts[j][i], b = pts[j][i + 1], c = pts[j + 1][i], d = pts[j + 1][i + 1];
        x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.moveTo(a[0], a[1]); x.lineTo(c[0], c[1]);
        if (j % 2) { x.moveTo(a[0], a[1]); x.lineTo(d[0], d[1]); } else { x.moveTo(b[0], b[1]); x.lineTo(c[0], c[1]); }
        x.stroke();
      }
    },
    // Flames licking up from the chin and cheeks.
    flames: function (x, k, o) {
      var rnd = rng(o.seed || 3), n = o.n || 9;
      for (var i = 0; i < n; i++) {
        var cx = 10 + (FULL - 20) * (i + .5) / n + (rnd() - .5) * 20, h = (o.h || 150) * (.6 + rnd() * .6), w = 26 + rnd() * 22, base = FULL + 10;
        var g = x.createLinearGradient(0, base, 0, base - h);
        g.addColorStop(0, "#fff"); g.addColorStop(.7, "rgba(255,255,255,.75)"); g.addColorStop(1, "rgba(255,255,255,0)");
        x.fillStyle = g;
        var lean = (rnd() - .5) * 30;
        x.beginPath(); x.moveTo(cx - w, base);
        x.bezierCurveTo(cx - w * 1.1, base - h * .45, cx + lean - w * .2, base - h * .7, cx + lean, base - h);
        x.bezierCurveTo(cx + lean + w * .3, base - h * .65, cx + w * 1.1, base - h * .4, cx + w, base);
        x.closePath(); x.fill();
      }
    },
    // Sauce poured over the crown (between the ears), dripping down in runs of different lengths.
    drip: function (x, k, o) {
      var s = SPOT[k], yb = s.top + (o.y || 52), L = o.left || 72, R = o.right || 288;
      x.beginPath(); x.moveTo(L, yb + 18);
      x.bezierCurveTo(L + 6, s.top - 30, R - 6, s.top - 30, R, yb + 18);
      var drips = o.drips || [[262, 26], [226, 50], [192, 14], [150, 40], [112, 22]];
      var last = R;
      drips.forEach(function (d) {
        x.quadraticCurveTo((last + d[0]) / 2 + 6, yb + 4, d[0] + 11, yb + d[1] * .5);
        x.quadraticCurveTo(d[0] + 11, yb + d[1] + 11, d[0], yb + d[1] + 11);
        x.quadraticCurveTo(d[0] - 11, yb + d[1] + 11, d[0] - 11, yb + d[1] * .5);
        last = d[0];
      });
      x.quadraticCurveTo((last + L) / 2, yb + 2, L, yb + 18); x.closePath(); x.fill();
    },
    // War paint (kumadori): tapered swooshes from the outer eye corners over the cheeks, mirrored.
    paint: function (x, k, o) {
      var s = SPOT[k], dy = s.eyeL[1] - 206;
      function swoosh(x0, y0, cx, cy, x1, y1, w) {
        x.beginPath(); x.moveTo(x0, y0 - w); x.quadraticCurveTo(cx, cy - w * .8, x1, y1);
        x.quadraticCurveTo(cx, cy + w * .8, x0, y0 + w); x.closePath(); x.fill();
      }
      (o.at || [[72, 226, 40, 214, 12, 196, 7], [74, 246, 44, 240, 16, 234, 6], [92, 166, 72, 150, 58, 134, 4]]).forEach(function (a) {
        swoosh(a[0], a[1] + dy, a[2], a[3] + dy, a[4], a[5] + dy, a[6]);
        swoosh(FULL - a[0], a[1] + dy, FULL - a[2], a[3] + dy, FULL - a[4], a[5] + dy, a[6]);
      });
    },
    // Ellipses: [[cx, cy, rx, ry, angle], ...].
    blobs: function (x, k, o) {
      (o.at[k] || o.at).forEach(function (b) { x.beginPath(); x.ellipse(b[0], b[1], b[2], b[3], b[4] || 0, 0, 7); x.fill(); });
    },
    // Lightning bolts: [[x, y, size, angle], ...], each mirrored on the other side of the face.
    bolts: function (x, k, o) {
      var B = [[0, -1], [.42, -.1], [.12, -.02], [.5, 1], [-.12, .08], [.16, 0], [-.3, -1]];
      (o.at[k] || o.at).forEach(function (b) {
        [1, -1].forEach(function (m) {
          x.save(); x.translate(m > 0 ? b[0] : FULL - b[0], b[1]); x.scale(m, 1); x.rotate(b[3] || 0);
          x.beginPath(); B.forEach(function (p, i) { x[i ? "lineTo" : "moveTo"](p[0] * b[2], p[1] * b[2]); }); x.closePath(); x.fill();
          x.restore();
        });
      });
    },
    // Leopard rosettes: broken rings of 3 to 5 thick arcs, scattered (seeded) over the head and kept off the face.
    // With `fill`, the same rosettes' centers instead (a second layer with the same seed tints the inside warmer).
    rosettes: function (x, k, o) {
      var rnd = rng(o.seed || 5), n = o.n || 24, got = [], lo = o.min || 10, hi = o.max || 16;
      x.lineCap = "round";
      for (var t = 0; got.length < n && t < n * 120; t++) {
        var px = 6 + rnd() * 348, py = 24 + rnd() * 330, r = lo + rnd() * (hi - lo), ang = rnd() * Math.PI, segs = 3 + (rnd() * 3 | 0), a0 = rnd() * 6.3;
        if (!clearOfFace(k, px, py, r * .6)) continue;
        if (got.some(function (g) { var dx = g[0] - px, dy = g[1] - py; return dx * dx + dy * dy < (g[2] + r + 5) * (g[2] + r + 5); })) continue;
        got.push([px, py, r]);
        if (o.fill) { x.beginPath(); x.ellipse(px, py, r * .72, r * .58, ang, 0, 7); x.fill(); continue; }
        // Each ring is a few soft, uneven blotches (not a drawn outline), so it reads as fur that grew dark.
        for (var j = 0; j < segs; j++) {
          var a = a0 + (j + .5) * 6.2832 / segs, ca = Math.cos(a), sa = Math.sin(a), ex = px + r * (ca * Math.cos(ang) - .8 * sa * Math.sin(ang)),
            ey = py + r * (ca * Math.sin(ang) + .8 * sa * Math.cos(ang)), len = r * (2.6 / segs + rnd() * .5), wid = r * (.26 + rnd() * .14);
          x.beginPath(); x.ellipse(ex, ey, len, wid, a + Math.PI / 2 + ang, 0, 7); x.fill();
        }
      }
      // A few small solid spots between them, as on a real coat.
      for (var m = 0; !o.fill && m < (o.spots || 0) * 40 && got.length < n + (o.spots || 0); m++) {
        var sx = 6 + rnd() * 348, sy = 24 + rnd() * 330, sr = 3 + rnd() * 3.5;
        if (!clearOfFace(k, sx, sy, 4) || got.some(function (g) { var dx = g[0] - sx, dy = g[1] - sy; return dx * dx + dy * dy < (g[2] + sr + 6) * (g[2] + sr + 6); })) continue;
        got.push([sx, sy, sr]); x.beginPath(); x.arc(sx, sy, sr, 0, 7); x.fill();
      }
    }
  };

  /* ---------- painting ---------- */
  var scratch = null;
  function patternMask(kind, size, layer) {
    var c = scratch || (scratch = canvas(size)), x;
    if (c.width !== size) { c.width = size; c.height = size; }
    x = ctx2d(c);
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, size, size);
    x.globalAlpha = 1; x.globalCompositeOperation = "source-over";
    x.fillStyle = "#fff"; x.strokeStyle = "#fff";
    var soft = layer.soft ? layer.soft * size / FULL : 0;
    if (soft) { x.shadowColor = "#fff"; x.shadowBlur = soft; x.shadowOffsetX = size * 4; x.translate(-size * 4, 0); }
    x.scale(size / FULL, size / FULL);
    var pixels = PAT[layer.t](x, kind, layer, size);
    if (pixels && soft) { /* drawn in pixels already */ }
    x.setTransform(1, 0, 0, 1, 0, 0); x.shadowColor = "transparent"; x.shadowBlur = 0; x.shadowOffsetX = 0;
    var d = x.getImageData(0, 0, size, size).data, n = size * size, w = new Uint8Array(n), v = new Uint8Array(n);
    for (var i = 0; i < n; i++) { w[i] = d[i * 4 + 3]; v[i] = d[i * 4]; }
    return { w: w, v: v };
  }

  function paint(kind, look, size) {
    var cfg = LOOKS[look] && LOOKS[look][kind];
    var D = data(kind, size), n = size * size, px = D.px;
    var out = canvas(size), x = ctx2d(out), img = x.createImageData(size, size), o = img.data, i;
    if (!cfg) { o.set(px); x.putImageData(img, 0, 0); return out; }
    var furL = cfg.fur ? lut(cfg.fur) : null;
    // Patterns: `color` layers repaint the fur with their own ramp; `shade` layers move the light (scales, facets, flames).
    var layers = (cfg.pat || []).map(function (L) {
      var m = patternMask(kind, size, L);
      return { m: m, L: L, lut: L.r ? lut(L.r) : L.rs ? lut(L.rs[0]) : null, luts: L.rs ? L.rs.map(lut) : null, op: L.op == null ? 1 : L.op, k: (L.fuzz == null ? 3 : L.fuzz), shift: Math.round((L.shift || 0) * 255) };
    });
    var parts = [["ear", cfg.ear], ["mark", cfg.mark], [kind === "sun" ? "iris" : "ball", kind === "sun" ? cfg.iris : cfg.lid], ["nose", cfg.nose], ["line", cfg.line]]
      .filter(function (p) { return p[1]; }).map(function (p) { var m = D.part(p[0]); return { a: m.a, o: m.o, t: D.tab(p[0]), lut: lut(p[1]) }; });
    var fine = layers.some(function (L) { return L.lut && L.k; }) ? D.fine() : null, BL = D.part("blush"), RIM = D.part(cfg.rim && cfg.rim[2] === "top" ? "rimTop" : "rim");
    var blush = cfg.blush === undefined ? ["#ff7f97", .45] : cfg.blush, bc = blush ? hex(blush[0]) : null, bs = blush ? blush[1] : 0;
    var rim = cfg.rim, rc = rim ? hex(rim[0]) : null, rs = rim ? rim[1] : 0;
    var ft = D.tab("fur"), FUR = D.fur, Y = D.y, sm = cfg.smooth || 0;
    var YS = sm || layers.some(function (L) { return L.L.smooth; }) ? D.soft() : null;
    for (i = 0; i < n; i++) {
      var p4 = i * 4, a = px[p4 + 3];
      o[p4 + 3] = a;
      var r = px[p4], g = px[p4 + 1], b = px[p4 + 2];
      if (!a) { o[p4] = r; o[p4 + 1] = g; o[p4 + 2] = b; continue; }
      var f = FUR[i];
      if (f && furL) {
        var tr = ft[Y[i]], ts = YS ? ft[YS[i]] : tr, t = sm ? tr + (ts - tr) * sm : tr, j, L;
        for (j = 0; j < layers.length; j++) {
          L = layers[j];
          if (L.L.mode !== "shade") continue;
          var sw = L.m.w[i];
          if (sw) t = t + ((L.m.v[i] - 128) * (L.L.amt || .8) + (L.L.lift || 0) * 255) * sw / 255;
        }
        t = t < 0 ? 0 : t > 255 ? 255 : t | 0;
        var cr = furL[t * 3], cg = furL[t * 3 + 1], cb = furL[t * 3 + 2];
        for (j = 0; j < layers.length; j++) {
          L = layers[j];
          if (!L.lut) continue;
          var w = L.m.w[i];
          if (!w) continue;
          w /= 255;
          if (L.k && w < 1) { w = w + fine[i] / 255 * L.k * 4 * w * (1 - w) * 6; w = w < 0 ? 0 : w > 1 ? 1 : w; }
          w *= L.op;
          var tt = (L.L.smooth ? t + (ts - tr) * L.L.smooth : t) + L.shift; tt = tt < 0 ? 0 : tt > 255 ? 255 : tt | 0;
          var lr, lg, lb, q3 = tt * 3;
          if (L.luts) {
            // Several ramps: the pattern's gray value slides between them (a rainbow drifting across the fur).
            var pos = L.m.v[i] / 255 * (L.luts.length - 1), j0 = Math.min(L.luts.length - 2, pos | 0), fr = pos - j0, A = L.luts[j0], B = L.luts[j0 + 1];
            lr = A[q3] + (B[q3] - A[q3]) * fr; lg = A[q3 + 1] + (B[q3 + 1] - A[q3 + 1]) * fr; lb = A[q3 + 2] + (B[q3 + 2] - A[q3 + 2]) * fr;
          } else { lr = L.lut[q3]; lg = L.lut[q3 + 1]; lb = L.lut[q3 + 2]; }
          cr += (lr - cr) * w; cg += (lg - cg) * w; cb += (lb - cb) * w;
        }
        var fw = f / 255;
        r += (cr - r) * fw; g += (cg - g) * fw; b += (cb - b) * fw;
      }
      for (var q = 0; q < parts.length; q++) {
        var pm = parts[q].a[p4 + parts[q].o];
        if (!pm) continue;
        var pt = parts[q].t[Y[i]] * 3, pl = parts[q].lut, pw = pm / 255;
        r += (pl[pt] - r) * pw; g += (pl[pt + 1] - g) * pw; b += (pl[pt + 2] - b) * pw;
      }
      if (bc && BL.a[p4 + BL.o]) { var bw = BL.a[p4 + BL.o] / 255 * bs; r += (bc[0] * 255 - r) * bw; g += (bc[1] * 255 - g) * bw; b += (bc[2] * 255 - b) * bw; }
      if (rc && RIM.a[p4 + RIM.o]) {
        var e = RIM.a[p4 + RIM.o] / 255; e = e * e * rs;
        r += (rc[0] * 255 - r) * e; g += (rc[1] * 255 - g) * e; b += (rc[2] * 255 - b) * e;
      }
      o[p4] = r; o[p4 + 1] = g; o[p4 + 2] = b;
    }
    x.putImageData(img, 0, 0);
    finish(x, kind, cfg, size, D, layers);
    return out;
  }

  /* ---------- finishing touches drawn on top: sparkles, chips, sprinkles, gloss, glowing marks ---------- */
  function finish(x, kind, cfg, size, D, layers) {
    var s = size / FULL;
    x.save(); x.scale(s, s); x.globalCompositeOperation = "source-atop";
    if (cfg.gloss) {
      var gl = cfg.gloss, g = x.createRadialGradient(118, 92, 4, 128, 110, 120);
      g.addColorStop(0, "rgba(255,255,255," + gl + ")"); g.addColorStop(.35, "rgba(255,255,255," + gl * .35 + ")"); g.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = g; x.fillRect(0, 0, FULL, FULL);
    }
    (cfg.dots || []).forEach(function (d) { dots(x, kind, d, D, size, layers); });
    x.restore();
    // A glowing forehead mark: its own shape, blurred and screened over the fur.
    if (cfg.glow) {
      var mc = D.markC;
      if (!mc) {
        mc = D.markC = canvas(size);
        var mx = ctx2d(mc), im = mx.createImageData(size, size), md = im.data, m = D.part("mark");
        for (var i = 0; i < size * size; i++) { md[i * 4] = md[i * 4 + 1] = md[i * 4 + 2] = 255; md[i * 4 + 3] = m.a[i * 4 + m.o]; }
        mx.putImageData(im, 0, 0);
      }
      x.save();
      x.globalCompositeOperation = "screen"; x.globalAlpha = cfg.glow[2] == null ? .9 : cfg.glow[2];
      x.shadowColor = cfg.glow[0]; x.shadowBlur = (cfg.glow[1] || 14) * s; x.shadowOffsetX = size * 3;
      x.drawImage(mc, -size * 3, 0); x.drawImage(mc, -size * 3, 0);
      x.restore();
    }
  }
  function onFur(D, size, px, py, min) {
    var i = Math.round(py * size / FULL) * size + Math.round(px * size / FULL);
    return D.fur[i] > (min || 230) && D.px[i * 4 + 3] > 240;
  }
  function clearOfFace(k, px, py, gap) {
    var s = SPOT[k], g = gap || 0;
    function far(p, r) { var dx = px - p[0], dy = py - p[1]; return dx * dx + dy * dy > (r + g) * (r + g); }
    return far(s.eyeL, 46) && far(s.eyeR, 46) && far(s.nose, 22) && far(s.mouth, 34) && far(s.mark, 54);
  }
  function star4(x, cx, cy, r) {
    x.beginPath(); x.moveTo(cx, cy - r);
    x.quadraticCurveTo(cx + r * .14, cy - r * .14, cx + r, cy); x.quadraticCurveTo(cx + r * .14, cy + r * .14, cx, cy + r);
    x.quadraticCurveTo(cx - r * .14, cy + r * .14, cx - r, cy); x.quadraticCurveTo(cx - r * .14, cy - r * .14, cx, cy - r); x.fill();
  }
  function dots(x, kind, d, D, size, layers) {
    var rnd = rng(d.seed || 11), placed = 0, tries = 0, n = d.n || 20, on = d.on != null && layers[d.on] ? layers[d.on].m.w : null, got = [];
    while (placed < n && tries++ < n * 60) {
      var px = 20 + rnd() * 320, py = 30 + rnd() * 310, sz = (d.min || 2) + rnd() * ((d.max || 5) - (d.min || 2));
      if (!onFur(D, size, px, py) || (d.face !== false && !clearOfFace(kind, px, py, sz))) continue;
      // `on`: only where that pattern layer is (sprinkles on the sauce); `gap`: keep them apart.
      if (on && on[Math.round(py * size / FULL) * size + Math.round(px * size / FULL)] < 200) continue;
      if (d.gap && got.some(function (g) { return (g[0] - px) * (g[0] - px) + (g[1] - py) * (g[1] - py) < d.gap * d.gap; })) continue;
      got.push([px, py]);
      placed++;
      var c = d.c[Math.floor(rnd() * d.c.length)], ang = rnd() * Math.PI;
      if (d.t === "star") {
        // A glowing point with a soft halo; every few is a four-point sparkle.
        var gr = x.createRadialGradient(px, py, 0, px, py, sz * 3.2);
        gr.addColorStop(0, c); gr.addColorStop(.25, c); gr.addColorStop(1, "rgba(255,255,255,0)");
        x.globalAlpha = .5; x.fillStyle = gr; x.beginPath(); x.arc(px, py, sz * 3.2, 0, 7); x.fill();
        x.globalAlpha = 1; x.fillStyle = c;
        if (rnd() < (d.spark || .3)) star4(x, px, py, sz * 2.4); else { x.beginPath(); x.arc(px, py, sz * .55, 0, 7); x.fill(); }
      } else if (d.t === "chip") {
        // Chocolate chips: little lumpy shapes with a shine.
        x.save(); x.translate(px, py); x.rotate(ang);
        x.fillStyle = c; x.beginPath();
        for (var v = 0; v < 6; v++) { var aa = v / 6 * Math.PI * 2, rr = sz * (.75 + rnd() * .45); v ? x.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr * .8) : x.moveTo(Math.cos(aa) * rr, Math.sin(aa) * rr * .8); }
        x.closePath(); x.fill();
        x.fillStyle = "rgba(255,255,255,.35)"; x.beginPath(); x.ellipse(-sz * .25, -sz * .3, sz * .35, sz * .2, -.4, 0, 7); x.fill();
        x.restore();
      } else if (d.t === "sprinkle") {
        x.save(); x.translate(px, py); x.rotate(ang);
        x.fillStyle = c; x.beginPath(); x.ellipse(0, 0, sz * 1.3, sz * .42, 0, 0, 7); x.fill();
        x.fillStyle = "rgba(255,255,255,.45)"; x.beginPath(); x.ellipse(-sz * .3, -sz * .12, sz * .6, sz * .12, 0, 0, 7); x.fill();
        x.restore();
      } else if (d.t === "mallow") {
        // Mini marshmallows: soft rounded cubes, lit from the top left, with a contact shadow on the fur and a shine.
        x.save(); x.translate(px, py); x.rotate(ang);
        var ms = x.createRadialGradient(sz * .3, sz * .55, 0, sz * .3, sz * .55, sz * 1.5);
        ms.addColorStop(0, "rgba(30,12,6,.55)"); ms.addColorStop(1, "rgba(30,12,6,0)");
        x.fillStyle = ms; x.beginPath(); x.ellipse(sz * .3, sz * .55, sz * 1.5, sz * 1.2, 0, 0, 7); x.fill();
        var mg = x.createRadialGradient(-sz * .35, -sz * .4, sz * .1, 0, 0, sz * 1.15);
        mg.addColorStop(0, "#ffffff"); mg.addColorStop(.45, c); mg.addColorStop(1, "#c8aea4");
        x.fillStyle = mg; x.beginPath(); x.moveTo(-sz, -sz * .45); x.quadraticCurveTo(-sz, -sz * .85, -sz * .55, -sz * .85); x.lineTo(sz * .55, -sz * .85);
        x.quadraticCurveTo(sz, -sz * .85, sz, -sz * .45); x.lineTo(sz, sz * .45); x.quadraticCurveTo(sz, sz * .85, sz * .55, sz * .85); x.lineTo(-sz * .55, sz * .85);
        x.quadraticCurveTo(-sz, sz * .85, -sz, sz * .45); x.closePath(); x.fill();
        x.fillStyle = "rgba(255,255,255,.85)"; x.beginPath(); x.ellipse(-sz * .38, -sz * .42, sz * .3, sz * .14, -.3, 0, 7); x.fill();
        x.restore();
      } else if (d.t === "drop") {
        // Raindrops: a clear bead sitting on the fur. A soft shadow below, a darker rim at the top, light pooling
        // at the bottom (as a real drop focuses it) and a bright highlight.
        x.save(); x.translate(px, py); x.rotate((rnd() - .5) * .5);
        function bead() { x.beginPath(); x.moveTo(0, -sz * 1.7); x.bezierCurveTo(sz * .5, -sz * .7, sz, -sz * .1, sz, sz * .35); x.arc(0, sz * .35, sz, 0, Math.PI); x.bezierCurveTo(-sz, -sz * .1, -sz * .5, -sz * .7, 0, -sz * 1.7); }
        var sh = x.createRadialGradient(sz * .35, sz * .9, 0, sz * .35, sz * .9, sz * 1.5);
        sh.addColorStop(0, "rgba(8,16,30,.5)"); sh.addColorStop(1, "rgba(8,16,30,0)");
        x.fillStyle = sh; x.beginPath(); x.ellipse(sz * .35, sz * .9, sz * 1.5, sz * 1.1, 0, 0, 7); x.fill();
        var dg = x.createLinearGradient(0, -sz * 1.7, 0, sz * 1.35);
        dg.addColorStop(0, "rgba(20,40,70,.55)"); dg.addColorStop(.45, "rgba(150,200,240,.25)"); dg.addColorStop(.8, c); dg.addColorStop(1, "#ffffff");
        bead(); x.fillStyle = dg; x.fill();
        x.globalAlpha = .7; x.lineWidth = sz * .14; x.strokeStyle = "#e8f6ff"; x.stroke();
        x.globalAlpha = 1; x.fillStyle = "#ffffff"; x.beginPath(); x.ellipse(-sz * .36, -sz * .1, sz * .18, sz * .4, .3, 0, 7); x.fill();
        x.beginPath(); x.arc(sz * .4, sz * .75, sz * .12, 0, 7); x.fill();
        x.restore();
      } else {
        x.globalAlpha = d.a || 1; x.fillStyle = c; x.beginPath(); x.arc(px, py, sz, 0, 7); x.fill(); x.globalAlpha = 1;
      }
    }
  }

  /* ---------- the queue: paint looks a few at a time, so the game never stalls ---------- */
  var CACHE = {}, JOBS = {}, Q = [], FAILED = false;
  function now() { return typeof performance !== "undefined" ? performance.now() : Date.now(); }
  function get(kind, look, size, cb, urgent) {
    var key = kind + ":" + look + ":" + size;
    if (CACHE[key]) { cb(CACHE[key]); return true; }
    if (FAILED || broken || !LOOKS[look]) return false;
    var job = JOBS[key];
    if (!job) { job = JOBS[key] = { key: key, kind: kind, look: look, size: size, cbs: [], urgent: urgent }; Q.push(job); }
    job.cbs.push(cb);
    // Urgent jobs (the cats on the board, a box's reveal) jump the queue; a job already painting just finishes.
    var at = Q.indexOf(job);
    if (urgent) { job.urgent = true; if (at > 0) { Q.splice(at, 1); Q.unshift(job); } }
    pump();
    return false;
  }
  // Pictures are encoded off the main thread where the phone can (toBlob), and handed out as blob: links.
  function encode(job, c) {
    function done(url) { CACHE[job.key] = url; delete JOBS[job.key]; job.cbs.forEach(function (cb) { cb(url); }); }
    if (c.toBlob && typeof URL !== "undefined" && URL.createObjectURL) c.toBlob(function (b) { done(b ? URL.createObjectURL(b) : c.toDataURL()); }, "image/webp", .92);
    else done(c.toDataURL());
  }
  // Urgent looks paint at once. The rest (shop previews) use the browser's quiet moments, several at a time when there
  // is room; the shop's animations keep a slow phone busy, so a short timeout still lets one through every few frames.
  var waiting = null, held = false;
  function pump() {
    if (!ready || FAILED || !Q.length || (held && !Q[0].urgent)) return;
    var urgent = Q[0].urgent;
    if (waiting === "now" || (waiting === "idle" && !urgent)) return;
    waiting = urgent ? "now" : "idle";
    if (urgent || typeof requestIdleCallback === "undefined") setTimeout(run, urgent ? 0 : 30);
    else requestIdleCallback(run, { timeout: 40 });
  }
  function run(idle) {
    waiting = null;
    var t0 = now();
    try {
      while (Q.length && (Q[0].urgent || !held)) {
        var job = Q[0];
        encode(job, paint(job.kind, job.look, job.size));
        Q.shift();
        if (!Q.length) break;
        if (Q[0].urgent ? now() - t0 > 10 : !(idle && idle.timeRemaining && !idle.didTimeout && idle.timeRemaining() > 12)) break;
      }
    } catch (e) {
      // A phone that can't read pictures back keeps the simple tinted cats.
      FAILED = true; Q.length = 0; API.error = e;
    }
    pump();
  }

  // While a level is being played the game holds back pictures nobody is waiting for (shop previews), so taps never
  // queue behind painting. Urgent ones (the cats on the board) still go.
  function hold(on) { held = !!on; pump(); }

  var LOOKS = {}, API = { LOOKS: LOOKS, SPOT: SPOT, PATTERNS: Object.keys(PAT), init: init, get: get, paint: paint, hold: hold, lut: lut, at: at, hex: hex, toLab: toLab,
    ready: function () { return ready; } };
  return API;
})();
if (typeof module !== "undefined") module.exports = CatPaint;

/* ---------- the looks ----------
   Each cat: a fur ramp (dark to light; the main fur color sits near 60%), and optional ramps for the inner ears,
   forehead mark, eyes (Sunny's iris, Luna's closed eyes), nose and lines (mouth, whiskers); a blush [color, strength];
   a rim light [color, strength, side]; patterns (`pat`); sparkles, chips and sprinkles (`dots`); gloss; a glowing mark.
   Sunny stays warm, light and wide-eyed and Luna cool and sleepy, so the two never look alike. */
(function (L) {
  var CREAM = ["#9a7a62", "#d9c2aa", "#f6e9da", "#fff7ee", "#ffffff"], SNOW = ["#8a94a8", "#c9d2e0", "#eef2f8", "#f8fafd", "#ffffff"];
  var BROWN_EYE = ["#1a0a04", "#4a1e0a", "#8a4614", "#c8802e", "#f2c070"];
  // Cozy has no entry: it keeps the original pictures, so the default look costs nothing to paint.
  L.sakura = {
    sun: { fur: ["#a44a5c", "#dc7684", "#f4a0a4", "#ffc4bc", "#ffeae2"], ear: ["#b8456a", "#f07aa0", "#ffb3cc"], blush: ["#ff5f8f", .5],
      pat: [{ t: "muzzle", r: CREAM, op: .7, soft: 14, fuzz: 2 }] },
    moon: { fur: ["#22163a", "#3e2a62", "#634690", "#8e6cb8", "#c9aee2"], ear: ["#8a3a6a", "#e070a8", "#ffb0d6"], mark: ["#a8426e", "#ff8ab8", "#ffd2e6", "#fff4fa"],
      line: ["#160c24", "#2a1a40", "#4a2f6a"], lid: ["#120a1e", "#24163a", "#3e2a5a"], blush: ["#ff7ab0", .45], glow: ["#ff9ac8", 10, .6],
      pat: [{ t: "muzzle", r: ["#5a4478", "#9a82c0", "#cdb8e8", "#e6dcf6", "#f6f0ff"], op: .55, soft: 14, fuzz: 2 }] }
  };
  L.matcha = {
    sun: { fur: ["#8a5212", "#c68a26", "#e4b048", "#f2cf7c", "#fdedc4"], pat: [{ t: "muzzle", r: CREAM, op: .6, soft: 14, fuzz: 2 }] },
    moon: { fur: ["#2a4416", "#4a7026", "#74a03c", "#a2c868", "#dcf0b4"], ear: ["#8a4a5a", "#e48aa0", "#ffc4d0"], mark: ["#2a4a12", "#5e8c24", "#c8ec8a", "#f4ffe0"],
      line: ["#0e1a08", "#1c2e12", "#30481e"], lid: ["#0c1606", "#1a2a10", "#2e441c"],
      pat: [{ t: "muzzle", r: ["#6a8a52", "#a8c88a", "#dcefc4", "#eef8e2", "#fbfff4"], op: .6, soft: 14, fuzz: 2 }] }
  };
  L.pumpkin = {
    sun: { fur: ["#7a2808", "#c8501a", "#ef7a2a", "#ffa24c", "#ffd8a0"], iris: ["#1a0a02", "#5a2606", "#a8560c", "#e89a2a", "#ffd870"],
      pat: [{ t: "muzzle", r: CREAM, op: .6, soft: 14, fuzz: 2 }] },
    // Luna is a little ghost: pale lilac-white, with a soft glow.
    moon: { fur: ["#6e6890", "#a6a0c4", "#d2cee6", "#ecebf6", "#ffffff"], ear: ["#9a5a8a", "#e8a2c8", "#ffd8ea"], mark: ["#8a3a06", "#e8742a", "#ffb35a", "#ffe0a0"],
      line: ["#2a2440", "#4a4268", "#6a6290"], lid: ["#1e1830", "#3a3256", "#58507c"], blush: ["#ff9ac0", .45], rim: ["#b9a4ff", .35, "all"], glow: ["#ff9a3a", 10, .55] }
  };
  L.snow = {
    sun: { fur: ["#8a3410", "#cc6428", "#ec8c44", "#f8b276", "#ffe0c2"], pat: [{ t: "tux", r: SNOW, op: .95, soft: 8, fuzz: 3 }] },
    moon: { fur: ["#22304a", "#3e5478", "#6280aa", "#8eacd2", "#d0e4f8"], mark: ["#4a6a94", "#bcd8f4", "#ffffff"], line: ["#0e1626", "#1c2a42", "#2e4062"], lid: ["#0c1424", "#1a2640", "#2c3e60"],
      pat: [{ t: "tips", to: 104, r: SNOW, op: .85, soft: 4, fuzz: 4 }, { t: "muzzle", r: SNOW, op: .55, soft: 14, fuzz: 3 }] }
  };
  L.lavender = {
    sun: { fur: ["#8a560c", "#c98a20", "#e8ae40", "#f6cf78", "#fff1cc"], ear: ["#b0567a", "#f08cb0", "#ffc8dc"], pat: [{ t: "muzzle", r: CREAM, op: .55, soft: 14, fuzz: 2 }] },
    moon: { fur: ["#3a2c6c", "#5c4aa2", "#8774cc", "#b3a2ea", "#e6defc"], ear: ["#8a4a8a", "#e08ac8", "#ffc6ea"], mark: ["#3a2a6a", "#7a62c0", "#c8b8ff", "#f4eeff"],
      line: ["#180e34", "#2c1e52", "#46347a"], lid: ["#150c2e", "#2a1c4e", "#443274"],
      pat: [{ t: "points", r: ["#1e1440", "#36286a", "#56449a", "#7a66c2", "#aa98e2"], op: .75, soft: 6, fuzz: 2, face: false }] }
  };
  L.midnight = {
    sun: { fur: ["#7a460a", "#c4821c", "#eeac38", "#ffd468", "#fff2bc"], mark: ["#a8640a", "#ffc23a", "#fff0a0", "#ffffff"], glow: ["#ffd56b", 12, .7],
      dots: [{ t: "star", n: 8, c: ["#fff6d0", "#ffffff"], min: 1.4, max: 2.6, spark: .5, seed: 3 }] },
    moon: { fur: ["#262f6a", "#4250a4", "#6c7cd2", "#9eacf0", "#e2e8ff"], mark: ["#9a6408", "#f2b632", "#ffe07a", "#fff6cc"], glow: ["#ffd56b", 12, .8],
      line: ["#0e1236", "#1c2252", "#2c3474"], lid: ["#0c1030", "#1a2050", "#2a3270"], rim: ["#cdd6ff", .45, "all"],
      dots: [{ t: "star", n: 16, c: ["#ffffff", "#fff3c9", "#dfe6ff"], min: 1.3, max: 2.8, spark: .35, seed: 21 }] }
  };
  L.ocean = { sun: { fur: ["#7a1e2e", "#c4424e", "#ee6e62", "#ff9a84", "#ffd6c8"], ear: ["#b0304a", "#ff7a90", "#ffc0cc"], rim: ["#ffe0d4", .35, "all"],
      pat: [{ t: "caustics", mode: "shade", amt: .5, seed: 4, fall: [.15, .95] }, { t: "muzzle", r: ["#c87a6a", "#f6c0b0", "#ffe6dc", "#fff4ee", "#ffffff"], op: .45, soft: 14, fuzz: 2 }] },
    moon: { fur: ["#083848", "#106a7c", "#22a2ae", "#64d6d4", "#cdfaf2"], ear: ["#2a6a7a", "#ff9ab0", "#ffd0dc"], mark: ["#0a4a5a", "#7ae6e6", "#e8ffff"], rim: ["#c8fff8", .4, "all"],
      line: ["#02161e", "#06283a", "#0e3c52"], lid: ["#021219", "#062433", "#0c364a"], pat: [{ t: "caustics", mode: "shade", amt: .7, seed: 8, fall: [.15, .95] }] } };
  L.tiger = {
    sun: { fur: ["#6e2406", "#c2500e", "#f27a1a", "#ffa444", "#ffd89c"],
      pat: [{ t: "stripes", r: ["#140904", "#24120a", "#3a1e10", "#523018", "#6a4426"], op: .94, soft: 3, fuzz: 4 }, { t: "muzzle", r: CREAM, op: .92, soft: 10, fuzz: 3, size: .9 }, { t: "tips", to: 70, r: ["#140904", "#24120a", "#3a1e10", "#523018", "#6a4426"], op: .6, soft: 4, fuzz: 3 }] },
    moon: { fur: ["#5a6476", "#a4adbe", "#e4e8f0", "#f4f6fa", "#ffffff"], line: ["#141820", "#262c38", "#3a4250"],
      pat: [{ t: "stripes", r: ["#0c0e14", "#1a1d26", "#2c303c", "#40454f", "#575d68"], op: .9, soft: 3, fuzz: 4 }, { t: "tips", to: 70, r: ["#0c0e14", "#1a1d26", "#2c303c", "#40454f", "#575d68"], op: .5, soft: 4, fuzz: 3 }] }
  };
  L.tux = {
    sun: { fur: ["#7a2c08", "#c45a1c", "#ea8432", "#f8ac62", "#ffdcae"], pat: [{ t: "tux", blaze: true, r: SNOW, op: .97, soft: 6, fuzz: 3 }] },
    moon: { fur: ["#060608", "#0f0f15", "#1c1c26", "#30303e", "#5c5c72"], ear: ["#5a2a3a", "#c87a90", "#f0b0c0"], line: ["#9a9aa8", "#cfcfda", "#eeeef4"], rim: ["#ffffff", .25, "top"],
      lid: ["#050507", "#121218", "#24242e"], mark: ["#4a3a10", "#c9a24a", "#ffe08a"],
      pat: [{ t: "tux", blaze: true, r: SNOW, op: .98, soft: 6, fuzz: 3 }] }
  };
  L.bee = { sun: { fur: ["#6e3e02", "#b87806", "#eaa810", "#ffca3a", "#fff0a0"], ear: ["#8a3a10", "#e8845a", "#ffc49a"],
      pat: [{ t: "bands", r: ["#120a04", "#22160a", "#362412", "#4e361c", "#684a28"], op: .96, soft: 3, fuzz: 4 }, { t: "tips", to: 62, r: ["#120a04", "#22160a", "#362412", "#4e361c", "#684a28"], op: .9, soft: 3, fuzz: 3 }] },
    moon: { fur: ["#3a587a", "#6a90b6", "#9cc2e2", "#c4e0f6", "#f0f8ff"], mark: ["#0c1a36", "#1e3466", "#3a5a9a"], line: ["#0a1428", "#16223e", "#24345a"], lid: ["#08101f", "#141e38", "#223254"],
      pat: [{ t: "bands", r: ["#0a1222", "#141e38", "#1f2e54", "#2c406e", "#3e568a"], op: .96, soft: 3, fuzz: 4 }, { t: "tips", to: 70, r: ["#0a1222", "#141e38", "#1f2e54", "#2c406e", "#3e568a"], op: .9, soft: 3, fuzz: 3 }] } };  // blue-banded bee Luna
  L.arcade = {
    sun: { fur: ["#4a1600", "#b05400", "#f8a800", "#ffe04a", "#fffbd0"], rim: ["#ff4fbf", .95, "all"], mark: ["#ff2fa8", "#ff7ad0", "#ffd6f2", "#ffffff"], glow: ["#ff4fbf", 14, .9],
      iris: ["#0a0420", "#2a0a5a", "#6a1aa8", "#c04ff0", "#f0c0ff"] },
    moon: { fur: ["#00163a", "#005a9a", "#00b4e2", "#5ef0ff", "#e0ffff"], rim: ["#c86bff", .95, "all"], mark: ["#ffd23a", "#fff09a", "#ffffff"], glow: ["#ffe14a", 14, .9],
      line: ["#000a1e", "#001a3a", "#002e5a"], lid: ["#000a1c", "#001634", "#002650"] }
  };
  L.galaxy = {
    sun: { fur: ["#2a0a3a", "#7a1a6a", "#d23a7a", "#ff7a7a", "#ffd2a8"], rim: ["#ffd8f2", .6, "all"], blush: ["#ff9ac0", .35], mark: ["#ff8a2a", "#ffd04a", "#fff4b0", "#ffffff"], glow: ["#ffe08a", 12, .8],
      pat: [{ t: "clouds", seed: 5, cells: 3, lo: .42, hi: .7, r: ["#3a0a2a", "#a8204e", "#ff7a3a", "#ffbc5c", "#fff0b0"], op: .85, fuzz: 0 },
            { t: "clouds", seed: 9, cells: 4, lo: .56, hi: .78, r: ["#1a0b4a", "#4b2aa8", "#9a62ff", "#d2b0ff", "#f6eeff"], op: .6, fuzz: 0 }],
      dots: [{ t: "star", n: 22, c: ["#ffffff", "#fff3c9", "#ffe0f4"], min: 1.5, max: 3.2, spark: .3, seed: 5 }] },
    moon: { fur: ["#061a44", "#0f4a9a", "#2a8ae0", "#62d4ff", "#d0f6ff"], rim: ["#d0f4ff", .65, "all"], mark: ["#6a7ab8", "#d8e2ff", "#ffffff"], glow: ["#bfe6ff", 12, .85],
      line: ["#020a24", "#06164a", "#0c2468"], lid: ["#020822", "#061444", "#0c2262"],
      pat: [{ t: "clouds", seed: 2, cells: 3, lo: .42, hi: .7, r: ["#0a0a3a", "#3a2aa8", "#7c5cff", "#b89cff", "#f0e8ff"], op: .8, fuzz: 0 },
            { t: "clouds", seed: 13, cells: 4, lo: .56, hi: .8, r: ["#043a3a", "#0e8a8a", "#2ad6c0", "#8affe6", "#eafff8"], op: .55, fuzz: 0 }],
      dots: [{ t: "star", n: 24, c: ["#ffffff", "#e0f4ff", "#fff3c9"], min: 1.5, max: 3.2, spark: .3, seed: 7 }] }
  };
  L.witch = {
    // A calico Sunny with emerald eyes, and Luna the witch's black cat.
    sun: { fur: ["#8a7868", "#cbbcae", "#f2e8de", "#fbf5ee", "#ffffff"], iris: ["#06200c", "#0e5a26", "#22a848", "#7ee87e", "#e0ffd0"],
      pat: [{ t: "blobs", at: { sun: [[70, 92, 78, 66, -.4], [96, 168, 48, 40, .3], [312, 284, 34, 26, .4]], moon: [] }, r: ["#7a2a06", "#c85a16", "#f08a2e", "#ffb262", "#ffdcaa"], op: .96, soft: 4, fuzz: 4 },
            { t: "blobs", at: { sun: [[294, 80, 70, 58, .5], [252, 150, 30, 22, -.2], [40, 286, 26, 22, 0]], moon: [] }, r: ["#08070a", "#15131a", "#24212c", "#3a3644", "#5e5870"], op: .96, soft: 4, fuzz: 4 }] },
    moon: { fur: ["#07060c", "#120f1e", "#221c36", "#3c345e", "#8a7ec0"], rim: ["#a8f07a", .8, "all"], lid: ["#c9b8ff", "#e6dcff", "#f6f0ff"], line: ["#8a80a8", "#bdb4da", "#e0daf2"],
      nose: ["#6a2a4a", "#c86a92", "#f0a2c2"], ear: ["#2e1a32", "#6e4266", "#a87494"], mark: ["#4a3200", "#c49a1e", "#ffd84d", "#fff2a8"], glow: ["#ffd84d", 10, .55], blush: ["#c86aa8", .35] }
  };
  L.astro = {
    sun: { fur: ["#7a2c10", "#c85e2a", "#ee8a4a", "#ffb27a", "#ffe2cc"], pat: [{ t: "muzzle", r: CREAM, op: .6, soft: 14, fuzz: 2 }] },
    // Luna is moon-silver with craters.
    moon: { fur: ["#454c5e", "#757e94", "#a4acc0", "#ced5e4", "#f4f7fc"], line: ["#141a26", "#262e3e", "#3a4456"],
      pat: [{ t: "craters", mode: "shade", amt: .75, at: { moon: [[92, 138, 19], [276, 150, 15], [64, 296, 21], [302, 292, 12], [128, 332, 10], [244, 92, 10], [36, 210, 10], [326, 214, 8]], sun: [] } }] }
  };
  L.dragon = { sun: { fur: ["#6a1208", "#b82e10", "#ec5a1e", "#ff8c3c", "#ffd08c"], ear: ["#8a3a10", "#f0a040", "#ffe08a"], iris: ["#2a1000", "#7a3a00", "#d07a00", "#ffc23a", "#fff2a0"],
      pat: [{ t: "scales", mode: "shade", amt: .5, rad: 16, face: 150 }, { t: "muzzle", r: ["#a86a1a", "#e8a83a", "#ffd56a", "#ffe9a0", "#fff8d8"], op: .95, soft: 8, fuzz: 2, size: 1.05 }] },
    moon: { fur: ["#083a28", "#116a46", "#1f9e6c", "#5acb98", "#c6f2da"], ear: ["#1a5a4a", "#6ad6b0", "#c8ffe8"], mark: ["#6a4a10", "#e8b84a", "#fff0b0"], line: ["#021a10", "#06301e", "#0c4430"], lid: ["#02160e", "#062a1a", "#0c3e2c"],
      pat: [{ t: "scales", mode: "shade", amt: .5, rad: 16, face: 150 }, { t: "muzzle", r: ["#6aa890", "#a8dcc4", "#d8f4e6", "#eefcf4", "#ffffff"], op: .95, soft: 8, fuzz: 2, size: 1.05 }] } };
  L.icecream = { sun: { fur: ["#a8784c", "#dab48a", "#f2dcbc", "#faeedc", "#fffbf2"], blush: ["#ff8aa8", .45],
      pat: [{ t: "drip", y: 52, r: [[0, "#1a0904"], [.4, "#3c1a0c"], [.62, "#5e2c14"], [.76, "#7a3e20"], [.84, "#b88262"], [.9, "#7e4426"], [1, "#9c5c38"]], op: 1, soft: 2, fuzz: 0, smooth: 1 }],
      dots: [{ t: "sprinkle", n: 14, on: 0, c: ["#ff6b8a", "#ffd34d", "#6bc7ff", "#7fd65a", "#c49bff", "#ffffff"], min: 3.2, max: 4, face: false, seed: 4, gap: 16 }] },
    moon: { fur: ["#246e52", "#46a684", "#7ed6b2", "#b2eed4", "#e8fff4"], mark: ["#2a120a", "#5a2e1a", "#8a5232"], line: ["#0c2a1c", "#164a32", "#246a4a"], lid: ["#0a2418", "#14402c", "#225e44"],
      dots: [{ t: "chip", n: 18, c: ["#3a1c0e", "#4a2614", "#2e1608"], min: 5, max: 7.5, seed: 8, gap: 30 }] } };
  L.royal = {
    sun: { fur: ["#7a4606", "#c48616", "#efb436", "#ffd86e", "#fff4c6"], mark: ["#8a5000", "#ffc23a", "#fff4b0", "#ffffff"], glow: ["#ffe7a3", 10, .7], iris: ["#120420", "#3a0e5a", "#7a2aa8", "#c070e0", "#f0d0ff"] },
    moon: { fur: ["#43357a", "#6e5eac", "#9c8cd8", "#c8bcf2", "#f2eeff"], mark: ["#6a6a7a", "#d4d8e4", "#ffffff"], glow: ["#ffffff", 10, .6], rim: ["#ffe7a3", .4, "all"],
      line: ["#1a1238", "#2c2058", "#42347a"], lid: ["#160e32", "#281c52", "#3c2e72"] }
  };
  L.lucky = {
    // Polished metal: the ramps dip and rise again for bright reflections.
    sun: { smooth: .8, fur: [[0, "#4a2800"], [.28, "#a86c08"], [.48, "#f2b62a"], [.6, "#fff0a0"], [.7, "#d89a1c"], [.84, "#ffe070"], [1, "#fffbe0"]], ear: ["#a83a2a", "#ff8a7a", "#ffc8b8"],
      mark: ["#a83a10", "#ff6a3a", "#ffc0a0"], iris: ["#1a0a00", "#5a2a00", "#b06a00", "#f0b02a", "#fff0a0"], gloss: .35 },
    moon: { smooth: .8, fur: [[0, "#30353f"], [.28, "#727c8b"], [.48, "#c0c9d6"], [.6, "#f6f9fc"], [.7, "#9aa4b2"], [.84, "#e2e8f0"], [1, "#ffffff"]], ear: ["#a83a4a", "#ff8a9a", "#ffccd4"],
      mark: ["#8a5a00", "#f2b62a", "#fff0a0"], line: ["#14181e", "#262c36", "#3a424e"], lid: ["#101418", "#20262e", "#323a46"], gloss: .3 }
  };
  L.celestial = {
    // Holographic fur: Sunny carries the warm half of a rainbow (rose, peach, gold) and Luna the cool half (lilac, sky, mint).
    sun: { fur: ["#8a2a64", "#d0589c", "#f58ac0", "#ffc0de", "#fff0f8"], rim: ["#ffffff", .5, "top"], mark: ["#c87a10", "#ffd56a", "#fff6c8", "#ffffff"], glow: ["#fff3c2", 10, .8],
      ear: ["#b0306a", "#ff7ab0", "#ffc4dc"], iris: ["#2a0624", "#7a1a5a", "#c84a8a", "#f09ac0", "#ffe0f0"], gloss: .2,
      pat: [{ t: "grad", ramp: true, at: [60, 40, 300, 330], rs: [["#8a2a64", "#d0589c", "#f58ac0", "#ffc0de", "#fff0f8"], ["#9a3a3a", "#e06a62", "#ff9a82", "#ffcab4", "#fff2ea"],
              ["#8a5a10", "#d8962a", "#ffc24e", "#ffe29a", "#fffaea"]], op: .9, fuzz: 0 }],
      dots: [{ t: "star", n: 10, c: ["#ffffff", "#fff3c9"], min: 1.6, max: 3, spark: .6, seed: 12 }] },
    moon: { fur: ["#3a2c8a", "#6a58c8", "#9a86f4", "#cec2ff", "#f6f2ff"], rim: ["#ffffff", .5, "top"], mark: ["#6a5ac0", "#e8dcff", "#ffffff"], glow: ["#e6dcff", 10, .8],
      ear: ["#6a3aa8", "#c08aff", "#e8d4ff"], line: ["#1a1450", "#2c2478", "#42389c"], lid: ["#16104a", "#282070", "#3c3494"], gloss: .2,
      pat: [{ t: "grad", ramp: true, at: [60, 40, 300, 330], rs: [["#3a2c8a", "#6a58c8", "#9a86f4", "#cec2ff", "#f6f2ff"], ["#1e4a9a", "#3a84de", "#68b4ff", "#b2daff", "#f0f8ff"],
              ["#147a6a", "#2eb89c", "#62dcbc", "#b0f2de", "#f0fffa"]], op: .9, fuzz: 0 }],
      dots: [{ t: "star", n: 10, c: ["#ffffff", "#e0f4ff"], min: 1.6, max: 3, spark: .6, seed: 14 }] }
  };
  L.samurai = {
    // Red war paint on both; Sunny a fiery ginger, Luna a snow-white ronin with a red crescent.
    sun: { fur: ["#6a1a0a", "#b8401a", "#e87030", "#ffa060", "#ffe0c4"], rim: ["#ffd0a0", .3, "all"],
      pat: [{ t: "muzzle", r: CREAM, op: .9, soft: 10, fuzz: 3 }, { t: "paint", r: ["#2a0206", "#4e0610", "#7a0c18", "#a01624", "#c8343c"], op: .95, soft: 2, fuzz: 1 }] },
    moon: { fur: ["#6a7088", "#aab0c4", "#e2e6f0", "#f4f6fa", "#ffffff"], mark: ["#7a0a14", "#c81e2c", "#ff6a6a"], line: ["#10121c", "#1e2232", "#323850"], lid: ["#0c0e18", "#1a1e2e", "#2c3248"],
      ear: ["#8a3a4a", "#e07a8a", "#ffc0c8"], blush: ["#ff8a9a", .35], rim: ["#ffb0b8", .35, "all"],
      pat: [{ t: "paint", r: ["#5a0610", "#9a0f1c", "#d0202e", "#f04a52", "#ff8a8a"], op: .95, soft: 2, fuzz: 1 }] }
  };
  L.pirate = {
    sun: { fur: ["#6a2a0a", "#b8561e", "#e88438", "#f8ac68", "#ffe0bc"], rim: ["#ffe7a3", .3, "all"] },
    moon: { fur: ["#262e38", "#46525e", "#6e7c8a", "#9eabb8", "#dce4ea"], line: ["#0a0e12", "#161c22", "#242c34"], lid: ["#080b0e", "#14191e", "#222930"], rim: ["#d8f2ff", .35, "all"],
      pat: [{ t: "muzzle", r: SNOW, op: .8, soft: 10, fuzz: 3 }] }
  };
  L.phoenix = {
    sun: { fur: ["#4a0804", "#a8180e", "#f0461a", "#ffa22a", "#fff0a0"], rim: ["#ffd24a", .85, "all"], mark: ["#ff8a1a", "#fff0a0", "#ffffff"], glow: ["#fff1a0", 16, 1],
      iris: ["#1a0400", "#6a1a00", "#d05a00", "#ffb02a", "#fff4b0"], ear: ["#a8200a", "#ff7a2a", "#ffd04a"],
      pat: [{ t: "flames", seed: 3, n: 9, h: 170, r: ["#c8300a", "#ff7a1a", "#ffc23a", "#ffe98a", "#fffbe0"], op: .9, soft: 3, fuzz: 2, shift: .12 }] },
    moon: { fur: ["#060e4a", "#123aa8", "#2a7cf0", "#78d6ff", "#effcff"], rim: ["#a8f4ff", .85, "all"], mark: ["#3a8aff", "#c8f4ff", "#ffffff"], glow: ["#c8f4ff", 16, 1],
      ear: ["#1c3aa8", "#4ab8ff", "#c8f4ff"], line: ["#020830", "#061654", "#0c2478"], lid: ["#02062a", "#06124c", "#0c206c"], nose: ["#4a6ad8", "#9ac8ff", "#e0f4ff"], blush: ["#8ad8ff", .4],
      pat: [{ t: "flames", seed: 11, n: 9, h: 170, r: ["#1a5ad8", "#4ab0ff", "#9ae8ff", "#dcfaff", "#ffffff"], op: .85, soft: 3, fuzz: 2, shift: .12 }] }
  };
  L.crystal = {
    sun: { fur: ["#8a2468", "#d0509a", "#ff86c2", "#ffbfe0", "#fff0f8"], mark: ["#c84a8a", "#ffb0d8", "#ffffff"], glow: ["#ffffff", 10, .7], iris: ["#2a0430", "#6a1070", "#b040c0", "#e890f0", "#ffe0ff"], gloss: .45,
      pat: [{ t: "facets", mode: "shade", amt: .7, seed: 7, step: 44 }, { t: "facetEdges", seed: 7, step: 44, r: ["#ffffff"], op: .45, fuzz: 0 }],
      dots: [{ t: "star", n: 7, c: ["#ffffff"], min: 2, max: 3.4, spark: .9, seed: 9 }] },
    moon: { fur: ["#16288a", "#3456d0", "#6a92ff", "#acc8ff", "#eef4ff"], mark: ["#5a7ad8", "#d8e6ff", "#ffffff"], glow: ["#ffffff", 10, .7], line: ["#060c36", "#0e1a5a", "#1a2a80"], lid: ["#040a30", "#0c1852", "#182878"], gloss: .45,
      pat: [{ t: "facets", mode: "shade", amt: .7, seed: 17, step: 44 }, { t: "facetEdges", seed: 17, step: 44, r: ["#ffffff"], op: .45, fuzz: 0 }],
      dots: [{ t: "star", n: 7, c: ["#ffffff"], min: 2, max: 3.4, spark: .9, seed: 19 }] }
  };
  // Blueberry: Sunny is berries-and-cream pink, Luna a ripe blueberry.
  L.berry = {
    sun: { fur: ["#943a58", "#d06a88", "#ec96ac", "#ffc4d0", "#ffeef2"], ear: ["#b8456a", "#f07aa0", "#ffb3cc"], blush: ["#ff6f9a", .45],
      pat: [{ t: "muzzle", r: CREAM, op: .7, soft: 14, fuzz: 2 }] },
    moon: { fur: ["#1c2060", "#36409a", "#5a6ad0", "#8c9cee", "#d4dcff"], ear: ["#6a3a8a", "#c07ad0", "#f0c0ff"], mark: ["#2a2a7a", "#7a8aff", "#d8e0ff", "#ffffff"],
      line: ["#0a0c30", "#161a4a", "#262c6a"], lid: ["#080a28", "#141846", "#242a66"], blush: ["#c08aff", .35],
      pat: [{ t: "muzzle", r: ["#5a6098", "#a0a8d8", "#d8dcf6", "#eceefc", "#fbfbff"], op: .55, soft: 14, fuzz: 2 }] }
  };
  // Lemonade: a lemon-yellow Sunny and a mint Luna.
  L.lemon = {
    sun: { fur: ["#7a4e00", "#c48a00", "#eab400", "#ffd84a", "#fff4b0"], pat: [{ t: "muzzle", r: CREAM, op: .65, soft: 14, fuzz: 2 }] },
    moon: { fur: ["#0f4a4a", "#1f807a", "#3ab8aa", "#86e0d2", "#e0fff8"], ear: ["#2a6a6a", "#ff9ab0", "#ffd0dc"], mark: ["#8a6400", "#f6c818", "#fff2a0", "#ffffff"],
      line: ["#021a1a", "#062e2e", "#0c4444"], lid: ["#021616", "#062a2a", "#0c3e3e"],
      pat: [{ t: "muzzle", r: ["#5a9a94", "#a4dcd4", "#dcf6f0", "#effcf8", "#ffffff"], op: .55, soft: 14, fuzz: 2 }] }
  };
  // Panda Pals: Sunny the red panda (white face, brows and ear tips), Luna the giant panda (black ears and eye patches;
  // her closed eyes turn light so they show on the patches).
  L.panda = {
    sun: { fur: ["#5a1a06", "#a8400e", "#d8641e", "#f0924a", "#ffd0a0"], ear: ["#5a1a06", "#f6e8dc", "#ffffff"],
      pat: [{ t: "muzzle", r: SNOW, op: .95, soft: 8, fuzz: 3, size: .95 }, { t: "tips", to: 60, r: SNOW, op: .8, soft: 4, fuzz: 3 },
            { t: "blobs", at: { sun: [[98, 152, 20, 12, -.25], [264, 152, 20, 12, .25]], moon: [] }, r: SNOW, op: .92, soft: 5, fuzz: 2 }] },
    moon: { fur: ["#7a808a", "#c2c8d0", "#eef0f2", "#f8f9fa", "#ffffff"], ear: ["#0a0a0e", "#16161c", "#24242c", "#383842", "#55555f"], nose: ["#0c0c10", "#24242c", "#4a4a56"],
      line: ["#141418", "#24242c", "#3a3a44"], lid: ["#c8ccd4", "#eceef2", "#ffffff"], blush: ["#ff9ab8", .4],
      pat: [{ t: "points", r: ["#0a0a0e", "#16161c", "#24242c", "#383842", "#55555f"], op: .97, soft: 6, fuzz: 2, face: false },
            { t: "blobs", at: { moon: [[110, 216, 50, 36, -.7], [251, 216, 50, 36, .7], [52, 70, 46, 56, -.45], [308, 70, 46, 56, .45]], sun: [] }, r: ["#0a0a0e", "#16161c", "#24242c", "#383842", "#55555f"], op: .97, soft: 5, fuzz: 3 }] }
  };
  // Koi Pond: Sunny is a red-and-white koi, Luna a black-and-gold one.
  L.koi = {
    sun: { fur: ["#9a8a80", "#dcd2ca", "#f8f4f0", "#fdfbf8", "#ffffff"], ear: ["#c8604a", "#ff9a84", "#ffd0c4"],
      pat: [{ t: "blobs", at: { sun: [[150, 96, 76, 44, -.3], [292, 252, 40, 30, .5], [62, 300, 26, 20, 0]], moon: [] }, r: ["#8a1a06", "#d8401a", "#f86a2a", "#ff9a5a", "#ffd0b0"], op: .96, soft: 5, fuzz: 4 }] },
    moon: { fur: ["#0c0e14", "#1a1e2a", "#2e3444", "#4c5468", "#8a94a8"], line: ["#9a9aa8", "#cfcfda", "#eeeef4"], lid: ["#b8b8c8", "#dcdce6", "#f4f4f8"],
      ear: ["#5a3a2a", "#c89a6a", "#f0d0a0"], rim: ["#ffe7a3", .3, "all"],
      pat: [{ t: "blobs", at: { moon: [[226, 98, 66, 40, .3], [70, 272, 40, 30, -.4], [300, 300, 28, 20, .2]], sun: [] }, r: ["#7a4a00", "#c88a10", "#f2b632", "#ffd86a", "#fff2c0"], op: .95, soft: 5, fuzz: 4 }] }
  };
  // Aurora: northern lights drift through the fur, rose and gold on Sunny, green and violet on Luna.
  L.aurora = {
    sun: { fur: ["#8a5a7a", "#d0a8c8", "#f2dcef", "#faeef8", "#ffffff"], rim: ["#ffe0f4", .5, "all"], mark: ["#c87a10", "#ffd56a", "#fff6c8", "#ffffff"], glow: ["#ffe8a0", 10, .7],
      pat: [{ t: "clouds", seed: 6, cells: 3, lo: .45, hi: .72, r: ["#6a2a8a", "#b45ad0", "#ff8ac8", "#ffc4e4", "#fff0fa"], op: .75, fuzz: 0 },
            { t: "clouds", seed: 15, cells: 4, lo: .58, hi: .8, r: ["#0a6a5a", "#1ab88a", "#5cf2b4", "#b8ffe0", "#f0fff8"], op: .55, fuzz: 0 }],
      dots: [{ t: "star", n: 10, c: ["#ffffff", "#fff3c9"], min: 1.4, max: 2.8, spark: .5, seed: 23 }] },
    moon: { fur: ["#04203a", "#0a4a6e", "#1a7aa0", "#4ab8d0", "#bff0f8"], rim: ["#bfffe6", .7, "all"], mark: ["#1a8a6a", "#5cf2b4", "#d8fff0", "#ffffff"], glow: ["#5cf2b4", 12, .85],
      line: ["#010a18", "#03142a", "#062040"], lid: ["#010816", "#031226", "#061e3a"],
      pat: [{ t: "clouds", seed: 3, cells: 3, lo: .44, hi: .7, r: ["#04402e", "#0a9a6a", "#3af0a8", "#a8ffd8", "#f0fff8"], op: .8, fuzz: 0 },
            { t: "clouds", seed: 21, cells: 4, lo: .56, hi: .8, r: ["#2a0a5a", "#6a2ab8", "#b48cff", "#dcc8ff", "#f8f2ff"], op: .6, fuzz: 0 }],
      dots: [{ t: "star", n: 18, c: ["#ffffff", "#e0fff4"], min: 1.3, max: 2.8, spark: .4, seed: 27 }] }
  };
  // Mermaid: shimmering scales, coral on Sunny and sea-green fading to violet on Luna.
  L.mermaid = {
    sun: { fur: ["#9a2e3a", "#e0606a", "#ff8a8a", "#ffbcb4", "#fff0ec"], ear: ["#c0405a", "#ff8aa8", "#ffc8d8"], gloss: .25,
      pat: [{ t: "scales", mode: "shade", amt: .45, rad: 14, face: 150 }, { t: "muzzle", r: ["#c87a7a", "#f6c0b8", "#ffe6e0", "#fff4f0", "#ffffff"], op: .7, soft: 12, fuzz: 2 }],
      dots: [{ t: "star", n: 8, c: ["#ffffff", "#fff0f4"], min: 1.4, max: 2.6, spark: .5, seed: 31 }] },
    moon: { fur: ["#0a3a4a", "#147a86", "#28b0b0", "#70dcd2", "#d4fff6"], ear: ["#3a4aa0", "#9a8aff", "#dcd4ff"], mark: ["#6a4ad0", "#b8a4ff", "#f0eaff", "#ffffff"], glow: ["#d8ccff", 10, .6],
      line: ["#02181e", "#062c34", "#0c424c"], lid: ["#021418", "#06262e", "#0c3a44"], gloss: .25,
      pat: [{ t: "scales", mode: "shade", amt: .5, rad: 14, face: 150 },
            { t: "grad", at: [180, 380, 180, 150], stops: [[0, 1], [1, 0]], r: ["#2a1a7a", "#5a40c0", "#9a7bff", "#cbb8ff", "#f4f0ff"], op: .55, fuzz: 0 }],
      dots: [{ t: "star", n: 8, c: ["#ffffff", "#e0fff8"], min: 1.4, max: 2.6, spark: .5, seed: 33 }] }
  };
  // Pharaoh: a sand-gold sphinx with blue eyes and kohl wings, and a lapis Luna flecked with gold.
  L.pharaoh = {
    sun: { fur: ["#6a4210", "#b88430", "#e6b860", "#f8d890", "#fff4d0"], iris: ["#06142a", "#0e3070", "#2a6ad0", "#7ab0ff", "#e0f0ff"],
      mark: ["#8a5000", "#ffc23a", "#fff4b0", "#ffffff"], glow: ["#ffe7a3", 10, .6], gloss: .2,
      pat: [{ t: "paint", r: ["#04081a", "#0a1236", "#142050", "#22306a", "#34448a"], op: .95, soft: 1, fuzz: 1, at: [[84, 212, 60, 206, 36, 190, 5], [88, 228, 74, 242, 66, 266, 3]] }] },
    moon: { fur: ["#0a1650", "#1a2e94", "#2e4ed0", "#6a8af0", "#c8d6ff"], mark: ["#8a5a00", "#f2b632", "#fff0a0", "#ffffff"], glow: ["#ffd56b", 12, .8],
      line: ["#020820", "#061238", "#0c1c54"], lid: ["#020618", "#061034", "#0c1a50"], rim: ["#ffe7a3", .45, "all"], gloss: .3,
      pat: [{ t: "paint", r: ["#6a4200", "#b8860a", "#f2b632", "#ffd86a", "#fff0b0"], op: .95, soft: 1, fuzz: 1, at: [[84, 214, 60, 208, 38, 194, 4], [88, 228, 74, 242, 66, 262, 2.6]] }],
      dots: [{ t: "star", n: 14, c: ["#ffd56b", "#fff0a0"], min: 1.4, max: 2.6, spark: .4, seed: 41 }] }
  };
  // Kitsune: a fox-orange Sunny and a white spirit-fox Luna, both with red markings; Luna's mark glows with foxfire.
  L.kitsune = {
    sun: { fur: ["#7a2e06", "#cc6414", "#f2922a", "#ffbe62", "#ffe8c0"], iris: ["#2a0a00", "#7a2a00", "#d06a10", "#ffb84a", "#fff0b0"],
      pat: [{ t: "muzzle", r: SNOW, op: .95, soft: 8, fuzz: 3 }, { t: "tips", to: 66, r: ["#1a0a06", "#2e140a", "#4a2212", "#6a341e", "#8a4a2e"], op: .85, soft: 3, fuzz: 3 },
            { t: "paint", r: ["#7a0a14", "#b0141f", "#e0303a", "#ff6a6a", "#ffb0b0"], op: .9, soft: 1, fuzz: 1 }] },
    moon: { fur: ["#8a8ea8", "#d0d4e4", "#f2f4fa", "#f9fafd", "#ffffff"], mark: ["#1a4ad0", "#6aa8ff", "#d8ecff", "#ffffff"], glow: ["#6aa8ff", 14, .9], rim: ["#bfe0ff", .5, "all"],
      line: ["#1a1a2a", "#2a2a40", "#3e3e58"], lid: ["#16162a", "#262640", "#3a3a58"], ear: ["#b0242e", "#ff6a6a", "#ffc0c0"],
      pat: [{ t: "paint", r: ["#7a0a14", "#b0141f", "#e0303a", "#ff6a6a", "#ffb0b0"], op: .9, soft: 1, fuzz: 1 }, { t: "tips", to: 56, r: ["#7a0a14", "#b0141f", "#e0303a", "#ff6a6a", "#ffb0b0"], op: .7, soft: 3, fuzz: 3 }] }
  };
  /* ---------- the third wave: 12 more looks ---------- */
  var WHITE = SNOW, INK = ["#08070a", "#15131a", "#24212c", "#3a3644", "#5e5870"];
  // Peach Fuzz: a sun-ripened peach Sunny (rosy on top) and a plum Luna.
  L.peach = {
    sun: { fur: ["#a8462e", "#e07a56", "#ffa47a", "#ffc8a4", "#fff0e2"], ear: ["#c0505a", "#ff8a9a", "#ffc8d0"], blush: ["#ff5f78", .55],
      pat: [{ t: "glow", at: [96, 70, 190], stops: [[0, .9], [.55, .45], [1, 0]], r: ["#8a1a2a", "#d0405a", "#ff6a7a", "#ffa49a", "#ffe0d8"], op: .6, fuzz: 2 },
            { t: "muzzle", r: CREAM, op: .7, soft: 14, fuzz: 2 }] },
    moon: { fur: ["#3a1438", "#682a62", "#9a508e", "#c890bc", "#f4def0"], ear: ["#8a3a6a", "#e07aa8", "#ffc0dc"], mark: ["#a8462e", "#ff9a6a", "#ffd8c0", "#ffffff"],
      line: ["#1a0818", "#2e1030", "#4a1e48"], lid: ["#160616", "#2a0e2a", "#441c42"], blush: ["#ff7ab0", .4], glow: ["#ffb08a", 10, .5],
      pat: [{ t: "muzzle", r: ["#6a3a66", "#a87aa2", "#dcc0d6", "#efe0ec", "#fff8fc"], op: .55, soft: 14, fuzz: 2 }] }
  };
  // Hot Cocoa: a caramel Sunny with whipped-cream muzzle, and a chocolate Luna dotted with mini marshmallows.
  L.cocoa = {
    sun: { fur: ["#5a2a0c", "#a0602a", "#d29250", "#efc490", "#fff0dc"], ear: ["#a0504a", "#f09a8a", "#ffd0c4"],
      pat: [{ t: "muzzle", r: CREAM, op: .9, soft: 10, fuzz: 3 }] },
    moon: { fur: ["#1a0c06", "#36180c", "#5c3018", "#8a5434", "#d0a07a"], ear: ["#6a2a2a", "#d07a7a", "#ffc0b8"], mark: ["#2a1006", "#5a2e16", "#8a5434"],
      line: ["#0a0402", "#160a04", "#26140a"], lid: ["#080302", "#140904", "#24120a"], blush: ["#ff8a9a", .3], rim: ["#ffd8b8", .25, "top"],
      pat: [{ t: "drip", y: 50, r: [[0, "#8a6a58"], [.4, "#d8c2b0"], [.62, "#f4e8dc"], [.76, "#fbf4ec"], [.86, "#ffffff"], [.92, "#f0e2d4"], [1, "#ffffff"]], op: 1, soft: 2, fuzz: 0, smooth: 1 },
            { t: "muzzle", r: ["#7a5240", "#b8907a", "#e8d2c2", "#f6eae2", "#fffaf6"], op: .55, soft: 14, fuzz: 2 }],
      dots: [{ t: "mallow", n: 6, on: 0, c: ["#fffaf4", "#ffe4ec"], min: 9, max: 11, face: false, seed: 6, gap: 44 }] }
  };
  // Rainy Day: a marigold raincoat Sunny and a slate-blue Luna dotted with raindrops.
  L.rainy = {
    sun: { fur: ["#7a3400", "#c86a08", "#f29c20", "#ffc860", "#fff0c4"], iris: ["#04142a", "#0a3060", "#1a6ab0", "#5aa8e8", "#d0ecff"],
      pat: [{ t: "muzzle", r: CREAM, op: .6, soft: 14, fuzz: 2 }] },
    moon: { fur: ["#1e2c40", "#3a5070", "#5e7c9e", "#90aac6", "#d8e6f4"], ear: ["#4a5a8a", "#a8b8ea", "#e0e8ff"], mark: ["#3a6a9a", "#9ad0ff", "#e8f6ff", "#ffffff"],
      line: ["#0a1220", "#142034", "#22324c"], lid: ["#08101c", "#121c30", "#1e2e48"], glow: ["#bfe6ff", 8, .5],
      pat: [{ t: "muzzle", r: ["#5a6e88", "#98acc4", "#d4e0ec", "#eaf0f6", "#fafcff"], op: .5, soft: 14, fuzz: 2 }],
      gloss: .2, dots: [{ t: "drop", n: 8, c: ["#bfe6ff", "#d8f0ff"], min: 5, max: 6.4, seed: 12, gap: 40 }] }
  };
  // Moo Moo: a toffee cow Sunny with white patches and a black-and-white Holstein Luna, both with pink noses.
  L.cow = {
    sun: { fur: ["#4a2408", "#8a4e1e", "#ba7c42", "#deac74", "#fbe8cc"], nose: ["#a8405a", "#f08aa0", "#ffd0dc"],
      pat: [{ t: "blobs", at: { sun: [[282, 98, 62, 50, .5], [62, 270, 40, 34, -.3], [180, 60, 28, 18, 0]], moon: [] }, r: SNOW, op: .96, soft: 5, fuzz: 4 },
            { t: "muzzle", r: ["#a87078", "#e8b4b8", "#fadadc", "#fdeef0", "#ffffff"], op: .9, soft: 9, fuzz: 3 }] },
    moon: { fur: ["#7a808a", "#c2c8d0", "#eef0f2", "#f8f9fa", "#ffffff"], ear: INK, nose: ["#a8405a", "#f08aa0", "#ffd0dc"],
      line: ["#141418", "#24242c", "#3a3a44"], lid: ["#141418", "#24242c", "#3a3a44"], mark: ["#2a2a34", "#5a5a6a", "#a0a0b0"], blush: ["#ff9ab8", .45],
      pat: [{ t: "blobs", at: { moon: [[78, 100, 66, 56, -.5], [300, 236, 44, 60, .2], [200, 58, 30, 18, .2], [56, 300, 26, 20, 0]], sun: [] }, r: INK, op: .97, soft: 5, fuzz: 4 },
            { t: "muzzle", r: ["#a87078", "#e8b4b8", "#fadadc", "#fdeef0", "#ffffff"], op: .75, soft: 10, fuzz: 3, size: .85 }] }
  };
  // Ladybug: a red ladybird Sunny with black spots and a black pine-ladybird Luna with red ones.
  L.ladybug = {
    sun: { fur: ["#5a0606", "#a81812", "#e0362a", "#ff6e58", "#ffccc0"], ear: INK, gloss: .3,
      pat: [{ t: "blobs", at: { sun: [[112, 104, 22, 19, .2], [250, 104, 22, 19, -.2], [50, 176, 18, 22, .3], [312, 176, 18, 22, -.3], [40, 272, 17, 15, 0], [322, 272, 17, 15, 0], [180, 64, 14, 10, 0]], moon: [] }, r: INK, op: .97, soft: 2, fuzz: 2 },
            { t: "tips", to: 60, r: INK, op: .95, soft: 3, fuzz: 3 }] },
    moon: { fur: ["#060608", "#101016", "#1e1e28", "#34343e", "#62626e"], ear: ["#5a0a0a", "#c02018", "#ff6a5a"], rim: ["#ffffff", .28, "top"],
      line: ["#9a9aa8", "#cfcfda", "#eeeef4"], lid: ["#b8b8c8", "#dcdce6", "#f4f4f8"], mark: ["#7a0a08", "#e0302a", "#ff9a8a"], blush: ["#ff6a6a", .35], gloss: .25,
      pat: [{ t: "blobs", at: { moon: [[98, 120, 26, 22, .2], [264, 120, 26, 22, -.2], [52, 270, 22, 18, .3], [310, 270, 22, 18, -.3]], sun: [] }, r: ["#5a0606", "#a81812", "#e0362a", "#ff6e58", "#ffccc0"], op: .97, soft: 2, fuzz: 2 }] }
  };
  // Siamese Silk: a seal-point Sunny and a blue-point Luna, both with sapphire eyes.
  L.siamese = {
    sun: { fur: ["#6a4426", "#a87e58", "#d4ae84", "#ecd2b0", "#fff4e4"], iris: ["#04102a", "#0a2a70", "#1a5ad0", "#5aa0ff", "#d8ecff"], ear: ["#2a160a", "#4a2a18", "#6a4228"],
      pat: [{ t: "points", r: ["#1e0e06", "#3a2010", "#5a361e", "#7a5232", "#a07a58"], op: .9, soft: 8, fuzz: 2 },
            { t: "glow", at: [181, 252, 84], stops: [[0, .9], [.55, .55], [1, 0]], r: ["#1e0e06", "#3a2010", "#5a361e", "#7a5232", "#a07a58"], op: .7, fuzz: 2 }] },
    moon: { fur: ["#323c58", "#606e96", "#98a6c8", "#c6d0e6", "#f2f6fc"], ear: ["#2a3040", "#46506a", "#6a7690"], mark: ["#4a5a8a", "#a8bce8", "#ffffff"],
      line: ["#141a28", "#242c40", "#3a445e"], lid: ["#141a28", "#242c40", "#3a445e"],
      pat: [{ t: "points", r: ["#141a2a", "#262e46", "#3a4664", "#566284", "#8490b0"], op: .92, soft: 8, fuzz: 2 },
            { t: "glow", at: [182, 244, 84], stops: [[0, .9], [.55, .55], [1, 0]], r: ["#141a2a", "#262e46", "#3a4664", "#566284", "#8490b0"], op: .7, fuzz: 2 }] }
  };
  // Cotton Candy: spun-sugar swirls, pink with sky and lilac on Sunny, sky blue with pink on Luna.
  L.cotton = {
    sun: { fur: ["#a03a68", "#e070a0", "#ff98c2", "#ffc4de", "#fff0f8"], rim: ["#ffffff", .5, "all"], ear: ["#c04a7a", "#ff8ab8", "#ffd0e4"], blush: ["#ff6aa0", .45],
      pat: [{ t: "clouds", seed: 8, cells: 3, lo: .5, hi: .74, r: ["#3a6aa8", "#6aa8e8", "#a0d4ff", "#d0ecff", "#f4fbff"], op: .7, fuzz: 0 },
            { t: "clouds", seed: 19, cells: 4, lo: .6, hi: .82, r: ["#6a4ab8", "#a88aec", "#ccb8ff", "#e6dcff", "#faf6ff"], op: .55, fuzz: 0 }],
      dots: [{ t: "star", n: 9, c: ["#ffffff", "#fff0f8"], min: 1.4, max: 2.6, spark: .5, seed: 35 }] },
    moon: { fur: ["#2a5a9a", "#4e8ad0", "#7ab8f0", "#b0daff", "#ecf8ff"], rim: ["#ffffff", .5, "all"], mark: ["#c04a7a", "#ff9ac4", "#ffe4f0", "#ffffff"], glow: ["#ffc4e0", 10, .7],
      line: ["#0c1e3a", "#18325a", "#284a7a"], lid: ["#0a1a34", "#162e54", "#264674"], blush: ["#ff8ac0", .45],
      pat: [{ t: "clouds", seed: 4, cells: 3, lo: .5, hi: .74, r: ["#a8406e", "#e87aa8", "#ffa8cc", "#ffd0e4", "#fff4fa"], op: .7, fuzz: 0 },
            { t: "clouds", seed: 23, cells: 4, lo: .6, hi: .82, r: ["#6a4ab8", "#a88aec", "#ccb8ff", "#e6dcff", "#faf6ff"], op: .5, fuzz: 0 }],
      dots: [{ t: "star", n: 9, c: ["#ffffff", "#f0f8ff"], min: 1.4, max: 2.6, spark: .5, seed: 37 }] }
  };
  // Steampunk: polished copper Sunny and a gunmetal Luna weathered with verdigris, both riveted with brass.
  L.steam = {
    sun: { smooth: .75, fur: [[0, "#3a1404"], [.28, "#8a3a14"], [.48, "#d0703a"], [.6, "#ffc090"], [.7, "#c0602a"], [.84, "#f0a070"], [1, "#fff0e0"]],
      iris: ["#04140e", "#0a3a2a", "#1a7a5a", "#4ac8a0", "#c8fff0"], mark: ["#6a4a00", "#e8b440", "#fff0a8", "#ffffff"], gloss: .3,
      dots: [{ t: "star", n: 6, c: ["#fff0c0"], min: 1.2, max: 2, spark: .8, seed: 43 }] },
    moon: { smooth: .75, fur: [[0, "#14181e"], [.28, "#363e48"], [.48, "#66707c"], [.6, "#a8b2bc"], [.7, "#545e6a"], [.84, "#8a96a2"], [1, "#e8eef2"]],
      mark: ["#6a4a00", "#e8b440", "#fff0a8", "#ffffff"], glow: ["#ffd56b", 10, .6], line: ["#06080a", "#0e1216", "#1a2028"], lid: ["#06080a", "#0e1216", "#1a2028"], gloss: .25,
      pat: [{ t: "clouds", seed: 29, cells: 3, lo: .5, hi: .76, r: ["#0a3a32", "#1a7a68", "#3ab8a0", "#88e0cc", "#e0fff6"], op: .8, fuzz: 2 }] }
  };
  // Firefly Night: a honey-gold Sunny lit like a lantern, and a deep-forest Luna full of glowing fireflies.
  L.firefly = {
    sun: { fur: ["#6a3a06", "#b87414", "#eaa832", "#ffd270", "#fff4c8"], rim: ["#fff2a0", .6, "all"], mark: ["#a8a000", "#e8f05a", "#faffc0", "#ffffff"], glow: ["#e8ff7a", 12, .8],
      pat: [{ t: "glow", at: [180, 380, 260], stops: [[0, 1], [.6, .4], [1, 0]], r: ["#6a2a04", "#b85a10", "#f09028", "#ffc060", "#fff0c0"], op: .45, fuzz: 0 }],
      dots: [{ t: "star", n: 7, c: ["#f4ff9a", "#ffffff"], min: 1.4, max: 2.6, spark: .4, seed: 45 }] },
    moon: { fur: ["#041a14", "#0a3a2a", "#145a42", "#2a8a66", "#9ad8b8"], rim: ["#d8ff7a", .55, "all"], mark: ["#6a8a00", "#d8ff5a", "#f8ffc8", "#ffffff"], glow: ["#d8ff5a", 14, .9],
      line: ["#010a06", "#03140e", "#062218"], lid: ["#010806", "#03120c", "#061e16"],
      pat: [{ t: "clouds", seed: 31, cells: 3, lo: .5, hi: .78, r: ["#02100a", "#062418", "#0c3a28", "#1a5a40", "#4a8a70"], op: .6, fuzz: 2 }],
      dots: [{ t: "star", n: 14, c: ["#e8ff6a", "#f8ffb0", "#c8ff4a"], min: 1.4, max: 2.6, spark: .6, seed: 47 }] }
  };
  // Viking: a ginger Sunny with blue woad, and a frost-silver Luna whose rune mark glows ice blue.
  L.viking = {
    sun: { fur: ["#6a2406", "#b8521a", "#e8823a", "#ffb070", "#ffe4c4"], iris: ["#04142a", "#0a3060", "#1a6ab0", "#5aa8e8", "#d0ecff"], rim: ["#ffe0b8", .3, "all"],
      pat: [{ t: "muzzle", r: CREAM, op: .85, soft: 10, fuzz: 3 },
            { t: "paint", r: ["#04123a", "#0a2a6a", "#1a4aa8", "#3a74d8", "#7aa8f0"], op: .92, soft: 1, fuzz: 1, at: [[70, 226, 44, 218, 18, 204, 6], [72, 244, 46, 240, 20, 236, 5]] }] },
    moon: { fur: ["#3a4a5e", "#6a8098", "#a0b6cc", "#cfdeec", "#f6faff"], rim: ["#d8f0ff", .6, "all"], mark: ["#1a6ad0", "#6ac8ff", "#d8f4ff", "#ffffff"], glow: ["#6ac8ff", 14, .95],
      line: ["#0c1624", "#18263a", "#263a54"], lid: ["#0a1420", "#162436", "#24384e"], ear: ["#3a5a8a", "#8ab8e8", "#d8ecff"],
      pat: [{ t: "tips", to: 90, r: SNOW, op: .85, soft: 4, fuzz: 4 }, { t: "muzzle", r: SNOW, op: .7, soft: 12, fuzz: 3 }],
      dots: [{ t: "star", n: 10, c: ["#ffffff", "#d8f4ff"], min: 1.4, max: 2.6, spark: .6, seed: 51 }] }
  };
  // Wild Leopards: a golden leopard Sunny and a smoky snow-leopard Luna, both in rosettes.
  L.leopard = {
    sun: { fur: ["#6a3606", "#b87018", "#e8a43c", "#f8cc7c", "#fff2d4"], iris: ["#0a1a04", "#2a4a0a", "#6a8a1a", "#b8d04a", "#f0ffb0"], rim: ["#ffe7a3", .35, "all"],
      pat: [{ t: "rosettes", fill: true, seed: 9, n: 26, min: 11, max: 16, r: ["#3e1602", "#7a3006", "#a8500e", "#cc7420", "#eaa454"], op: .85, fuzz: 2 },
            { t: "rosettes", seed: 9, n: 26, min: 11, max: 16, spots: 10, r: ["#140802", "#2a160a", "#442814", "#64401e", "#8e6638"], op: .92, soft: 3, fuzz: 5 },
            { t: "muzzle", r: CREAM, op: .92, soft: 10, fuzz: 3, size: .9 }] },
    moon: { fur: ["#4a525e", "#8a94a2", "#c8d0d8", "#e8ecf0", "#ffffff"], rim: ["#e0f0ff", .4, "all"], line: ["#10141a", "#1e242c", "#30383f"], lid: ["#10141a", "#1e242c", "#30383f"],
      mark: ["#3a6a7a", "#9ad8e0", "#e8fcff", "#ffffff"], glow: ["#bff4ff", 10, .6],
      pat: [{ t: "rosettes", seed: 13, n: 26, min: 11, max: 17, spots: 12, r: ["#0e1014", "#22262e", "#383e48", "#545a64", "#7e848e"], op: .88, soft: 3, fuzz: 5 },
            { t: "muzzle", r: SNOW, op: .7, soft: 12, fuzz: 3 }] }
  };
  // Eclipse: Sunny blazes like the sun's corona; Luna is the moon passing in front, dark with a burning white-gold ring.
  L.eclipse = {
    sun: { fur: ["#4a0a00", "#9a2400", "#e05a08", "#ffa030", "#ffe8b0"], rim: ["#fff6c0", .95, "all"], mark: ["#ff8a00", "#ffe070", "#ffffff"], glow: ["#fff3a0", 18, 1],
      iris: ["#1a0600", "#6a2000", "#d06000", "#ffb02a", "#fff4b0"], ear: ["#c04a00", "#ffa030", "#ffe890"], gloss: .25,
      pat: [{ t: "flames", seed: 17, n: 11, h: 185, r: ["#e06000", "#ffa820", "#ffd860", "#fff4b8", "#ffffff"], op: .95, soft: 3, fuzz: 2, shift: .2 }],
      dots: [{ t: "star", n: 8, c: ["#ffffff", "#fff6c0"], min: 1.6, max: 3, spark: .7, seed: 53 }] },
    moon: { fur: ["#030308", "#0a0a16", "#16162a", "#2a2a46", "#5a5a86"], rim: ["#fff2c0", .98, "all"], mark: ["#c09020", "#ffe28a", "#fffbe8", "#ffffff"], glow: ["#ffe9a0", 16, 1],
      line: ["#a0a0c0", "#d0d0e6", "#f0f0fa"], lid: ["#c8c8e0", "#e6e6f4", "#ffffff"], ear: ["#1a1a30", "#3a3a5e", "#6a6a96"], nose: ["#5a4a7a", "#9a8ac0", "#d4c8f0"], blush: ["#b08aff", .3],
      pat: [{ t: "glow", at: [180, 200, 230], stops: [[0, 0], [.62, 0], [.88, .85], [1, 1]], r: ["#6a3000", "#c87a18", "#f6c050", "#ffe8a0", "#fffaea"], op: .8, fuzz: 2 }],
      dots: [{ t: "star", n: 18, c: ["#ffffff", "#fff3c9", "#e0e4ff"], min: 1.3, max: 2.8, spark: .35, seed: 55 }] }
  };
  /* ---------- more Legendary and Mythic looks ---------- */
  // Thunderstorm: an electric-yellow Sunny and a storm-cloud Luna, both struck with glowing lightning.
  L.storm = {
    sun: { fur: ["#6a4a00", "#c89a00", "#f4cc10", "#ffe866", "#fffbd0"], rim: ["#fff6a0", .7, "all"], iris: ["#041a3a", "#0a3a7a", "#1a7ae0", "#6ac0ff", "#e0f6ff"],
      mark: ["#1a6ad0", "#6ac8ff", "#e0f6ff", "#ffffff"], glow: ["#8ad8ff", 14, .9],
      pat: [{ t: "bolts", at: [[62, 150, 46, .3], [40, 262, 30, -.15]], r: ["#04123a", "#0a3a9a", "#1a6ae0", "#4aa0ff", "#bfe6ff"], op: .95, soft: 2, fuzz: 1 },
            { t: "muzzle", r: CREAM, op: .6, soft: 14, fuzz: 2 }],
      dots: [{ t: "star", n: 8, c: ["#ffffff", "#bfe6ff"], min: 1.4, max: 2.6, spark: .7, seed: 61 }] },
    moon: { fur: ["#1a2030", "#3a4460", "#66728e", "#9aa6c0", "#e0e8f6"], rim: ["#bfe6ff", .65, "all"], mark: ["#c89a00", "#ffe04a", "#fff8c0", "#ffffff"], glow: ["#ffe04a", 14, .95],
      line: ["#080c16", "#121a2a", "#1e2a40"], lid: ["#060a14", "#101828", "#1c283e"],
      pat: [{ t: "clouds", seed: 41, cells: 3, lo: .45, hi: .72, r: ["#2a3248", "#56627e", "#8e9ab4", "#c4cee0", "#f4f8ff"], op: .65, fuzz: 2 },
            { t: "bolts", at: [[62, 156, 46, .3], [40, 266, 30, -.15]], r: ["#8a6a00", "#f2c400", "#ffe866", "#fff8c0", "#ffffff"], op: .95, soft: 2, fuzz: 1, shift: .3 }],
      dots: [{ t: "drop", n: 5, c: ["#bfe6ff"], min: 3.6, max: 4.6, seed: 63, gap: 50 }] }
  };
  // Jade Dynasty: carved jade. Sunny is deep imperial green, Luna pale mutton-fat jade; both polished, veined and gold-marked.
  L.jade = {
    sun: { smooth: .7, fur: ["#0a3a24", "#14704a", "#2aa874", "#7ad8ac", "#e0fff0"], gloss: .4, mark: ["#8a5a00", "#f2c24a", "#fff0a8", "#ffffff"], glow: ["#ffe7a3", 10, .6],
      iris: ["#1a0a00", "#5a2a00", "#b06a00", "#f0b02a", "#fff0a0"], rim: ["#d8ffe8", .4, "all"],
      pat: [{ t: "clouds", seed: 71, cells: 4, lo: .55, hi: .8, r: ["#04261a", "#0a4a30", "#167050", "#3aa078", "#a8e8c8"], op: .6, fuzz: 0, smooth: 1 },
            { t: "clouds", seed: 73, cells: 3, lo: .62, hi: .85, r: ["#3a8a6a", "#7acaa0", "#c0f0d8", "#ecfff4", "#ffffff"], op: .5, fuzz: 0, smooth: 1 }] },
    moon: { smooth: .7, fur: ["#6a7a6a", "#b0c0aa", "#e4eedc", "#f4f8ee", "#ffffff"], gloss: .45, mark: ["#8a5a00", "#f2c24a", "#fff0a8", "#ffffff"], glow: ["#ffe7a3", 10, .6],
      line: ["#1a2a1e", "#2a3e2e", "#3e5642"], lid: ["#1a2a1e", "#2a3e2e", "#3e5642"], ear: ["#6a8a6a", "#a8d0a8", "#e0f4dc"],
      pat: [{ t: "clouds", seed: 75, cells: 4, lo: .56, hi: .8, r: ["#3a6a4a", "#6aa07a", "#a8d4b0", "#d8f0dc", "#f6fff6"], op: .5, fuzz: 0, smooth: 1 }] }
  };
  // Masquerade: velvet and gold. A champagne Sunny with ruby filigree and a midnight-violet Luna with gold filigree.
  L.masque = {
    sun: { fur: ["#6a3a1a", "#b8844a", "#e8c088", "#f8e0b8", "#fff8e8"], rim: ["#fff0c8", .45, "all"], gloss: .15, iris: ["#1a0410", "#5a0a2a", "#b0204a", "#f07a9a", "#ffe0ea"],
      pat: [{ t: "paint", r: ["#3a0410", "#6a0a20", "#a01830", "#d04050", "#ff8a8a"], op: .92, soft: 1, fuzz: 1, at: [[84, 214, 56, 186, 40, 150, 5], [86, 230, 60, 250, 40, 238, 3.4], [100, 170, 88, 140, 104, 118, 3]] },
            { t: "muzzle", r: CREAM, op: .55, soft: 14, fuzz: 2 }],
      dots: [{ t: "star", n: 8, c: ["#fff3c9", "#ffffff"], min: 1.4, max: 2.6, spark: .6, seed: 81 }] },
    moon: { fur: ["#12062a", "#2a1250", "#46247a", "#7a54b0", "#c8b0f0"], rim: ["#ffe7a3", .55, "all"], gloss: .2, mark: ["#8a5a00", "#f2c24a", "#fff0a8", "#ffffff"], glow: ["#ffd56b", 12, .8],
      line: ["#06020e", "#0e061c", "#1a0c30"], lid: ["#06020e", "#0e061c", "#1a0c30"],
      pat: [{ t: "paint", r: ["#6a4200", "#b8860a", "#f2b632", "#ffd86a", "#fff0b0"], op: .95, soft: 1, fuzz: 1, at: [[84, 216, 56, 188, 40, 152, 5], [86, 232, 60, 250, 40, 238, 3.4], [100, 170, 88, 140, 104, 118, 3]] }],
      dots: [{ t: "star", n: 12, c: ["#ffd56b", "#fff0a0"], min: 1.3, max: 2.4, spark: .5, seed: 83 }] }
  };
  // Unicorn: pastel and pearly. Sunny shifts peach to pink to gold; Luna is pearl white with a lilac-mint opal sheen.
  L.unicorn = {
    sun: { fur: ["#a8506a", "#f08aa8", "#ffb8cc", "#ffdce6", "#fff6fa"], rim: ["#ffffff", .65, "all"], gloss: .3, ear: ["#c04a8a", "#ff9ad0", "#ffd8ee"], iris: ["#1a0a30", "#4a1a8a", "#8a4ae0", "#c8a0ff", "#f4e8ff"],
      mark: ["#c87a10", "#ffd56a", "#fff6c8", "#ffffff"], glow: ["#ffffff", 12, .9],
      pat: [{ t: "grad", ramp: true, at: [40, 360, 320, 20], rs: [["#a8506a", "#f08aa8", "#ffb8cc", "#ffdce6", "#fff6fa"], ["#a8602a", "#f0a060", "#ffc89a", "#ffe4cc", "#fffaf4"],
              ["#8a6a10", "#e8c040", "#ffe080", "#fff0c0", "#fffcf0"], ["#5a40a8", "#a88ae8", "#d0bcff", "#ece4ff", "#fcfaff"]], op: .95, fuzz: 0 }],
      dots: [{ t: "star", n: 12, c: ["#ffffff", "#fff0f8", "#f0f8ff"], min: 1.6, max: 3, spark: .7, seed: 91 }] },
    moon: { fur: ["#8a86a0", "#cac6dc", "#f0eef8", "#f8f7fc", "#ffffff"], rim: ["#e8dcff", .7, "all"], gloss: .35, ear: ["#a86ac0", "#e0a8f0", "#f8e0ff"],
      mark: ["#8a6ac8", "#d8c8ff", "#ffffff"], glow: ["#e0d0ff", 14, 1], line: ["#2a2244", "#3e3460", "#564a7e"], lid: ["#2a2244", "#3e3460", "#564a7e"], blush: ["#ff9ad0", .45],
      pat: [{ t: "clouds", seed: 93, cells: 3, lo: .5, hi: .76, r: ["#6a4ab8", "#a88aec", "#d4c4ff", "#eee8ff", "#ffffff"], op: .8, fuzz: 0 },
            { t: "clouds", seed: 95, cells: 3, lo: .55, hi: .8, r: ["#2a8a7a", "#6ad0b8", "#b0f0e0", "#e0fff6", "#ffffff"], op: .7, fuzz: 0 },
            { t: "clouds", seed: 97, cells: 4, lo: .6, hi: .82, r: ["#b04a7a", "#f08ab8", "#ffc4dc", "#ffe8f2", "#ffffff"], op: .55, fuzz: 0 }],
      dots: [{ t: "star", n: 14, c: ["#ffffff", "#f0e8ff"], min: 1.6, max: 3, spark: .7, seed: 99 }] }
  };
  // Magma: Sunny is molten lava with a cooling crust; Luna is obsidian split by glowing violet-hot cracks.
  L.magma = {
    sun: { fur: ["#5a0800", "#c02a00", "#ff6a00", "#ffb030", "#fff0a0"], rim: ["#ffd24a", .9, "all"], mark: ["#ff8a00", "#fff0a0", "#ffffff"], glow: ["#fff1a0", 16, 1],
      iris: ["#1a0400", "#6a1a00", "#d05a00", "#ffb02a", "#fff4b0"], ear: ["#8a1a00", "#ff6a1a", "#ffc84a"],
      pat: [{ t: "clouds", seed: 101, cells: 4, lo: .52, hi: .66, r: ["#0a0402", "#1a0c06", "#2e180e", "#4a2a18", "#6a3e24"], op: .92, fuzz: 3 },
            { t: "caustics", seed: 103, cells: 5, lw: .5, r: ["#a02000", "#ff5a00", "#ff9a20", "#ffd060", "#fff0b0"], op: .7, fuzz: 2, shift: .2 },
            { t: "caustics", seed: 103, cells: 5, lw: .2, r: ["#ff8a00", "#ffd040", "#fff4b0", "#ffffff", "#ffffff"], op: 1, fuzz: 0, shift: .4 }],
      dots: [{ t: "star", n: 10, c: ["#ffd24a", "#fff0a0", "#ff8a2a"], min: 1.4, max: 2.8, spark: .4, seed: 105 }] },
    moon: { fur: ["#040308", "#0c0a14", "#1a1626", "#2e2840", "#5a4e78"], rim: ["#c86aff", .75, "all"], mark: ["#8a2ad0", "#e0a0ff", "#ffffff"], glow: ["#d08aff", 16, 1], gloss: .35,
      line: ["#a090c0", "#d0c4e8", "#f0eafa"], lid: ["#c8b8f0", "#e6dcfc", "#ffffff"], ear: ["#2a1a40", "#6a3aa0", "#b07ae0"], blush: ["#c86aff", .35],
      pat: [{ t: "caustics", seed: 107, cells: 5, lw: .5, r: ["#3a0670", "#7a1ac0", "#b050f0", "#d898ff", "#f4e0ff"], op: .65, fuzz: 2, shift: .2 },
            { t: "caustics", seed: 107, cells: 5, lw: .18, r: ["#a03ae0", "#e08aff", "#f8d8ff", "#ffffff", "#ffffff"], op: 1, fuzz: 0, shift: .4 }],
      dots: [{ t: "star", n: 12, c: ["#e0a0ff", "#ffffff", "#ff9ae0"], min: 1.4, max: 2.6, spark: .4, seed: 109 }] }
  };
  // Prism: holographic chrome. A silver Sunny washed with a rainbow, and a black-chrome Luna with neon cyan and magenta.
  L.prism = {
    sun: { smooth: .8, fur: [[0, "#3a3e4a"], [.28, "#7a8090"], [.48, "#c4cad6"], [.6, "#f8faff"], [.7, "#a8b0c0"], [.84, "#e4e8f0"], [1, "#ffffff"]], gloss: .35,
      iris: ["#04142a", "#0a3a7a", "#1a8ae0", "#7ae0ff", "#e8fcff"], mark: ["#c04a8a", "#ff9ad0", "#ffffff"], glow: ["#ffffff", 14, 1],
      pat: [{ t: "grad", ramp: true, at: [20, 60, 340, 320], rs: [["#4a1a6a", "#a050d0", "#e8a0ff", "#f8e0ff", "#ffffff"], ["#0a4a8a", "#2a90e0", "#8ad8ff", "#e0f6ff", "#ffffff"],
              ["#0a6a4a", "#2ac890", "#9af0c8", "#e0fff0", "#ffffff"], ["#8a6a00", "#e8c020", "#fff080", "#fffce0", "#ffffff"], ["#8a2a2a", "#f06a5a", "#ffb0a0", "#ffe8e0", "#ffffff"]], op: .55, fuzz: 0, smooth: 1 }],
      dots: [{ t: "star", n: 10, c: ["#ffffff"], min: 1.6, max: 3, spark: .9, seed: 111 }] },
    moon: { smooth: .8, fur: [[0, "#020206"], [.28, "#0c0c18"], [.48, "#22223a"], [.6, "#4a4a6e"], [.7, "#16162a"], [.84, "#3a3a5a"], [1, "#9a9ac0"]], gloss: .3,
      rim: ["#6af0ff", .7, "all"], mark: ["#00a8c8", "#6af0ff", "#e8ffff", "#ffffff"], glow: ["#6af0ff", 16, 1], line: ["#a0a0c8", "#d0d0ea", "#f4f4ff"], lid: ["#c0f4ff", "#e4fcff", "#ffffff"],
      pat: [{ t: "grad", ramp: true, at: [20, 60, 340, 320], rs: [["#300a40", "#8a1a9a", "#ff4ad0", "#ffa0e8", "#ffe8f8"], ["#002a40", "#00708a", "#00d8f0", "#8af8ff", "#e8ffff"],
              ["#200a50", "#5a2ac0", "#9a6aff", "#d0b8ff", "#f4eeff"]], op: .5, fuzz: 0, smooth: 1 }],
      dots: [{ t: "star", n: 14, c: ["#6af0ff", "#ff6ad8", "#ffffff"], min: 1.4, max: 2.8, spark: .6, seed: 113 }] }
  };
})(CatPaint.LOOKS);
