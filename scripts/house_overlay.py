"""The Top Grills house edit as one transparent overlay video (see factory/IG-EFFECTS.md).

Usage: python -I scripts/house_overlay.py <spec.json> <out.mov>

scripts/clip_render.mjs writes the spec (events in reel seconds) and lays the result over the edited picture. The
overlay draws:
  - cap: the three-row caption (small white lead line, a big gradient hero word, small white tail line), each word
    on its spoken time, the hero with the editor's entry (wipe / letters / pop / slide), plus a handwritten script
    accent word under the hero
  - word: one small white word (b-roll without the presenter)
  - logo: the lion + TOPGRILLS in the top-right corner
  - card: dark glass cards (checklist, stepper, equation, status) that build on spoken words
  - callout: dot, leader line and an outlined label pill
  - ring: the white ring around a face bubble (the bubble video itself is laid in by ffmpeg)
  - end: the end card in the Top Grills palette (logo, gold wordmark, handle / website and phone typed on)
  - leak: the warm light-leak wash on a cut (short or long)
Sizes are written for a 1080x1920 frame and scaled to the spec's W.
"""
import json
import math
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = os.path.join(ROOT, "motion-as-code", "app", "public", "fonts", "extra")
THEMES = {  # hero gradient top, bottom, accent (sampled from the account's reels)
    "cyan": ("#41FAFC", "#DEFFFC", "#17F6FB"),
    "mint": ("#54FFD6", "#B1FFF6", "#54F6D1"),
}
RED = (229, 72, 77)
PANEL = (31, 42, 44, 226)
GREY = (79, 87, 89)
# the owner's Top Grills palette (11 Dec 2026), used by the end card
CARBON, GRAPHITE, WARM, STEEL, GOLD = (24, 25, 27), (40, 42, 45), (242, 239, 233), (135, 150, 159), (197, 165, 114)

spec = json.load(open(sys.argv[1], encoding="utf-8"))
OUT = sys.argv[2]
W, H, FPS = int(spec["W"]), int(spec["H"]), int(spec.get("fps", 30))
K = W / 1080.0
TOTAL = float(spec["total"])
TOP, BOT, ACC = THEMES.get(spec.get("theme", "mint"), THEMES["mint"])


def rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


TOP, BOT, ACC = rgb(TOP), rgb(BOT), rgb(ACC)
if spec.get("accent"):
    ACC = rgb(spec["accent"])
# another brand (edit.json "brand"): its own end-card colours; no steel-cable pattern (that is the grill's)
PAL = spec.get("palette") or {}
if PAL:
    GRAPHITE = rgb(PAL.get("bg0", "#282A2D"))
    CARBON = rgb(PAL.get("bg1", "#18191B"))
    GOLD = rgb(PAL.get("accent", "#C5A572"))
    WARM = rgb(PAL.get("text", "#F2EFE9"))
    STEEL = rgb(PAL.get("pattern", "#87969F"))
CABLES = not PAL or bool(PAL.get("cables"))
S = lambda n: max(1, int(round(n * K)))
clamp = lambda v, a=0.0, b=1.0: max(a, min(b, v))
ease = lambda p: 1 - (1 - clamp(p)) ** 3

# ------------------------------------------------------------------ text
_fonts = {}


def font(name, size):
    key = (name, int(size))
    if key not in _fonts:
        f = ImageFont.truetype(os.path.join(FONTS, name), int(size))
        if name.startswith("Caveat"):
            try:
                f.set_variation_by_axes([700])
            except Exception:
                pass
        _fonts[key] = f
    return _fonts[key]


def is_indic(t):
    return any(0x0900 <= ord(c) <= 0x0DFF for c in str(t))


_bt = None


def mask_of(text, name, size, track=0.0):
    """White-on-black L image of the text with its ink box: (img, (x0, y0, x1, y1)) in the image."""
    global _bt
    pad = int(size * 0.35) + 4
    if is_indic(text):
        if _bt is None:
            sys.path.insert(0, os.path.join(ROOT, "scripts"))
            import behind_text as _b
            _bt = _b
        m, _, _, _, _ = _bt.shaped(text, size, "heavy")
        img = Image.new("L", (m.shape[1] + 2 * pad, m.shape[0] + 2 * pad), 0)
        img.paste(Image.fromarray(m), (pad, pad))
        return img, img.getbbox() or (0, 0, 1, 1)
    f = font(name, size)
    if track:
        widths = [f.getlength(c) for c in text]
        total = sum(widths) + track * size * (len(text) - 1)
        img = Image.new("L", (int(total) + 2 * pad, int(size * 1.6) + 2 * pad), 0)
        d, x = ImageDraw.Draw(img), pad
        for c, w in zip(text, widths):
            d.text((x, pad), c, font=f, fill=255)
            x += w + track * size
    else:
        l, t, r, b = f.getbbox(text)
        img = Image.new("L", (r - l + 2 * pad, b - t + 2 * pad), 0)
        ImageDraw.Draw(img).text((pad - l, pad - t), text, font=f, fill=255)
    return img, img.getbbox() or (0, 0, 1, 1)


