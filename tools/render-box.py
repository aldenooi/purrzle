# Renders the Mystery Box as two images, src/box-body.webp and src/box-lid.webp, with a small ray marcher
# (signed distance fields, soft shadows, ambient occlusion). The lid is its own image so the opening can throw it off.
#   python3 tools/render-box.py         (needs numpy and Pillow; takes about 30 seconds)
import math, pathlib, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = int(sys.argv[1]) if len(sys.argv) > 1 else 460   # final size in pixels (square)
SS = 2                                                  # supersampling
N = OUT * SS

def v3(x, y, z): return np.array([x, y, z], dtype=np.float32)
def norm(a): return a / np.linalg.norm(a, axis=-1, keepdims=True)
def length(p): return np.sqrt((p * p).sum(-1))

def sd_round_box(p, b, r):
    q = np.abs(p) - (b - r)
    return length(np.maximum(q, 0)) + np.minimum(q.max(-1), 0) - r

def rot_y(p, a):
    c, s = math.cos(a), math.sin(a)
    return np.stack([c * p[..., 0] + s * p[..., 2], p[..., 1], -s * p[..., 0] + c * p[..., 2]], -1)
def rot_z(p, a):
    c, s = math.cos(a), math.sin(a)
    return np.stack([c * p[..., 0] + s * p[..., 1], -s * p[..., 0] + c * p[..., 1], p[..., 2]], -1)
def rot_x(p, a):
    c, s = math.cos(a), math.sin(a)
    return np.stack([p[..., 0], c * p[..., 1] + s * p[..., 2], -s * p[..., 1] + c * p[..., 2]], -1)

def sd_rect2(qx, qy, bx, by, r):
    dx, dy = np.abs(qx) - (bx - r), np.abs(qy) - (by - r)
    return np.sqrt(np.maximum(dx, 0) ** 2 + np.maximum(dy, 0) ** 2) + np.minimum(np.maximum(dx, dy), 0) - r

# ---- the box ----
BH, BW = .50, .62          # body half height, half width
LH, LW = .13, .68          # lid half height, half width
LY = BH + LH - .04         # lid center
TOP = LY + LH              # top of the lid
RW = .095                  # ribbon half width
RT = .014                  # ribbon thickness

def body_outer(p): return sd_round_box(p, v3(BW, BH, BW), .07)
def body(p):
    inner = sd_round_box(p - v3(0, .1, 0), v3(BW - .05, BH, BW - .05), .05)
    return np.maximum(body_outer(p), -inner)
def body_ribbon(p):
    shell = np.abs(body_outer(p)) - RT
    band = np.minimum(np.abs(p[..., 0]) - RW, np.abs(p[..., 2]) - RW)
    return np.maximum(np.maximum(shell, band), p[..., 1] - (BH - .06))
def badge(p):
    # A round gold seal on the front, over the ribbon, with a question mark on it.
    q = p - v3(0, -.02, BW + .012)
    d2 = np.sqrt(q[..., 0] ** 2 + q[..., 1] ** 2) - .175
    return sd_rect2(d2, q[..., 2], 0, .03, .022) if False else np.maximum(d2, np.abs(q[..., 2]) - .028) - .012
def lid_box(p): return sd_round_box(p - v3(0, LY, 0), v3(LW, LH, LW), .06)
def lid_ribbon(p):
    q = p - v3(0, LY, 0)
    shell = np.abs(sd_round_box(q, v3(LW, LH, LW), .06)) - RT
    band = np.minimum(np.abs(q[..., 0]) - RW, np.abs(q[..., 2]) - RW)
    return np.maximum(np.maximum(shell, band), -q[..., 1] - (LH - .03))
