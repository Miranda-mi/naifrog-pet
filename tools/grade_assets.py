#!/usr/bin/env python3
"""Grade every non-idle asset to the idle frame's colour (mean/std + dark-preserving blend)."""
import os
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "assets")
sheet = Image.open(os.path.join(A, "spritesheet.webp")).convert("RGBA")
idle = sheet.crop((0, 0, 192, 208))


def ref_stats(im):
    a = np.array(im)
    m = a[..., 3] > 200
    px = a[..., :3][m].astype(float)
    return px.mean(axis=0), px.std(axis=0) + 1e-6


MU0, SD0 = ref_stats(idle)


def grade(im):
    a = np.array(im).astype(float)
    m = a[..., 3] > 200
    px = a[..., :3][m]
    mu = px.mean(axis=0)
    sd = px.std(axis=0) + 1e-6
    g = np.clip((a[..., :3] - mu) * (SD0 / sd) + MU0, 0, 255)
    luma = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    w = np.clip((luma - 50) / 60, 0, 1)[..., None]
    out = a.copy()
    out[..., :3] = a[..., :3] * (1 - w) + g * w
    return Image.fromarray(out.astype(np.uint8), "RGBA")


def grade_sheet(path, frame_w=192, frame_h=208):
    im = Image.open(path).convert("RGBA")
    n = im.width // frame_w
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    for i in range(n):
        f = grade(im.crop((i * frame_w, 0, (i + 1) * frame_w, frame_h)))
        out.alpha_composite(f, (i * frame_w, 0))
    out.save(path, "WEBP", quality=92, method=6)
    return n


for name in ["typing.webp", "sleep.webp"]:
    print(name, grade_sheet(os.path.join(A, name)))

for name in ["tired.png", "side.png", "hype.png", "angry.png", "angry_head.png"]:
    im = Image.open(os.path.join(A, name)).convert("RGBA")
    grade(im).save(os.path.join(A, name))
    print(name, "graded")
