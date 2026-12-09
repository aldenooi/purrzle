"""Builds the parts maps that src/paint.js uses to repaint Sunny and Luna for each look.

    python3 tools/cat-parts.py            # writes src/cat-sun-parts.webp and src/cat-moon-parts.webp
    python3 tools/cat-parts.py --check    # also writes parts-check-sun.png / parts-check-moon.png to look at

Run it again only if the cat pictures (src/cat-sun.webp, src/cat-moon.webp) change.

Each map is three 360x360 tiles side by side (1080x360, lossless WebP). Every channel is a soft 0..1 weight, rounded
to 16 steps so the file stays small:
  tile 1: R = inner ears        G = forehead mark (sun / moon)   B = eyeballs (Sunny) / closed eyes (Luna)
  tile 2: R = iris (Sunny only) G = nose                         B = blush
  tile 3: R = lines (mouth and whiskers)   G = closeness to the outline   B = the same, only where the outline faces up
The fur is everything else on the cat (the painter works it out), and tile 3's G and B drive the rim lights.
Needs numpy, scipy and Pillow.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC = os.path.join(ROOT, "src")
CHECK = "--check" in sys.argv
N = 360


def hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1); mn = rgb.min(-1); d = mx - mn + 1e-9
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    s = np.where(mx > 0, (mx - mn) / (mx + 1e-9), 0)
    return h, s, mx


def ramp(x, a, b):
    return np.clip((x - a) / (b - a), 0, 1)


def disk(cx, cy, r, feather=4):
    yy, xx = np.mgrid[0:N, 0:N]
    return np.clip((r - np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)) / feather + .5, 0, 1)


def ell(cx, cy, rx, ry, feather=4):
    yy, xx = np.mgrid[0:N, 0:N]
    d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    return np.clip((1 - d) * min(rx, ry) / feather + .5, 0, 1)


def poly(pts, feather=3):
    im = Image.new("L", (N * 4, N * 4), 0)
    ImageDraw.Draw(im).polygon([(x * 4, y * 4) for x, y in pts], fill=255)
    im = im.resize((N, N), Image.LANCZOS).filter(ImageFilter.GaussianBlur(feather / 2))
    return np.asarray(im).astype(float) / 255


def soft(mask, r=1.0):
    return ndi.gaussian_filter(mask.astype(float), r)


def pinkness(h, s, smin=.2):
    """1 for pinks and reds (within 12 degrees of red, fading out by 28) that are saturated enough."""
    dist = np.minimum(np.abs(h - 360), np.abs(h))
    return ramp(-dist, -28, -12) * ramp(s, smin, smin + .12)


def build(kind):
    im = np.asarray(Image.open(f"{SRC}/cat-{kind}.webp").convert("RGBA")).astype(float) / 255
    rgb, a = im[..., :3], im[..., 3]
    # The old fur mask (also used for the simple tint) tells fur from the painted details.
    fm = np.asarray(Image.open(f"{SRC}/cat-{kind}-mask.webp").convert("L").resize((N, N), Image.BICUBIC)).astype(float) / 255
    h, s, v = hsv(rgb)
    nonfur = 1 - np.clip(fm, 0, 1)
    if kind == "sun":
        earL = poly([(28, 22), (112, 78), (104, 120), (66, 150), (36, 150), (26, 90)], 6)
        earR = poly([(332, 22), (248, 78), (256, 120), (294, 150), (324, 150), (334, 90)], 6)
        ear = np.clip(earL + earR, 0, 1) * pinkness(h, s, .25)
        ear = soft(ndi.binary_opening(ndi.binary_fill_holes(ndi.binary_closing(ear > .4, iterations=2)), iterations=1), 1.0)
        # The sun emblem: golden and not fur; its shine spots are filled in.
        mark = disk(180, 116, 66, 6) * nonfur * ramp(h, 30, 36) * ramp(s, .25, .35) * ramp(a, .85, .98)
        mb = ndi.binary_fill_holes(ndi.binary_closing(mark > .35, iterations=2))
        mark = np.maximum(mark, soft(mb, .7) * disk(180, 116, 66, 6))
        eyes = np.clip(disk(115, 206, 40, 3) + disk(246, 206, 40, 3), 0, 1)
        iris = soft(eyes * ramp(h, 8, 14) * (1 - ramp(h, 40, 48)) * ramp(s, .45, .6) * ramp(v, .12, .22), .6)
        ball = np.maximum(soft(ndi.binary_fill_holes(eyes * (1 - fm) > .5) | (iris > .5), .6) * eyes, iris)
        nose = disk(181, 239, 17, 3) * pinkness(h, s, .12)
        nose = soft(np.maximum(nose, ndi.binary_fill_holes(nose > .3) * disk(181, 239, 17, 3)), .6)
        blush = soft((ell(86, 256, 30, 24, 8) + ell(274, 256, 30, 24, 8)) * pinkness(h, s, .2) > .3, 4.0)
        # Lines are thin and darker than what's around them (the whiskers are mid brown, so plain darkness misses them).
        vb = ndi.gaussian_filter(v * (a > .5) + .92 * (a <= .5), 5.0)
        dark = np.maximum(ramp(-v, -.52, -.36), ramp(vb - v, .04, .1)) * ramp(a, .5, .8)
        zone = np.clip(ell(181, 263, 50, 22, 4) + poly([(0, 228), (78, 228), (78, 302), (0, 302)], 3) + poly([(282, 228), (360, 228), (360, 302), (282, 302)], 3), 0, 1)
        lines = soft(dark * zone * (1 - eyes), .5)
    else:
        earL = poly([(26, 34), (110, 88), (104, 128), (70, 156), (34, 156), (24, 96)], 6)
        earR = poly([(334, 34), (250, 88), (256, 128), (290, 156), (326, 156), (336, 96)], 6)
        ear = np.clip(earL + earR, 0, 1) * pinkness(h, s, .2)
        ear = soft(ndi.binary_opening(ndi.binary_fill_holes(ndi.binary_closing(ear > .4, iterations=2)), iterations=1), 1.0)
        # The crescent: the one dark shape on the forehead.
        zone = disk(183, 106, 40, 5)
        mk = ndi.binary_opening(ndi.binary_fill_holes(ndi.binary_closing((v < .62) & (zone > .5), iterations=3)), iterations=1)
        lab, n = ndi.label(mk)
        if n > 1:
            mk = lab == (1 + int(np.argmax(ndi.sum(mk, lab, range(1, n + 1)))))
        mark = soft(mk, .8) * zone
        lidz = np.clip(ell(116, 210, 42, 22, 4) + ell(245, 210, 42, 22, 4), 0, 1)
        ball = soft(ndi.binary_fill_holes(ndi.binary_closing((v < .55) & (lidz > .5), iterations=2)), .6) * lidz
        iris = np.zeros_like(ear)
        nose = disk(182, 233, 17, 3) * pinkness(h, s, .12)
        nose = soft(np.maximum(nose, ndi.binary_fill_holes(nose > .3) * disk(182, 233, 17, 3)), .6)
        blush = soft((ell(86, 240, 30, 22, 8) + ell(278, 238, 30, 22, 8)) * pinkness(h, s, .12) > .3, 4.0)
        dark = ramp(-v, -.5, -.36) * ramp(a, .5, .8)
        zone = np.clip(ell(182, 253, 50, 20, 4) + poly([(0, 212), (72, 212), (72, 278), (0, 278)], 3) + poly([(288, 212), (360, 212), (360, 278), (288, 278)], 3), 0, 1)
        lines = soft(dark * zone * (1 - lidz), .5)
    # Rim light fields: closeness to the outline, and the same where the outline faces up.
    al = np.clip(a, 0, 1)
    ab = ndi.gaussian_filter(al, 5.0)
    edge = np.clip((1 - ab) * 2.4, 0, 1) * al
    gy, gx = np.gradient(ab)
    up = np.clip(gy / (np.sqrt(gx * gx + gy * gy) + 1e-6), 0, 1)
    q = lambda x: np.round(np.clip(x, 0, 1) * 15) / 15
    tiles = [np.stack([q(ear), q(mark), q(ball)], -1), np.stack([q(iris), q(nose), q(blush)], -1), np.stack([q(lines), q(edge), q(edge * up)], -1)]
    out = (np.concatenate(tiles, 1) * 255 + .5).astype(np.uint8)
    Image.fromarray(out).save(f"{SRC}/cat-{kind}-parts.webp", "WEBP", lossless=True, quality=100, method=6)
    if CHECK:
        base = Image.open(f"{SRC}/cat-{kind}.webp").convert("RGBA")
        bg = Image.new("RGBA", base.size, (255, 255, 255, 255)); bg.alpha_composite(base)
        b = np.asarray(bg.convert("RGB")).astype(float) / 255
        cols = [(ear, (1, 0, 1)), (mark, (0, 0, 1)), (ball, (0, .6, 1)), (iris, (1, 0, 0)), (nose, (1, .6, 0)), (blush, (1, .9, 0)), (lines, (0, 1, 1)), (edge, (0, .8, 0))]
        shots = [((b * (1 - .75 * m[..., None]) + np.array(c) * .75 * m[..., None]) * 255).astype(np.uint8) for m, c in cols]
        Image.fromarray(np.concatenate(shots, 1)).save(f"parts-check-{kind}.png")


for k in ("sun", "moon"):
    build(k)
print("wrote src/cat-sun-parts.webp and src/cat-moon-parts.webp")