CAM_YAW = math.atan2(2.25, 3.15)   # turns the bow and ears to face the camera
def bow(p):
    q = p - v3(0, TOP, .05)
    q = rot_y(q, -CAM_YAW)
    d = np.full(q.shape[:-1], 9.0, np.float32)
    for side in (-1, 1):
        # A loop: a wide, flat ribbon bent into an oval ring, standing up and leaning outward, pinched at the knot.
        l = q - v3(side * .22, .16, 0)
        l = rot_z(l, side * .5)
        l = rot_y(l, side * .35)
        R = .17
        ring = np.sqrt(l[..., 0] ** 2 * .62 + l[..., 1] ** 2) - R
        pinch = .11 - .05 * np.clip(1 - np.abs(l[..., 0] + side * .2) / .12, 0, 1)
        d = np.minimum(d, sd_rect2(ring, l[..., 2], .026, pinch, .02))
        # A tail falling over the lid toward the front.
        t = q - v3(side * .12, .03, .2)
        t = rot_y(t, side * -.55)
        t = rot_x(t, .15)
        d = np.minimum(d, sd_round_box(t, v3(.08, .016, .2), .014))
    knot = length((q - v3(0, .1, .02)) / v3(1.15, 1.0, .9)) - .095
    return np.minimum(d, knot)
def ear_space(p, side):
    # Ears sit on the back half of the lid, left and right, turned to the camera and tipped outward.
    q = p - v3(side * .5, TOP - .05, -.32)
    q = rot_y(q, -CAM_YAW + side * .3)
    return rot_z(q, side * .2)
def ears(p):
    d = np.full(p.shape[:-1], 9.0, np.float32)
    for side in (-1, 1):
        q = ear_space(p, side)
        # A plush cone, flattened front to back like a real cat ear, with a soft tip.
        h, w = .5, .21
        y = q[..., 1]
        r = w * (1 - np.clip(y / h, 0, 1)) + .02
        cone = (np.sqrt(q[..., 0] ** 2 + (q[..., 2] * 2.6) ** 2) - r) * .3
        d = np.minimum(d, np.maximum(np.maximum(cone, -y), y - h) - .02)
    return d

PARTS = {"body": [("body", body), ("bribbon", body_ribbon), ("badge", badge)],
         "lid": [("lid", lid_box), ("lribbon", lid_ribbon), ("bow", bow), ("ears", ears)]}

def scene(p, parts):
    d = None; ids = None
    for k, (name, f) in enumerate(parts):
        dk = f(p)
        if d is None: d, ids = dk, np.zeros(dk.shape, np.int32)
        else:
            m = dk < d; d = np.where(m, dk, d); ids = np.where(m, k, ids)
    return d, ids

# ---- camera ----
eye, at = v3(2.25, 1.75, 3.15), v3(0, .3, 0)
fwd = norm(at - eye); right = norm(np.cross(fwd, v3(0, 1, 0))); up = np.cross(right, fwd)
FOV = .335
ys, xs = np.mgrid[0:N, 0:N].astype(np.float32)
u = (xs + .5) / N * 2 - 1; vv = 1 - (ys + .5) / N * 2
dirs = norm(fwd + FOV * (u[..., None] * right + vv[..., None] * up)).reshape(-1, 3)

def march(ro, rd, parts, maxd=8.0, steps=260):
    t = np.zeros(len(rd), np.float32); hit = np.zeros(len(rd), bool); alive = np.ones(len(rd), bool)
    for _ in range(steps):
        idx = np.nonzero(alive)[0]
        if not len(idx): break
        p = ro[idx] + rd[idx] * t[idx, None] if ro.ndim > 1 else ro + rd[idx] * t[idx, None]
        d, _ = scene(p, parts)
        t[idx] += d * .9
        h = d < 4e-4; hit[idx[h]] = True
        alive[idx[h | (t[idx] > maxd)]] = False
    return t, hit

def calc_normal(p, parts):
    e = 6e-4; n = np.zeros_like(p)
    for i in range(3):
        o = np.zeros(3, np.float32); o[i] = e
        n[:, i] = scene(p + o, parts)[0] - scene(p - o, parts)[0]
    return norm(n)

def soft_shadow(p, l, parts, k=10.0):
    res = np.ones(len(p), np.float32); t = np.full(len(p), .02, np.float32)
    for _ in range(48):
        d, _ = scene(p + l * t[:, None], parts)
        res = np.minimum(res, np.clip(k * d / t, 0, 1)); t += np.clip(d, .01, .12)
    return res ** 1.4

def ao(p, n, parts):
    occ = np.zeros(len(p), np.float32); w = 1.0
    for i in range(1, 6):
        h = .03 * i
        d, _ = scene(p + n * h, parts)
        occ += (h - d) * w; w *= .7
    return np.clip(1 - 2.2 * occ, 0, 1)