def styled(m, fill, shadow=0.45, glow=None, grad=None):
    """RGBA from a mask: flat fill or a vertical gradient over the ink, soft drop shadow, optional glow."""
    a = np.asarray(m, np.float32) / 255.0
    h, w = a.shape
    out = np.zeros((h, w, 4), np.float32)
    if shadow:
        sh = np.asarray(m.filter(ImageFilter.GaussianBlur(S(6))), np.float32) / 255.0 * shadow
        dy = S(4)
        sh = np.roll(sh, dy, axis=0)
        out[..., 3] = sh
    if glow:
        g = np.asarray(m.filter(ImageFilter.GaussianBlur(S(9))), np.float32) / 255.0 * glow[1]
        ga = g + out[..., 3] * (1 - g)
        for c in range(3):
            out[..., c] = np.where(ga > 0, glow[0][c] * g / np.maximum(ga, 1e-6), 0)
        out[..., 3] = ga
    if grad:
        bb = m.getbbox() or (0, 0, w, h)
        ys = np.clip((np.arange(h) - bb[1]) / max(1, bb[3] - bb[1]), 0, 1)[:, None]
        col = [grad[0][c] + (grad[1][c] - grad[0][c]) * ys for c in range(3)]
    else:
        col = [np.full((h, 1), fill[c], np.float32) for c in range(3)]
    base_a = out[..., 3]
    na = a + base_a * (1 - a)
    for c in range(3):
        out[..., c] = (col[c] * a + out[..., c] * base_a * (1 - a)) / np.maximum(na, 1e-6)
    out[..., 3] = na
    return Image.fromarray(np.clip(out * [1, 1, 1, 255], 0, 255).astype(np.uint8), "RGBA")


def text_img(text, name, size, fill=(255, 255, 255), shadow=0.5, grad=None, glow=None, track=0.0):
    m, bb = mask_of(text, name, size, track)
    return styled(m, fill, shadow, glow, grad), bb


# ------------------------------------------------------------------ compositing helpers
def paste(frame, im, x, y, alpha=1.0):
    if im is None or alpha <= 0.003:
        return
    x, y = int(round(x)), int(round(y))
    if alpha < 0.999:
        im = im.copy()
        im.putalpha(im.getchannel("A").point(lambda v: int(v * alpha)))
    l, t = max(0, x), max(0, y)
    r, b = min(W, x + im.width), min(H, y + im.height)
    if r <= l or b <= t:
        return
    frame.alpha_composite(im.crop((l - x, t - y, r - x, b - y)), (l, t))


def blur(im, r):
    return im.filter(ImageFilter.GaussianBlur(r)) if r > 0.4 else im


