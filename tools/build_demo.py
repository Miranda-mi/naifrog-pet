#!/usr/bin/env python3
"""Bundle src/* + assets/* into one self-contained demo HTML (offline, double-click)."""
import base64
import json
import os
from io import BytesIO

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

ASSETS = ["angry", "tired", "side", "hype", "angry_head"]
TARGET_STILL_W = 620  # plenty for a 200px pet on retina


def data_uri_webp(path, max_w=None):
    im = Image.open(path).convert("RGBA")
    if max_w and im.width > max_w:
        im = im.resize((max_w, round(im.height * max_w / im.width)), Image.LANCZOS)
    buf = BytesIO()
    im.save(buf, "WEBP", quality=88, method=6)
    return "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode()


def main():
    html = open(os.path.join(ROOT, "src", "demo.html")).read()
    css = open(os.path.join(ROOT, "src", "demo.css")).read()
    petjs = open(os.path.join(ROOT, "src", "pet.js")).read()
    demojs = open(os.path.join(ROOT, "src", "demo.js")).read()

    assets = {"sheet": data_uri_webp(os.path.join(ROOT, "assets", "spritesheet.webp")),
              "typing": data_uri_webp(os.path.join(ROOT, "assets", "typing.webp")),
              "sleep": data_uri_webp(os.path.join(ROOT, "assets", "sleep.webp")),
              "angryTyping": data_uri_webp(os.path.join(ROOT, "assets", "typing_angry.webp")),
              "tiredTyping": data_uri_webp(os.path.join(ROOT, "assets", "typing_tired.webp")), "stills": {}}
    for name in ASSETS:
        key = "angryHead" if name == "angry_head" else name
        assets["stills"][key] = data_uri_webp(os.path.join(ROOT, "assets", f"{name}.png"), TARGET_STILL_W)

    out = (html
           .replace("__CSS__", css)
           .replace("__ASSETS__", json.dumps(assets))
           .replace("__PETJS__", petjs)
           .replace("__DEMOJS__", demojs))

    os.makedirs(os.path.join(ROOT, "demo"), exist_ok=True)
    path = os.path.join(ROOT, "demo", "奶蛙桌宠-演示.html")
    with open(path, "w") as f:
        f.write(out)
    print(path, round(os.path.getsize(path) / 1024 / 1024, 2), "MB")


if __name__ == "__main__":
    main()