# ---- decals: paw prints on the paper, a question mark on the seal ----
def paw_pattern(p, n):
    an = np.abs(n); ax = an.argmax(-1)
    uu = np.where(ax == 0, p[:, 2], p[:, 0]); vv2 = np.where(ax == 1, p[:, 2], p[:, 1])
    cu, cv = uu / .3, vv2 / .3
    row = np.floor(cv); cu = cu + .5 * (row % 2)
    fu, fv = cu - np.floor(cu) - .5, cv - np.floor(cv) - .5
    pad = (fu / .17) ** 2 + ((fv + .06) / .13) ** 2 < 1
    toes = np.zeros_like(pad)
    for tx, ty in ((-.16, .1), (-.06, .18), (.06, .18), (.16, .1)):
        toes |= (fu - tx) ** 2 + (fv - ty) ** 2 < .045 ** 2
    return (pad | toes).astype(np.float32)

QM = 256
qimg = Image.new("L", (QM, QM), 0); dr = ImageDraw.Draw(qimg)
try: font = ImageFont.truetype(str(ROOT / "src/luckiestguy-latin.woff2"), 230)
except Exception: font = ImageFont.load_default()
dr.text((QM / 2, QM / 2 + 10), "?", fill=255, font=font, anchor="mm")
QARR = np.asarray(qimg, np.float32) / 255
def qmark(p):
    x = (p[:, 0] / .3 + .5) * QM; y = (.5 - (p[:, 1] + .02) / .3) * QM
    xi = np.clip(x.astype(int), 0, QM - 1); yi = np.clip(y.astype(int), 0, QM - 1)
    inside = (x >= 0) & (x < QM) & (y >= 0) & (y < QM)
    return np.where(inside, QARR[yi, xi], 0)

def ear_inner(p):
    out = np.zeros(len(p), np.float32)
    for side in (-1, 1):
        q = ear_space(p, side)
        y = q[:, 1]; half = .12 * (1 - np.clip((y - .05) / .38, 0, 1))
        m = (np.abs(q[:, 0]) < half) & (y > .04) & (q[:, 2] > .02)
        out = np.maximum(out, m.astype(np.float32))
    return out

def srgb(c): return np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
def lin(c): return srgb(c) ** 2.2

KEY = norm(v3(-.55, .9, .55)); FILL = norm(v3(.9, .3, .2)); RIM = norm(v3(.2, .5, -1))

