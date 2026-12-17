"""Depth layers for drama pictures: the subject (a person, a plant, a diary) and the background behind it, so the two
can move at different depths in the reel (2.5D parallax: the picture comes alive instead of sliding as one flat image).

For every picture: BiRefNet lite (ZhengPeng7, MIT) finds the subject; <name>-fg.png is the picture with that subject
only (soft alpha edge); <name>-bg.png is the picture with the subject removed and the hole filled (OpenCV inpainting,
then a light blur inside the hole), so nothing doubles when the layers drift apart. <name>-mask.png is the matte.
usage: drama_layers.py <out dir> <picture.png> [<picture.png> ...]     prints one JSON line per picture
Runs on a processor (a few seconds a picture after the model loads; the model is shared with scripts/ai/cutout.py)."""
import json
import os
import sys
import time

import cv2
import numpy as np
import torch
from transformers import AutoModelForImageSegmentation

REPO, REV = "ZhengPeng7/BiRefNet_lite", "aa62cd87eafb9cc43056d08ef3615a14628b831d"
MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)


def matte(model, rgb, dev, size=1024):
    H, W = rgb.shape[:2]
    if H >= W:
        ih, iw = size, max(32, int(round(size * W / H / 32)) * 32)
    else:
        iw, ih = size, max(32, int(round(size * H / W / 32)) * 32)
    x = (cv2.resize(rgb, (iw, ih), interpolation=cv2.INTER_AREA).astype(np.float32) / 255 - MEAN) / STD
    x = torch.from_numpy(x.transpose(2, 0, 1)[None]).to(dev)
    with torch.inference_mode():
        m = model(x)[-1].sigmoid()[0, 0].float().cpu().numpy()
    return np.clip(cv2.resize(m, (W, H), interpolation=cv2.INTER_LINEAR), 0, 1)


def layers(model, src, out_dir, dev):
    name = os.path.splitext(os.path.basename(src))[0]
    bgr = cv2.imread(src, cv2.IMREAD_COLOR)
    if bgr is None:
        return {"picture": src, "error": "cannot read"}
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    H, W = rgb.shape[:2]
    m = matte(model, rgb, dev)
    share = float((m > 0.5).mean())
    # subject: soft alpha, a touch eroded so no background halo rides along with it
    a = cv2.GaussianBlur(cv2.erode((m * 255).astype(np.uint8), np.ones((3, 3), np.uint8)), (0, 0), 1.2)
    fg = np.dstack([bgr, a])
    # background: remove a generous area around the subject and fill it (inpainting at half size, then blended in)
    hole = cv2.dilate(((m > 0.25) * 255).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41)))
    small = cv2.resize(bgr, (W // 2, H // 2), interpolation=cv2.INTER_AREA)
    hs = cv2.resize(hole, (W // 2, H // 2), interpolation=cv2.INTER_NEAREST)
    filled = cv2.resize(cv2.inpaint(small, hs, 9, cv2.INPAINT_TELEA), (W, H), interpolation=cv2.INTER_CUBIC)
    filled = cv2.GaussianBlur(filled, (0, 0), 6)
    k = cv2.GaussianBlur(hole, (0, 0), 8).astype(np.float32)[..., None] / 255
    bg = (bgr.astype(np.float32) * (1 - k) + filled.astype(np.float32) * k).astype(np.uint8)
    paths = {k2: os.path.join(out_dir, f"{name}-{k2}.png") for k2 in ("fg", "bg", "mask")}
    cv2.imwrite(paths["fg"], fg)
    cv2.imwrite(paths["bg"], bg)
    cv2.imwrite(paths["mask"], (m * 255).astype(np.uint8))
    # where the subject sits (0..1), so the reel can put a word behind it or keep captions off it
    ys, xs = np.nonzero(m > 0.5)
    box = [round(xs.min() / W, 3), round(ys.min() / H, 3), round(xs.max() / W, 3), round(ys.max() / H, 3)] if len(xs) else None
    return {"picture": src, **paths, "subjectShare": round(share, 3), "box": box, "word": word_spot(m > 0.5)}


def word_spot(sub):
    """The best free place for one big word behind the person: a band in the top half where the widest run of
    columns has no subject in it. Higher bands win a tie (a word over the head, not over the hands)."""
    H, W = sub.shape
    best = None
    for y in np.arange(0.17, 0.52, 0.02):  # below the logo and the phone's top bar
        r0, r1 = int(y * H), int((y + 0.12) * H)
        free = sub[r0:r1].mean(axis=0) < 0.12
        run, start, top = 0, 0, (0, 0, 0)
        for x, f in enumerate(list(free) + [False]):
            if f:
                if run == 0:
                    start = x
                run += 1
            else:
                if run > top[0]:
                    top = (run, start, x)
                run = 0
        score = top[0] / W - 0.25 * (y - 0.17)
        if best is None or score > best[0]:
            best = (score, round(float(y), 3), round(top[1] / W, 3), round(top[2] / W, 3))
    return {"y": best[1], "x0": best[2], "x1": best[3]} if best and best[3] - best[2] >= 0.3 else None


def main(out_dir, pictures):
    os.makedirs(out_dir, exist_ok=True)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    model = AutoModelForImageSegmentation.from_pretrained(REPO, revision=REV, trust_remote_code=True).to(dev).eval()
    for p in pictures:
        t0 = time.time()
        r = layers(model, p, out_dir, dev)
        r["seconds"] = round(time.time() - t0, 1)
        print(json.dumps(r), flush=True)


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2:])
