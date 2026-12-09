"""Style check: our reel's frames next to the reference reel's frames, measured the same way.

usage: style_check.py <reference frames dir> <our frames dir> <board.jpg>   → prints JSON

Owner + team, 9 Dec 2026: the factory's reels did not look like the reference videos (theme, fonts, colour,
animation). This makes the difference visible and measurable before the final render: brightness, saturation,
contrast, warmth and the main colours of both, plus a board (reference left, ours right) that Claude reviews
item by item (style-review.json). run.mjs style-check blocks the final render until both pass.
Run with tools/effects-venv (pillow, numpy) or any Python with them."""
import glob
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

IMG = ("*.jpg", "*.jpeg", "*.png")


def frames(d):
    out = []
    for pat in IMG:
        out += glob.glob(os.path.join(d, pat))
    return sorted(out)


def measure(path):
    im = Image.open(path).convert("RGB")
    im.thumbnail((360, 640))
    a = np.asarray(im).astype(np.float32) / 255.0
    mx, mn = a.max(axis=2), a.min(axis=2)
    lum = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    sat = np.where(mx > 1e-3, (mx - mn) / np.maximum(mx, 1e-3), 0)
    return {
        "brightness": float(lum.mean()),
        "saturation": float(sat.mean()),
        "contrast": float(lum.std() * 2),
        "warmth": float((a[..., 0] - a[..., 2]).mean()),
        "darkShare": float((lum < 0.2).mean()),  # how much of the frame is near-black (dark "ink" backgrounds)
    }


def palette(paths, k=6):
    ims = []
    for p in paths[:12]:
        im = Image.open(p).convert("RGB")
        im.thumbnail((120, 210))
        ims.append(np.asarray(im).reshape(-1, 3))
    if not ims:
        return []
    px = np.concatenate(ims)
    q = Image.fromarray(px.reshape(1, -1, 3).astype(np.uint8)).quantize(colors=k, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette()[: k * 3]
    counts = np.bincount(np.asarray(q).ravel(), minlength=k)
    order = np.argsort(-counts)
    return [{"hex": "#%02X%02X%02X" % tuple(pal[i * 3:i * 3 + 3]), "share": round(float(counts[i] / counts.sum()), 3)} for i in order]


def avg(ms):
    return {k: round(float(np.mean([m[k] for m in ms])), 3) for k in ms[0]} if ms else {}


def board(refs, ours, out, rm, om):
    n = max(1, min(8, max(len(refs), len(ours))))
    tw, th = 240, 426
    W, H = tw * 2 + 30, n * (th + 10) + 70
    b = Image.new("RGB", (W, H), (18, 18, 20))
    d = ImageDraw.Draw(b)
    try:
        f = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 18)
    except OSError:
        f = ImageFont.load_default()
    d.text((10, 8), "REFERENCE", fill=(120, 230, 255), font=f)
    d.text((tw + 20, 8), "OUR REEL", fill=(255, 200, 80), font=f)
    for j, mm in enumerate((rm, om)):
        d.text((10 + j * (tw + 10), 32), f"bright {mm.get('brightness')}  sat {mm.get('saturation')}", fill=(200, 200, 200), font=f)
    pick = lambda L, i: L[min(len(L) - 1, int(i * len(L) / n))] if L else None
    for i in range(n):
        y = 64 + i * (th + 10)
        for j, L in enumerate((refs, ours)):
            p = pick(L, i)
            if not p:
                continue
            im = Image.open(p).convert("RGB")
            im.thumbnail((tw, th))
            b.paste(im, (10 + j * (tw + 10), y))
    b.save(out, quality=88)


def main(ref_dir, our_dir, out):
    refs, ours = frames(ref_dir), frames(our_dir)
    if not refs or not ours:
        print(json.dumps({"error": f"no frames ({len(refs)} reference, {len(ours)} ours)"}))
        sys.exit(1)
    rm, om = avg([measure(p) for p in refs]), avg([measure(p) for p in ours])
    board(refs, ours, out, rm, om)
    print(json.dumps({"reference": rm, "ours": om, "paletteReference": palette(refs), "paletteOurs": palette(ours),
                      "frames": {"reference": len(refs), "ours": len(ours)}, "board": out.replace("\\", "/")}))


if __name__ == "__main__":
    main(*sys.argv[1:4])