def hblur(im, r):
    """Horizontal motion blur (box) of radius r px."""
    r = int(r)
    if r < 1:
        return im
    a = np.asarray(im, np.float32)
    pad = np.pad(a, ((0, 0), (r, r), (0, 0)), mode="constant")
    c = np.cumsum(pad, axis=1)
    c = np.concatenate([np.zeros_like(c[:, :1]), c], axis=1)
    out = (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
    return Image.fromarray(np.clip(out[:, :a.shape[1]], 0, 255).astype(np.uint8), "RGBA")


def premul_mix(a_img, b_img, wcol):
    """Per-column mix of two RGBA images: wcol (w,) weight of a_img."""
    a = np.asarray(a_img, np.float32)
    b = np.asarray(b_img, np.float32)
    w = wcol[None, :, None]
    return Image.fromarray(np.clip(a * w + b * (1 - w), 0, 255).astype(np.uint8), "RGBA")


def fade_alpha(im, amul):
    """Multiply alpha by a per-column (w,) array."""
    a = np.asarray(im, np.float32).copy()
    a[..., 3] *= amul[None, :]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")


def entry(im, kind, p, letters=None, frame_i=0):
    """The hero's entrance at progress p (0..1) → (image, dx, dy)."""
    if p >= 1:
        return im, 0, 0
    w = im.width
    if kind == "wipe":
        f = 0.28
        xs = np.arange(w) / max(1, w)
        ramp = np.clip((p * (1 + f) - xs) / f, 0, 1)
        soft = blur(im, S(12))
        mixed = premul_mix(im, soft, ramp ** 2)
        return fade_alpha(mixed, ramp), 0, 0
    if kind == "letters" and letters:
        soft = blur(im, S(10))
        prog = np.zeros(w, np.float32)
        for j, (x0, x1) in enumerate(letters):
            q = clamp((frame_i - j) / 4.0)
            prog[max(0, x0):min(w, x1)] = q
        mixed = premul_mix(im, soft, prog ** 2)
        return fade_alpha(mixed, prog), 0, 0
    if kind == "slide":
        e = ease(p)
        return hblur(im, S(45) * (1 - e)), W * 0.25 * (1 - e), 0
    e = ease(p)  # pop: blur + fade + a small rise
    out = blur(im, S(12) * (1 - e))
    return fade_alpha(out, np.full(w, e, np.float32)), 0, H * 0.01 * (1 - e)


def pop_in(im, p):
    e = ease(p)
    if e >= 1:
        return im, 0
    return fade_alpha(blur(im, S(10) * (1 - e)), np.full(im.width, e, np.float32)), H * 0.008 * (1 - e)


# ------------------------------------------------------------------ captions
HERO_FONT, SMALL_FONT, SCRIPT_FONT = "Poppins-ExtraBold.ttf", "Poppins-Bold.ttf", "Caveat-VF.ttf"
ENTRY_FRAMES = {"wipe": 6, "letters": None, "pop": 3, "slide": 4}


def build_cap(ev):
    hero_t = ev["hero"]["text"].upper()
    size = S(float(ev.get("size", 178)))
    while True:
        m, bb = mask_of(hero_t, HERO_FONT, size)
        if bb[2] - bb[0] <= W * 0.86 or size < S(60):
            break
        size = int(size * 0.92)
    hero = styled(m, None, 0.42, (ACC, 0.3), (TOP, BOT))
    hx = (W - (bb[2] - bb[0])) / 2 - bb[0]
    hy = H * float(ev.get("y", 0.66)) - (bb[1] + bb[3]) / 2
    ink = (hx + bb[0], hy + bb[1], hx + bb[2], hy + bb[3])
    letters = None
    if ev.get("entry") == "letters":
        f, x, letters = font(HERO_FONT, size), 0.0, []
        pad0 = int(size * 0.35) + 4
        l0 = f.getbbox(hero_t)[0]
        for c in hero_t:
            cw = f.getlength(c)
            letters.append((int(pad0 - l0 + x), int(pad0 - l0 + x + cw + 1)))
            x += cw
    ev["_hero"] = (hero, hx, hy, letters)
    small = S(44)

    def line(words, left=None, right=None, top=None, bottom=None):
        if not words:
            return []
        imgs = []
        fs_ = font(SMALL_FONT, small)
        space = fs_.getlength(" ") * 1.2
        pad = int(small * 0.35) + 4
        asc = fs_.getmetrics()[0]
        for w in words:
            im, b = text_img(w["w"], SMALL_FONT, small)
            # every word on one baseline: the image's text origin sits at pad - bbox top
            imgs.append((im, b, float(w["t"]), pad - fs_.getbbox(w["w"])[1] + asc))
        widths = [b[2] - b[0] for _, b, _, _ in imgs]
        total = sum(widths) + space * (len(imgs) - 1)
        x = left if left is not None else right - total
        x = clamp(x, W * 0.04, W * 0.96 - total)
        cap = small * 0.72  # Poppins cap height
        base = bottom if bottom is not None else top + cap
        out = []
        for (im, b, t, bl), wd in zip(imgs, widths):
            out.append((im, x - b[0], base - bl, t))
            x += wd + space
        return out

    ev["_lead"] = line(ev.get("lead"), left=ink[0], bottom=ink[1] - S(14))
    tail_top = ink[3] + S(16)
    sc = ev.get("script")
    if sc:  # a handwritten word overlapping the hero's lower right (about a third of it over the letters)
        ssize = int((ink[3] - ink[1]) * 1.05)
        m2, b2 = mask_of(sc["text"], SCRIPT_FONT, max(S(40), ssize))
        m2 = m2.crop((b2[0] - 8, b2[1] - 8, b2[2] + 8, b2[3] + 8)).rotate(6, resample=Image.BICUBIC, expand=True)
        im2 = styled(m2, (255, 255, 255), 0.4)
        ib = m2.getbbox()
        sx = ink[2] - W * 0.02 - ib[2]
        sy = ink[3] - (ib[3] - ib[1]) * 0.38 - ib[1]
        ev["_script"] = (im2, sx, sy, float(sc["t"]))
        tail_top = sy + ib[3] + S(10)
    ev["_tail"] = line(ev.get("tail"), right=ink[2], top=tail_top)


def draw_cap(frame, ev, t):
    if "_hero" not in ev:
        build_cap(ev)
    a, b = float(ev["a"]), float(ev["b"])
    out_a = 1.0
    if ev.get("fade") and t > b - 3 / FPS:
        out_a = clamp((b - t) / (3 / FPS))
    for im, x, y, wt in ev["_lead"] + ev["_tail"]:
        if t >= wt - 0.02:
            img, dy = pop_in(im, (t - wt + 0.02) * FPS / 2.5)
            paste(frame, img, x, y + dy, out_a)
    hero, hx, hy, letters = ev["_hero"]
    ht = float(ev["hero"]["t"])
    if t >= ht - 0.02:
        kind = ev.get("entry", "wipe")
        fi = (t - ht + 0.02) * FPS
        n = (len(letters) + 4) if kind == "letters" and letters else ENTRY_FRAMES.get(kind, 4)
        img, dx, dy = entry(hero, kind, fi / n, letters, fi)
        paste(frame, img, hx + dx, hy + dy, out_a)
    if ev.get("_script"):
        im2, sx, sy, st = ev["_script"]
        if t >= st:
            p = clamp((t - st) * FPS / 10)
            img, _, _ = entry(im2, "wipe", p)
            paste(frame, img, sx, sy, out_a)


def draw_word(frame, ev, t):
    if "_img" not in ev:
        ev["_img"] = text_img(ev["text"], SMALL_FONT, S(56))
    im, bb = ev["_img"]
    img, dy = pop_in(im, (t - float(ev["a"])) * FPS / 2.5)
    paste(frame, img, (W - (bb[2] - bb[0])) / 2 - bb[0], H * float(ev.get("y", 0.6)) - (bb[1] + bb[3]) / 2 + dy)


# ------------------------------------------------------------------ logo watermark
LOGO = None


def logo_src():
    global LOGO
    if LOGO is None:
        p = spec.get("logo") or os.path.join(ROOT, "factory", "brand", "logo.png")
        LOGO = Image.open(p).convert("RGBA") if os.path.exists(p) else Image.new("RGBA", (10, 10))
    return LOGO


def draw_logo(frame, ev, t):
    if "_img" not in ev:
        lw = int(W * 0.095)
        lg = logo_src().resize((lw, int(logo_src().height * lw / logo_src().width)), Image.LANCZOS)
        wmk = spec.get("wordmark", "TOPGRILLS")
        word, bb = text_img(wmk or " ", HERO_FONT, S(19), shadow=0.55, track=0.06)
        if not wmk:
            bb = (0, 0, 0, 0)
        ww = bb[2] - bb[0]
        box = Image.new("RGBA", (max(lw, ww) + S(20), lg.height + (bb[3] - bb[1]) + S(30)), (0, 0, 0, 0))
        sh = Image.new("RGBA", lg.size, (0, 0, 0, 0))
        sh.putalpha(lg.getchannel("A").point(lambda v: v * 0.45))
        box.alpha_composite(blur(sh, S(5)), ((box.width - lw) // 2, S(4)))
        box.alpha_composite(lg, ((box.width - lw) // 2, 0))
        if wmk:
            paste_img = word.crop((bb[0] - S(8), bb[1] - S(8), bb[2] + S(8), bb[3] + S(8)))
            box.alpha_composite(paste_img, ((box.width - paste_img.width) // 2, lg.height + S(2)))
        ev["_img"] = box
    box = ev["_img"]
    a, b = float(ev["a"]), float(ev["b"])
    al = clamp((t - a) * FPS / 3) * clamp((b - t) * FPS / 3)
    # under a cinema bar ("letterbox" in the edit) the logo moves down below the bar instead of being covered
    paste(frame, box, W - W * 0.03 - box.width, H * (0.012 + float(spec.get("topInset", 0) or 0)), al)


# ------------------------------------------------------------------ face bubble ring
def draw_ring(frame, ev, t):
    a, b = float(ev["a"]), float(ev["b"])
    al = clamp((t - a) / 0.1) * clamp((b - t) / 0.1)
    if al <= 0:
        return
    if "_img" not in ev:
        d = int(ev["d"])
        rw = max(2, S(float(ev.get("ring", 5))))
        im = Image.new("RGBA", (d + 4 * rw, d + 4 * rw), (0, 0, 0, 0))
        dr = ImageDraw.Draw(im)
        sh = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).ellipse((2 * rw, 2 * rw + S(5), 2 * rw + d, 2 * rw + d + S(5)), outline=(0, 0, 0, 110), width=rw + S(3))
        im.alpha_composite(blur(sh, S(6)))
        dr.ellipse((2 * rw - rw // 2, 2 * rw - rw // 2, 2 * rw + d + rw // 2, 2 * rw + d + rw // 2), outline=(255, 255, 255, 235), width=rw)
        ev["_img"] = (im, 2 * rw)
    im, off = ev["_img"]
    paste(frame, im, float(ev["x"]) - off, float(ev["y"]) - off, al)


# ------------------------------------------------------------------ glass cards
def check(dr, cx, cy, r, col, width):
    dr.line([(cx - r * 0.45, cy + r * 0.02), (cx - r * 0.1, cy + r * 0.38), (cx + r * 0.5, cy - r * 0.35)], fill=col, width=width, joint="curve")


def cross(dr, cx, cy, r, col, width):
    k = r * 0.4
    dr.line([(cx - k, cy - k), (cx + k, cy + k)], fill=col, width=width)
    dr.line([(cx - k, cy + k), (cx + k, cy - k)], fill=col, width=width)


def card_state(ev, t):
    """What is visible now: a hashable key + per-item info."""
    items = []
    for it in ev["items"]:
        at = float(it["t"])
        vis = clamp((t - at) * FPS / 3)
        t2 = it.get("t2")
        flip = clamp((t - float(t2)) * FPS / 2) if t2 is not None else 0.0
        items.append((round(vis, 2), round(flip, 2)))
    return tuple(items)


def card_size(ev):
    kind = ev["kind"]
    n = len(ev["items"])
    w = int(W * float(ev.get("w", 0.74 if kind in ("stepper", "equation") else 0.5)))
    head = S(26) + S(30) + S(22)
    if kind == "stepper":
        h = head + S(52) + S(16) + S(30) + S(26)
    elif kind == "equation":
        rows = 1 + sum(1 for it in ev["items"] if it.get("result"))
        h = head + rows * S(66) + S(18)
    else:
        h = head + n * S(58) + S(18)
    return w, h


def render_card(ev, t, key):
    kind, items = ev["kind"], ev["items"]
    w, h = card_size(ev)
    im = Image.new("RGBA", (w + S(40), h + S(40)), (0, 0, 0, 0))
    o = S(20)
    sh = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((o, o + S(8), o + w, o + h + S(8)), S(24), fill=(0, 0, 0, 90))
    im.alpha_composite(blur(sh, S(12)))
    dr = ImageDraw.Draw(im)
    dr.rounded_rectangle((o, o, o + w, o + h), S(24), fill=PANEL, outline=ACC + (95,), width=max(1, S(2)))
    title, tb = text_img(str(ev.get("title", "")).upper(), SMALL_FONT, S(27), fill=ACC, shadow=0, track=0.12)
    im.alpha_composite(title.crop(tb), (o + S(26), o + S(24)))
    yy = o + S(26) + (tb[3] - tb[1]) + S(16)
    dr.line([(o + S(26), yy), (o + w - S(26), yy)], fill=(255, 255, 255, 40), width=max(1, S(2)))
    y0 = yy + S(20)
    lab = lambda s, size=30, fill=(255, 255, 255): text_img(str(s).upper(), SMALL_FONT, S(size), fill=fill, shadow=0)

    def put(img_bb, x, y, alpha):
        img, bb = img_bb
        c = img.crop(bb)
        if alpha < 1:
            c.putalpha(c.getchannel("A").point(lambda v: int(v * alpha)))
        im.alpha_composite(c, (int(x), int(y)))
        return bb[2] - bb[0], bb[3] - bb[1]

    if kind == "stepper":
        n = len(items)
        cur = -1
        for j, (vis, _) in enumerate(key):
            if vis > 0:
                cur = j
        span = (w - S(52)) / max(1, n)
        cy, r = y0 + S(26), S(24)
        for j in range(n - 1):  # connectors
            xa, xb = o + S(26) + span * (j + 0.5) + r + S(6), o + S(26) + span * (j + 1.5) - r - S(6)
            dr.line([(xa, cy), (xb, cy)], fill=GREY + (255,), width=max(1, S(3)))
            fill = key[j + 1][0]
            if fill > 0:
                dr.line([(xa, cy), (xa + (xb - xa) * fill, cy)], fill=ACC + (255,), width=max(1, S(3)))
        for j, it in enumerate(items):
            cx = o + S(26) + span * (j + 0.5)
            state = "done" if j < cur else "active" if j == cur else "idle"
            if state == "active":
                g = Image.new("RGBA", im.size, (0, 0, 0, 0))
                ImageDraw.Draw(g).ellipse((cx - r * 1.5, cy - r * 1.5, cx + r * 1.5, cy + r * 1.5), fill=ACC + (110,))
                im.alpha_composite(blur(g, S(10)))
            if state == "idle":
                dr.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(24, 32, 34, 255), outline=GREY + (255,), width=max(1, S(3)))
            else:
                dr.ellipse((cx - r, cy - r, cx + r, cy + r), fill=ACC + (255,))
            if state == "done":
                check(dr, cx, cy, r, (14, 22, 24, 255), max(2, S(5)))
            else:
                num, nb = text_img(f"{j + 1:02d}", SMALL_FONT, S(19), fill=(14, 22, 24) if state == "active" else (150, 158, 160), shadow=0)
                c = num.crop(nb)
                im.alpha_composite(c, (int(cx - c.width / 2), int(cy - c.height / 2)))
            vis = key[j][0]
            if vis > 0:
                size = 24
                lb = lab(it["text"], size)
                while lb[1][2] - lb[1][0] > span - S(8) and size > 14:
                    size -= 2
                    lb = lab(it["text"], size)
                put(lb, cx - (lb[1][2] - lb[1][0]) / 2, cy + r + S(14), vis)
    elif kind == "equation":
        x, y = o + S(26), y0
        res = [it for it in items if it.get("result")]
        chips = [it for it in items if not it.get("result")]
        for j, it in enumerate(chips):
            vis = key[items.index(it)][0]
            if vis <= 0:
                continue
            if j:
                plus = lab("+", 34, ACC)
                pw, _ = put(plus, x, y + S(10), vis)
                x += pw + S(14)
            lb = lab(it["text"], 24)
            tw, th = lb[1][2] - lb[1][0], lb[1][3] - lb[1][1]
            pw, ph = tw + S(36), S(50)
            dr.rounded_rectangle((x, y, x + pw, y + ph), ph // 2, fill=(20, 30, 32, int(255 * vis)), outline=ACC + (int(230 * vis),), width=max(1, S(2)))
            put(lb, x + S(18), y + (ph - th) / 2, vis)
            x += pw + S(14)
        for it in res:
            vis = key[items.index(it)][0]
            if vis > 0:
                lb = text_img("= " + str(it["text"]).upper(), HERO_FONT, S(32), fill=ACC, shadow=0)
                rw, rh = put(lb, o + S(26), y + S(66), vis)
                check(dr, o + S(26) + rw + S(30), y + S(66) + rh / 2, S(20), ACC + (int(255 * vis),), max(2, S(5)))
    else:  # checklist / status
        for j, it in enumerate(items):
            vis, flip = key[j]
            if vis <= 0:
                continue
            y = y0 + j * S(58)
            cx, cy, r = o + S(26) + S(17), y + S(20), S(17)
            st = it.get("state", "done")
            neg = st == "no" and flip > 0.5
            if kind == "checklist":
                if it.get("cta"):
                    lb = lab(str(it["text"]), 24, ACC)
                    tw, th = lb[1][2] - lb[1][0], lb[1][3] - lb[1][1]
                    x0, ym = o + S(26), y + S(23)
                    dr.rounded_rectangle((x0, y, x0 + tw + S(76), y + S(46)), S(23), fill=(16, 52, 54, int(255 * vis)), outline=ACC + (int(255 * vis),), width=max(1, S(2)))
                    ac, aw = ACC + (int(255 * vis),), max(2, S(3))
                    dr.line([(x0 + S(18), ym), (x0 + S(42), ym)], fill=ac, width=aw)
                    dr.line([(x0 + S(33), ym - S(8)), (x0 + S(42), ym), (x0 + S(33), ym + S(8))], fill=ac, width=aw)
                    put(lb, x0 + S(56), ym - th / 2, vis)
                    continue
                if neg:
                    dr.ellipse((cx - r, cy - r, cx + r, cy + r), fill=RED + (int(255 * vis),))
                    cross(dr, cx, cy, r, (255, 255, 255, int(255 * vis)), max(2, S(4)))
                elif st in ("done",) and (it.get("t2") is None or flip > 0.5):
                    dr.ellipse((cx - r, cy - r, cx + r, cy + r), fill=ACC + (int(255 * vis),))
                    check(dr, cx, cy, r, (14, 22, 24, int(255 * vis)), max(2, S(4)))
                else:
                    dr.ellipse((cx - r, cy - r, cx + r, cy + r), outline=GREY + (int(255 * vis),), width=max(1, S(3)))
                lb = lab(it["text"], 28, (150, 150, 150) if neg else (255, 255, 255))
                tw, th = put(lb, cx + r + S(16), cy - (lb[1][3] - lb[1][1]) / 2, vis)
                if neg:
                    lx = cx + r + S(16)
                    dr.line([(lx - S(4), cy), (lx + tw * flip + S(4), cy)], fill=(230, 230, 230, 255), width=max(2, S(4)))
            else:  # status: label left, ✓/× pill right
                ok = it.get("ok", True)
                lb = lab(it["text"], 28, (255, 255, 255) if ok else (140, 146, 148))
                put(lb, o + S(26), cy - (lb[1][3] - lb[1][1]) / 2, vis)
                pill = str(it.get("pill", "")).upper()
                if pill:
                    col = ACC if ok else (224, 86, 106)
                    # the UI fonts have no ✓ glyph (it drew an empty box): the tick is drawn as a line, like the checklist's
                    pl = text_img(pill + ("" if ok else "  ×"), SMALL_FONT, S(22), fill=col, shadow=0)
                    tw, th = pl[1][2] - pl[1][0], pl[1][3] - pl[1][1]
                    tick = S(30) if ok else 0
                    x1 = o + w - S(24)
                    x0 = x1 - tw - S(30) - tick
                    dr.rounded_rectangle((x0, cy - S(21), x1, cy + S(21)), S(21), fill=(20, 30, 32, int(255 * vis)), outline=col + (int(255 * vis),), width=max(1, S(2)))
                    put(pl, x0 + S(15), cy - th / 2, vis)
                    if ok:
                        check(dr, x1 - S(15) - S(12), cy, S(14), col + (int(255 * vis),), max(2, S(3)))
    return im


def draw_card(frame, ev, t):
    a, b = float(ev["a"]), float(ev["b"])
    key = card_state(ev, t)
    cache = ev.setdefault("_cache", {})
    if key not in cache:
        if len(cache) > 40:
            cache.clear()
        cache[key] = render_card(ev, t, key)
    im = cache[key]
    p = min(clamp((t - a) * FPS / 4), clamp((b - t) * FPS / 4))
    if p < 1:  # in/out from a pale, blurred state
        e = ease(p)
        arr = np.asarray(blur(im, S(12) * (1 - e)), np.float32).copy()
        arr[..., :3] = arr[..., :3] + (255 - arr[..., :3]) * 0.6 * (1 - e)
        arr[..., 3] *= e
        im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    paste(frame, im, W * float(ev.get("x", 0.035)) - S(20), H * float(ev.get("y", 0.065)) - S(20))


# ------------------------------------------------------------------ callouts
def draw_callout(frame, ev, t):
    a, b = float(ev["a"]), float(ev["b"])
    out = clamp((b - t) * FPS / 3)
    x, y = W * float(ev["x"]), H * float(ev["y"])
    lx, ly = W * float(ev.get("lx", ev["x"])), H * float(ev.get("ly", float(ev["y"]) - 0.12))
    f = (t - a) * FPS
    lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(lay)
    r = S(12)
    if f >= 0:
        g = Image.new("RGBA", (r * 8, r * 8), (0, 0, 0, 0))
        ImageDraw.Draw(g).ellipse((r * 2, r * 2, r * 6, r * 6), fill=ACC + (150,))
        lay.alpha_composite(blur(g, S(8)), (int(x - r * 4), int(y - r * 4)))
        k = ease(f / 2)
        dr.ellipse((x - r * k, y - r * k, x + r * k, y + r * k), fill=ACC + (255,))
    if "_pill" not in ev:
        ev["_pill"] = text_img("• " + str(ev["label"]).upper(), SMALL_FONT, S(26), shadow=0)
    pl, pb = ev["_pill"]
    tw, th = pb[2] - pb[0], pb[3] - pb[1]
    pw, ph = tw + S(40), S(52)
    px0, py0 = lx - pw / 2, ly - ph / 2
    ex, ey = lx, (py0 + ph) if y > ly else py0
    lp = clamp((f - 2) / 4)
    if lp > 0:
        dr.line([(x, y), (x + (ex - x) * lp, y + (ey - y) * lp)], fill=ACC + (255,), width=max(1, S(3)))
    pp = clamp((f - 6) / 3)
    if pp > 0:
        dr.rounded_rectangle((px0, py0, px0 + pw, py0 + ph), ph // 2, fill=(20, 30, 32, int(225 * pp)), outline=ACC + (int(255 * pp),), width=max(1, S(2)))
        c = pl.crop(pb)
        c.putalpha(c.getchannel("A").point(lambda v: int(v * pp)))
        lay.alpha_composite(c, (int(px0 + S(20)), int(ly - th / 2)))
    paste(frame, lay, 0, 0, out)


# ------------------------------------------------------------------ end card
def draw_end(frame, ev, t):
    a, b = float(ev["a"]), float(ev["b"])
    if "_bg" not in ev:
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        d = np.sqrt(((xx - W / 2) / W) ** 2 + ((yy - H * 0.42) / H) ** 2 * 0.8)
        k = np.clip(d / 0.75, 0, 1)[..., None]
        c0, c1 = np.array(GRAPHITE, np.float32), np.array(CARBON, np.float32)
        bg = c0 * (1 - k) + c1 * k
        # faint brushed-steel cables, like the grill (vertical, every 80 px at 1080 wide)
        if CABLES:
            cab = (np.abs(((xx / K) % 80.0) - 40.0) > 39.0).astype(np.float32)[..., None]
            bg = bg * (1 - 0.07 * cab) + np.array(STEEL, np.float32) * 0.07 * cab
        ev["_bg"] = Image.fromarray(np.dstack([bg, np.full((H, W, 1), 255, np.float32)]).astype(np.uint8), "RGBA")
        src = Image.open(spec["endLogo"]).convert("RGBA") if spec.get("endLogo") and os.path.exists(spec["endLogo"]) else logo_src()
        # a wide logo (name inside it) is drawn wider than the square lion
        lw = int(W * float(spec.get("endLogoWidth") or (0.78 if src.width > 2 * src.height else 0.42)))
        ev["_logo"] = src.resize((lw, int(src.height * lw / src.width)), Image.LANCZOS)
        wmk = spec.get("wordmark", "TOPGRILLS")
        if wmk:
            m, bb = mask_of(wmk, HERO_FONT, S(66), 0.04)
            hi = styled(m, tuple(min(255, int(c * 1.15)) for c in GOLD), 0)
            word = styled(m, GOLD, 0.45)
            wm = Image.new("RGBA", word.size, (0, 0, 0, 0))
            wm.alpha_composite(hi, (0, 0))
            wm.alpha_composite(word, (S(2), S(2)))
            ev["_word"] = (wm.crop((bb[0] - S(6), bb[1] - S(6), bb[2] + S(10), bb[3] + S(12))))
        else:
            ev["_word"] = Image.new("RGBA", (1, 1), (0, 0, 0, 0))
    p = (t - a) / max(0.1, b - a)
    card = ev["_bg"].copy()
    lg = ev["_logo"]
    sc = 1 + 0.04 * p
    lgs = lg.resize((int(lg.width * sc), int(lg.height * sc)), Image.BILINEAR) if p > 0 else lg
    cy = H * 0.31
    shadow = Image.new("RGBA", lgs.size, (0, 0, 0, 0))
    shadow.putalpha(lgs.getchannel("A").point(lambda v: v * 0.6))
    card.alpha_composite(blur(shadow, S(14)), (int(W / 2 - lgs.width / 2), int(cy - lgs.height / 2 + S(16))))
    card.alpha_composite(lgs, (int(W / 2 - lgs.width / 2), int(cy - lgs.height / 2)))
    word = ev["_word"]
    card.alpha_composite(word, (int(W / 2 - word.width / 2), int(cy + lg.height / 2 + S(40))))
    dr = ImageDraw.Draw(card)
    # address typed on (left-anchored at the final centred line's start), then the phone
    lines = ev.get("address") or []
    fa = font(SMALL_FONT, S(40))
    # typed at 45 chars/s, but a long contact block (a brand's handle + website) finishes within 0.6 s so the
    # phones have time to be read on a short end card (the Top Grills handle + website type exactly as before)
    # a brand card with two phones starts typing sooner and faster, so both numbers are on screen for over a second
    # (owner review, 12 Dec 2026: on a 2 s card they were complete only ~0.6 s before the end)
    two = isinstance(ev.get("phone"), list) and len(ev.get("phone")) > 1
    lead, dur, gap = (0.1, 0.4, 0.05) if two else (0.25, 0.6, 0.15)
    cps = max(FPS * 1.5, sum(len(x) for x in (ev.get("address") or [])) / dur)
    chars = max(0.0, (t - a - lead) * cps)
    ya = H * 0.64
    # a short gold rule between the wordmark and the contact lines
    rw = S(150) * clamp((t - a - 0.1) * FPS / 8)
    if rw > 1:
        dr.line([(W / 2 - rw, ya - S(46)), (W / 2 + rw, ya - S(46))], fill=GOLD + (200,), width=max(1, S(3)))
    if chars > 0 and ev.get("pin", True):  # pin (only for an address; the reels carry handle + website instead)
        px, py, pr = W / 2, ya - S(52), S(17)
        dr.ellipse((px - pr, py - pr * 1.6, px + pr, py + pr * 0.4), fill=GOLD)
        dr.polygon([(px - pr * 0.85, py - pr * 0.3), (px + pr * 0.85, py - pr * 0.3), (px, py + pr * 1.25)], fill=GOLD)
        dr.ellipse((px - pr * 0.4, py - pr * 1.0, px + pr * 0.4, py - pr * 0.2), fill=GRAPHITE)
    left = chars
    for j, ln in enumerate(lines):
        if left <= 0:
            break
        full = fa.getlength(ln)
        shown = ln[: int(left)]
        dr.text((W / 2 - full / 2, ya + j * S(54)), shown, font=fa, fill=WARM)
        left -= len(ln)
    done_at = a + lead + sum(len(x) for x in lines) / cps + gap
    phones = [str(x) for x in (ev.get("phone") if isinstance(ev.get("phone"), list) else [ev.get("phone", "")]) if str(x)]
    if phones and t >= done_at:
        fp = font(HERO_FONT, S(62 if len(phones) == 1 else 54))
        # typed at 20 chars/s, but never slower than 0.5 s per number: two long numbers ("+91 98765 43210")
        # must finish on a short end card (a 10-digit Top Grills phone types exactly as before)
        # (two numbers type in 0.25 s, so a brand's two phones stay readable for more than a second)
        n = int((t - done_at) * max(FPS / 1.5, max(len(p) for p in phones) / (0.5 if len(phones) == 1 else 0.25))) + 1
        for j, phone in enumerate(phones):
            yp = ya + len(lines) * S(54) + S(70) + j * S(76)
            full = fp.getlength(phone)
            ix = W / 2 - full / 2 - S(58)
            dr.rounded_rectangle((ix, yp + S(10), ix + S(30), yp + S(62)), S(7), outline=GOLD, width=S(5))
            dr.line([(ix + S(10), yp + S(54)), (ix + S(20), yp + S(54))], fill=GOLD, width=S(3))
            dr.text((W / 2 - full / 2, yp), phone[:n], font=fp, fill=GOLD)
    paste(frame, card, 0, 0, clamp((t - a) * FPS / 5))


# ------------------------------------------------------------------ light leak
_leak = {}
LS = 6  # leaks are drawn at 1/6 size and scaled up: they are soft anyway


def leak_img(k, long_):
    key = (k, long_)
    if key in _leak:
        return _leak[key]
    w, h = W // LS, H // LS
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xn, yn = xx / w, yy / h
    col = np.zeros((h, w, 3), np.float32)
    al = np.zeros((h, w), np.float32)

    def lay(color, alpha):
        nonlocal col, al
        alpha = np.clip(alpha, 0, 1)
        na = alpha + al * (1 - alpha)
        for c in range(3):
            col[..., c] = (color[c] * alpha + col[..., c] * al * (1 - alpha)) / np.maximum(na, 1e-6)
        al = na

    edge_r = np.clip(1 - (1 - xn) / 0.45, 0, 1)  # from the right edge
    bottom = np.clip((yn - 0.35) / 0.65, 0, 1)
    corner = np.clip(1 - np.sqrt(xn ** 2 + yn ** 2) / 0.8, 0, 1)  # top-left
    if long_ and k < -3:
        mg = clamp((k + 13) / 4)
        lay((184, 104, 200), edge_r ** 1.5 * 0.55 * mg)
        if k >= -8:
            yl = clamp((k + 8) / 4)
            lay((242, 196, 64), bottom ** 1.3 * 0.7 * yl)
    else:
        I = {-3: 0.35, -2: 0.55, -1: 0.88, 0: 0.96, 1: 0.62, 2: 0.36, 3: 0.2, 4: 0.1, 5: 0.04}.get(k, 0.0)
        if long_ and k == -3:
            I = 0.6
        warm = (255, 176, 96)
        lay(warm, (0.45 + 0.55 * np.maximum(bottom, edge_r)) * I)
        lay((255, 241, 214), (0.35 + 0.65 * (1 - np.abs(xn - 0.55))) * I * 0.9)
        if k >= 1:
            lay((224, 96, 122), corner * 0.55 * clamp((6 - k) / 5))
    img = Image.fromarray(np.dstack([col, al * 255]).clip(0, 255).astype(np.uint8), "RGBA").resize((W, H), Image.BILINEAR)
    _leak[key] = img
    return img


def draw_leak(frame, ev, t):
    k = int(round((t - float(ev["t"])) * FPS))
    lo = -13 if ev.get("long") else -3
    if lo <= k <= 5:
        frame.alpha_composite(leak_img(k, bool(ev.get("long"))))


# ------------------------------------------------------------------ main loop
DRAW = {"card": draw_card, "callout": draw_callout, "ring": draw_ring, "cap": draw_cap, "word": draw_word,
        "logo": draw_logo, "end": draw_end, "leak": draw_leak}
ORDER = ["card", "callout", "ring", "cap", "word", "logo", "end", "leak"]
events = sorted(spec["events"], key=lambda e: ORDER.index(e["type"]))
for e in events:
    if e["type"] == "leak":
        e["a"], e["b"] = float(e["t"]) - 14 / FPS, float(e["t"]) + 6 / FPS


def main():
    n = int(math.ceil(TOTAL * FPS))
    ff = subprocess.Popen(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H}",
                           "-r", str(FPS), "-i", "-", "-c:v", "qtrle", OUT], stdin=subprocess.PIPE)
    blank = bytes(W * H * 4)
    for i in range(n):
        t = i / FPS
        live = [e for e in events if float(e["a"]) - 0.001 <= t < float(e["b"])]
        if not live:
            ff.stdin.write(blank)
            continue
        frame = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for e in live:
            DRAW[e["type"]](frame, e, t)
        ff.stdin.write(frame.tobytes())
        if i % 150 == 0:
            print(f"overlay {i}/{n}", flush=True)
    ff.stdin.close()
    if ff.wait() != 0:
        sys.exit("overlay encode failed")


main()
