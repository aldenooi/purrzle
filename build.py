# Builds artifact.html (Claude preview fragment) and index.html (installable PWA) from src/.
import pathlib, base64
root = pathlib.Path(__file__).parent
game = (root / "src/game.html").read_text().replace("/*CORE*/", (root / "src/core.js").read_text()).replace("/*STATE*/", (root / "src/state.js").read_text()).replace("/*BOXES*/", (root / "src/boxes.js").read_text())
# The cat painter (repaints the two cats for each look) and its parts maps (tools/cat-parts.py).
game = game.replace("/*PAINT*/", (root / "src/paint.js").read_text())
# The two cat pieces are painted images, inlined so the game stays one offline file.
for kind in ("sun", "moon"):
    game = game.replace("/*CAT_" + kind.upper() + "*/", "data:image/webp;base64," + base64.b64encode((root / f"src/cat-{kind}.webp").read_bytes()).decode())
    game = game.replace("/*CAT_" + kind.upper() + "_MASK*/", "data:image/webp;base64," + base64.b64encode((root / f"src/cat-{kind}-mask.webp").read_bytes()).decode())
    game = game.replace("/*CAT_" + kind.upper() + "_PARTS*/", "data:image/webp;base64," + base64.b64encode((root / f"src/cat-{kind}-parts.webp").read_bytes()).decode())
# The Mystery Box pictures (tools/render-box.py), inlined the same way.
for part in ("body", "lid"):
    game = game.replace("/*BOX_" + part.upper() + "*/", "data:image/webp;base64," + base64.b64encode((root / f"src/box-{part}.webp").read_bytes()).decode())
# The recorded sounds (the bubble pop for placing a cat, the pop for Settings), inlined the same way.
for kind in ("place", "pop"):
    game = game.replace("/*" + kind.upper() + "*/", "data:audio/mpeg;base64," + base64.b64encode((root / f"src/{kind}.mp3").read_bytes()).decode())
# Bundle the font so the app works offline and does not wait on Google Fonts.
import base64
# The fonts are cut down to the characters and weights the game uses (tools/subset-fonts.py).
font = base64.b64encode((root / "src/grandstander-subset.woff2").read_bytes()).decode()
face = ('<style>@font-face { font-family: "Grandstander"; font-style: normal; font-weight: 400 800; font-display: swap; '
        'src: url(data:font/woff2;base64,' + font + ') format("woff2"); }\n'
        # Luckiest Guy for the logo, screen titles and big buttons.
        '@font-face { font-family: "Luckiest Guy"; font-style: normal; font-weight: 400; font-display: swap; '
        'src: url(data:font/woff2;base64,' + base64.b64encode((root / "src/luckiestguy-subset.woff2").read_bytes()).decode() + ') format("woff2"); }</style>')
gfonts = [l for l in game.splitlines() if "fonts.googleapis.com" in l or "fonts.gstatic.com" in l]
for l in gfonts: game = game.replace(l + "\n", "")
game = game.replace("<style>", face + "\n<style>", 1)

# Smaller download: drop CSS comments and spacing, and the comment lines and indentation in the scripts.
# Only whole-line // comments are removed, so nothing inside a string can be touched.
import re
def squeeze_css(css):
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    css = re.sub(r"\s+", " ", css)
    return re.sub(r" ?([{};>]) ?", r"\1", css).replace(";}", "}").strip()
def squeeze_js(js):
    out = []
    for line in js.split("\n"):
        t = line.strip()
        if not t or t.startswith("//"): continue
        out.append(t)
    return "\n".join(out)
game = re.sub(r"<style>(.*?)</style>", lambda m: "<style>" + squeeze_css(m.group(1)) + "</style>", game, flags=re.S)
game = re.sub(r"<script>(.*?)</script>", lambda m: "<script>\n" + squeeze_js(m.group(1)) + "\n</script>", game, flags=re.S)
game = re.sub(r"\n\s*<!--.*?-->", "", game)
game = re.sub(r"\n[ \t]+<", "\n<", game)
(root / "artifact.html").write_text('<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n' + game)
head = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#f5a35b">
<meta name="apple-mobile-web-app-capable" content="yes">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon.svg">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
</head>
<body>
"""
tail = """
<script>
if ("serviceWorker" in navigator) {
  // When an update replaces an older worker, reload once so the new version shows straight away.
  var hadWorker = !!navigator.serviceWorker.controller, reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", function () { if (hadWorker && !reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register("sw.js").catch(function () {});
}
</script>
</body>
</html>
"""
(root / "index.html").write_text(head + game + tail)

# Keep the mobile app's web bundle in step with the PWA.
import shutil
for f in ["manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png"]:
    shutil.copy(root / f, root / "mobile/www" / f)
shutil.copy(root / "mobile/sw-app.js", root / "mobile/www/sw.js")
# The app also loads Capacitor's bridge, which the game uses for ads, reminders and sharing.
core = root / "mobile/node_modules/@capacitor/core/dist/capacitor.js"
if core.exists(): shutil.copy(core, root / "mobile/www/capacitor.js")
# No offline worker in the app: its files are already on the phone.
# The phone app never runs on CrazyGames, so its copy of the game has the portal switch fixed off
# and no mention of their SDK: App Review sees one code path, the one every player gets.
app_game = game.replace("var CG = window.CrazyGames && window.CrazyGames.SDK, PORTAL = !!CG;", "var CG = null, PORTAL = false;")
assert app_game != game and "CrazyGames" not in app_game, "portal switch not found in the game script"
(root / "mobile/www/index.html").write_text(head.replace("<body>\n", '<body>\n<script src="capacitor.js"></script>\n') + app_game + "\n</body>\n</html>\n")

# CrazyGames build: one file with their SDK (which runs the ads there) and no offline worker.
# Zip the crazygames folder and upload it at developer.crazygames.com.
cg = root / "crazygames"; cg.mkdir(exist_ok=True)
cg_head = head.replace('<link rel="manifest" href="manifest.webmanifest">\n', "").replace('<link rel="icon" href="icon.svg">\n', "").replace('<link rel="apple-touch-icon" href="apple-touch-icon.png">\n', "")
cg_head = cg_head.replace("</head>", '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>\n</head>')
(cg / "index.html").write_text(cg_head + game + "\n</body>\n</html>\n")