def shade(name, p, n, rd, parts, shadow_parts):
    m = len(p)
    base = np.zeros((m, 3), np.float32); spec_k = np.zeros(m, np.float32); rough = np.full(m, 24.0, np.float32)
    _, ids = scene(p, parts)
    names = [k for k, _ in parts]
    pink, pink2 = lin("#ff78a8"), lin("#ffaacb")
    gold, gold2 = lin("#ffc93a"), lin("#e8961a")
    for k, nm in enumerate(names):
        s = ids == k
        if not s.any(): continue
        if nm in ("body", "lid"):
            pat = paw_pattern(p[s], n[s]) * .55
            # The inside of the box is a deeper pink, lit by whatever comes out of it (the game adds the glow).
            inside = (p[s][:, 1] > BH - .2) & (np.abs(p[s][:, 0]) < BW - .03) & (np.abs(p[s][:, 2]) < BW - .03) if nm == "body" else np.zeros(s.sum(), bool)
            c = pink[None] * (1 - pat[:, None]) + pink2[None] * pat[:, None]
            c = np.where(inside[:, None], lin("#c94f86")[None], c)
            base[s] = c; spec_k[s] = .32; rough[s] = 28
        elif nm in ("bribbon", "lribbon", "bow"):
            # Satin ribbon: a darker hem along each edge and a fine sheen stripe down the middle.
            c = np.tile(gold, (s.sum(), 1))
            if nm != "bow":
                q = p[s] - (v3(0, LY, 0) if nm == "lribbon" else 0)
                e = np.minimum(np.where(np.abs(q[:, 0]) < RW, RW - np.abs(q[:, 0]), 9), np.where(np.abs(q[:, 2]) < RW, RW - np.abs(q[:, 2]), 9))
                c = np.where((e < .014)[:, None], gold2[None], c)
                c = np.where(((e > .028) & (e < .036))[:, None], lin("#ffe590")[None], c)
            base[s] = c; spec_k[s] = .9; rough[s] = 60
        elif nm == "badge":
            q = qmark(p[s]); front = n[s][:, 2] > .6
            c = gold2[None] * np.ones((s.sum(), 1)) * 1.05
            c = np.where((q[:, None] > .5) & front[:, None], lin("#fff8e0")[None], c)
            r = np.sqrt(p[s][:, 0] ** 2 + (p[s][:, 1] + .02) ** 2)
            c = np.where(((r > .138) & (r < .152) & front)[:, None], lin("#ffd76a")[None], c)
            base[s] = c; spec_k[s] = 1.0; rough[s] = 80
        elif nm == "ears":
            inn = ear_inner(p[s])
            base[s] = np.where(inn[:, None] > .5, lin("#ffd3e2")[None], lin("#ff7fab")[None]); spec_k[s] = .15; rough[s] = 14
    sh = soft_shadow(p + n * .004, KEY, shadow_parts)
    occ = ao(p, n, shadow_parts)
    dk = np.clip((n * KEY).sum(-1), 0, 1); wrap = np.clip(((n * KEY).sum(-1) + .35) / 1.35, 0, 1)
    df = np.clip((n * FILL).sum(-1), 0, 1); sky = .5 + .5 * n[:, 1]
    fres = (1 - np.clip(-(n * rd).sum(-1), 0, 1)) ** 4
    h = norm(KEY - rd); sp = np.clip((n * h).sum(-1), 0, 1) ** rough * spec_k * sh
    h2 = norm(RIM - rd); rim = np.clip((n * RIM).sum(-1), 0, 1) * fres
    col = base * (lin("#fff3e6") * (2.6 * dk * sh + .3 * wrap * (1 - dk))[:, None]
                  + lin("#c7d6ff") * (.45 * df)[:, None]
                  + lin("#ffe4f0") * (.34 * sky * occ)[:, None]) * (.55 + .45 * occ)[:, None]
    col += (sp * 1.6)[:, None] + (rim * .8)[:, None] * lin("#ffe9f2")
    col += (np.clip((n * h2).sum(-1), 0, 1) ** 30 * .25 * spec_k)[:, None]
    return col

def render(which):
    parts = PARTS[which]
    shadow_parts = PARTS["body"] + PARTS["lid"] if which == "lid" else PARTS["body"]
    t, hit = march(eye, dirs, parts)
    img = np.zeros((N * N, 3), np.float32); alpha = hit.astype(np.float32)
    idx = np.nonzero(hit)[0]
    for a in range(0, len(idx), 200000):
        sl = idx[a:a + 200000]
        p = eye + dirs[sl] * t[sl, None]; n = calc_normal(p, parts)
        img[sl] = shade(which, p, n, dirs[sl], parts, shadow_parts)
    # Filmic-ish tone map, back to sRGB.
    img = img / (1 + img * .35); img = np.clip(img, 0, 1) ** (1 / 2.2)
    rgba = np.concatenate([img, alpha[:, None]], -1).reshape(N, N, 4)
    im = Image.fromarray((rgba * 255).astype(np.uint8), "RGBA")
    # Premultiply-safe downsample.
    a = np.asarray(im, np.float32) / 255; pm = a[..., :3] * a[..., 3:]
    pmi = Image.fromarray((np.concatenate([pm, a[..., 3:]], -1) * 255).astype(np.uint8), "RGBA").resize((OUT, OUT), Image.LANCZOS)
    b = np.asarray(pmi, np.float32) / 255; al = b[..., 3:]
    rgb = np.where(al > 0, b[..., :3] / np.maximum(al, 1e-4), 0)
    return Image.fromarray((np.clip(np.concatenate([rgb, al], -1), 0, 1) * 255).astype(np.uint8), "RGBA")

if __name__ == "__main__":
    out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "src"
    for which in ("body", "lid"):
        im = render(which)
        im.save(out / f"box-{which}.webp", "WEBP", quality=88, method=6)
        print(which, "done")
