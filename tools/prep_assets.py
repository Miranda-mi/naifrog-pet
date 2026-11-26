#!/usr/bin/env python3
"""Prepare Nai Frog assets: cut out the 4 stills, trim, normalise height.

Pipeline per still:
  1. flood-fill near-white background from the border (tolerates soft shadows)
  2. despeckle bright watermark text (replace pixels much brighter than the
     local median -- toes/markings are darker, so they survive)
  3. clear leftover pure-white islands below the waist (gap between legs)
  4. trim + normalise height

Run:  python3 tools/prep_assets.py
Out:  assets/{tired,angry,side,hype}.png + assets/meta.json
"""
import json
import os
from collections import deque

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG_DIR = "/Users/smr/.qoder-cn/tmp/-Users-smr-Documents-Qoder-2026-11-24-0b581cb4/images/0b581cb4-c030-4c08-8784-6d99ce733032"
SRC = {
    "tired": f"{IMG_DIR}/0fe36b8b-0ee2-41d3-86cb-c5a13c48cd72.png",
    "angry": f"{IMG_DIR}/3e0c5d86-1222-40cc-ac7b-8c5ee95d4fc4.jpeg",
    "side": f"{IMG_DIR}/2dd9c62a-c634-4d11-8279-5d9325ccb98a.jpeg",
    "hype": f"{IMG_DIR}/4d0c9999-3db6-420f-8cdd-cf8347d50772.jpeg",
}
TARGET_H = 1000  # canonical character height in px


def cutout(im: Image.Image, tol: int = 62) -> Image.Image:
    """Flood-fill near-white background (and soft shadow) from the border."""
    im = im.convert("RGB")
    w, h = im.size
    px = im.load()
    bg = Image.new("L", (w, h), 0)
    mpx = bg.load()
    q = deque()
    for x in range(w):
        q.append((x, 0))
        q.append((x, h - 1))
    for y in range(h):
        q.append((0, y))
        q.append((w - 1, y))
    seen = bytearray(w * h)
    while q:
        x, y = q.popleft()
        if x < 0 or y < 0 or x >= w or y >= h:
            continue
        i = y * w + x
        if seen[i]:
            continue
        r, g, b = px[x, y]
        mx, mn = max(r, g, b), min(r, g, b)
        # near-white background + its soft grey shadow (not the cream belly,
        # which is more saturated than this)
        if (mx - mn) <= 28 and (r + g + b) / 3 >= 175:
            seen[i] = 1
            mpx[x, y] = 255
            q.extend(((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))
    bg = bg.filter(ImageFilter.GaussianBlur(1.2))
    out = im.convert("RGBA")
    out.putalpha(Image.eval(bg, lambda v: 255 - v))
    return out


def despeckle_light(im: Image.Image, thresh: int = 26, radius: int = 9) -> Image.Image:
    """Kill bright watermark text: pixels far brighter than the local median."""
    a = np.array(im).astype(np.int16)
    med = np.array(im.filter(ImageFilter.MedianFilter(radius))).astype(np.int16)
    lum = a[..., :3].mean(axis=2)
    mlum = med[..., :3].mean(axis=2)
    mask = (lum - mlum > thresh) & (a[..., 3] > 24)
    out = a.copy()
    out[mask] = med[mask]
    return Image.fromarray(out.astype(np.uint8))


def clear_white_islands(im: Image.Image) -> Image.Image:
    a = np.array(im).astype(np.int16)
    h = a.shape[0]
    r, g, b, al = (a[..., i] for i in range(4))
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    white = (r >= 250) & (g >= 250) & (b >= 250) & (sat <= 8)
    white[: int(h * 0.5)] = False
    a[..., 3] = np.where(white, 0, a[..., 3])
    return Image.fromarray(a.astype(np.uint8))


def trim(im: Image.Image) -> Image.Image:
    bbox = im.split()[3].getbbox()
    return im.crop(bbox) if bbox else im


def normalise(im: Image.Image, h: int = TARGET_H) -> Image.Image:
    w = round(im.width * h / im.height)
    return im.resize((w, h), Image.LANCZOS)


def main():
    os.makedirs(os.path.join(ROOT, "assets"), exist_ok=True)
    meta = {}
    for name, path in SRC.items():
        im = Image.open(path)
        if im.mode == "RGBA" and im.split()[3].getextrema()[0] < 8:
            cut = im
        else:
            cut = cutout(im)
        cut = despeckle_light(cut)
        cut = clear_white_islands(cut)
        cut = trim(cut)
        cut = normalise(cut)
        out = os.path.join(ROOT, "assets", f"{name}.png")
        cut.save(out, optimize=True)
        meta[name] = {"file": f"{name}.png", "w": cut.width, "h": cut.height}
        print(name, cut.size)

    sheet = Image.open(os.path.join(ROOT, "assets", "spritesheet.webp")).convert("RGBA")
    cw, ch = sheet.width // 8, sheet.height // 11
    rows = []
    for r in range(11):
        used = 0
        for c in range(8):
            box = (c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)
            bb = sheet.crop(box).split()[3].getbbox()
            if bb and (bb[2] - bb[0]) > 20:
                used += 1
        rows.append(used)
    meta["sheet"] = {
        "w": sheet.width,
        "h": sheet.height,
        "cols": 8,
        "rows": 11,
        "frameW": cw,
        "frameH": ch,
        "framesPerRow": rows,
    }
    with open(os.path.join(ROOT, "assets", "meta.json"), "w") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    print(rows)


if __name__ == "__main__":
    main()