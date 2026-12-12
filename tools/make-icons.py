"""Writes every app icon from the three master pictures in design/ (1024x1024):
    app-icon-swirl.png        the whole icon (web, iOS, store)
    app-icon-swirl-bg.png     the day & night swirl alone (Android adaptive background)
    app-icon-swirl-cats.png   Sunny and Luna alone, transparent (Android adaptive foreground)

    python3 tools/make-icons.py

Needs Pillow. The masters are drawn in the design thread from the game's own cat pictures.
"""
import base64, io, pathlib
from PIL import Image, ImageDraw

root = pathlib.Path(__file__).resolve().parent.parent
full = Image.open(root / "design/app-icon-swirl.png").convert("RGB")
bg = Image.open(root / "design/app-icon-swirl-bg.png").convert("RGB")
cats = Image.open(root / "design/app-icon-swirl-cats.png").convert("RGBA")


def sized(im, n):
    return im.resize((n, n), Image.LANCZOS)


def masked(im, n, shape):
    """The icon cut to a rounded square or a circle, drawn 4x and scaled down for smooth edges."""
    big = Image.new("L", (n * 4, n * 4), 0)
    d = ImageDraw.Draw(big)
    if shape == "circle":
        d.ellipse((0, 0, n * 4 - 1, n * 4 - 1), fill=255)
    else:
        d.rounded_rectangle((0, 0, n * 4 - 1, n * 4 - 1), radius=int(n * 4 * .18), fill=255)
    out = sized(im, n).convert("RGBA")
    out.putalpha(big.resize((n, n), Image.LANCZOS))
    return out


def save(im, rel):
    p = root / rel
    im.save(p, optimize=True)
    print(rel, im.size)


# Web: the page favicon (an SVG holding a small PNG), the home-screen icons and the PWA manifest icons.
for rel, n in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)]:
    save(sized(full, n), rel)
buf = io.BytesIO()
sized(full, 256).save(buf, "PNG", optimize=True)
svg = ('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 256 256">'
       '<defs><clipPath id="r"><rect width="256" height="256" rx="56"/></clipPath></defs>'
       '<image clip-path="url(#r)" width="256" height="256" xlink:href="data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode() + '"/></svg>')
(root / "icon.svg").write_text(svg)
print("icon.svg")

# iOS: one 1024 picture, square and opaque (iOS rounds the corners itself).
save(full, "mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png")

# Android: legacy icons (rounded square and circle) and the adaptive icon's two layers (108dp, the middle 66dp always shows).
res = root / "mobile/android/app/src/main/res"
for dens, legacy, layer in [("mdpi", 48, 108), ("hdpi", 72, 162), ("xhdpi", 96, 216), ("xxhdpi", 144, 324), ("xxxhdpi", 192, 432)]:
    save(masked(full, legacy, "square"), f"mobile/android/app/src/main/res/mipmap-{dens}/ic_launcher.png")
    save(masked(full, legacy, "circle"), f"mobile/android/app/src/main/res/mipmap-{dens}/ic_launcher_round.png")
    save(sized(bg, layer), f"mobile/android/app/src/main/res/mipmap-{dens}/ic_launcher_background.png")
    # The cats shrink to fit inside the safe circle that every launcher's mask keeps.
    fg = Image.new("RGBA", (layer, layer), (0, 0, 0, 0))
    k = int(layer * .70)
    fg.alpha_composite(sized(cats, k), ((layer - k) // 2, (layer - k) // 2))
    save(fg, f"mobile/android/app/src/main/res/mipmap-{dens}/ic_launcher_foreground.png")
