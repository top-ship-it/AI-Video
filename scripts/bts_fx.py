"""BTS effects from the six reference reels (reference/BTS_STYLE_GUIDE.md), drawn frame by frame.

python -I scripts/bts_fx.py <spec.json> <out.mp4>

spec = {
  "W": 1080, "H": 1920, "fps": 30, "dur": 2.4, "preset": "veryfast", "crf": 16,
  "base": "shot.mp4",                  # fx mode: the rendered shot to dress (omit for a layout)
  "layout": {                          # layout mode: several clips in one frame
    "kind": "panels" | "grid" | "collage" | "card",
    "bg": "#000000",
    "items": [{ "src": "clip.mov", "in": 1.2, "speed": 1, "vf": "<ffmpeg grade>", "at": 0.0,
                "text": "Behind", "font": "playfair", "color": "#FFFFFF", "size": 0.11, "ty": 0.5 }],
    "label": "Behind the scenes", "labelFont": "playfair", "labelColor": "#2B2B2B",   # card
    "shrinkAt": 0.5                    # card: when the frame starts shrinking
  },
  "fx": [{ "type": "rec" | "neon" | "iris-in" | "iris-out" | "bw-pop" | "rgb" | "burst" | "zoom-in" | "zoom-out"
           | "spin-in" | "spin-out" | "freeze" | "words" | "grain"
           | "shake-zoom" | "chroma-wave" | "old-tv"            (Canva shader animations, factory/CANVA-EFFECTS.md)
           | "cut-in" | "cut-out" ("kind": flow | spin-blur | flip | chop | brush, "dur", "under": png; set by clip_render)
           , "at": 0.0, "until": 1.0, ... }]
  words items take "anim": pop | typewriter | stomp | rise | tumble | block (Canva text animations); words "card": "#333"
}
Times are seconds inside the shot.
"""
import json, math, os, subprocess, sys
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = os.path.join(ROOT, "motion-as-code", "app", "public", "fonts", "extra")
FONT_FILES = {"playfair": ("PlayfairDisplay-VF.ttf", "Bold"), "serif": ("DMSerifDisplay-Regular.ttf", None),
              "anton": ("Anton-Regular.ttf", None), "bebas": ("BebasNeue-Regular.ttf", None),
              "poppins": ("Poppins-Black.ttf", None), "poppins-bold": ("Poppins-Bold.ttf", None),
              "montserrat": ("Montserrat-VF.ttf", "Black"), "montserrat-semi": ("Montserrat-VF.ttf", "SemiBold"),
              "caveat": ("Caveat-VF.ttf", "Bold"), "mono": ("SpaceGrotesk-VF.ttf", "Medium")}
_fc = {}


def font(name, px):
    key = (name, int(px))
    if key not in _fc:
        fn, var = FONT_FILES.get(str(name).lower(), FONT_FILES["poppins"])
        f = ImageFont.truetype(os.path.join(FONTS, fn), int(px))
        if var:
            try:
                f.set_variation_by_name(var)
            except Exception:
                pass
        _fc[key] = f
    return _fc[key]


def hex_rgb(h):
    h = str(h).lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def ease(x):
    x = min(1.0, max(0.0, x))
    return 1 - (1 - x) ** 3


def back(x):  # ease-out with a small overshoot
    x = min(1.0, max(0.0, x))
    c = 1.70158
    return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2


class Reader:
    """Frames of one clip, already graded, sped and cropped to w x h (the last frame repeats after the end)."""

    def __init__(self, src, t_in, speed, w, h, dur, fps, vf=""):
        self.w, self.h = w, h
        chain = [x for x in [vf, f"setpts=(PTS-STARTPTS)/{speed}", f"fps={fps}",
                             f"scale={w}:{h}:force_original_aspect_ratio=increase", f"crop={w}:{h}", "format=rgb24"] if x]
        self.p = subprocess.Popen(["ffmpeg", "-v", "error", "-ss", str(t_in), "-t", str(dur * speed + 0.3), "-i", src,
                                   "-an", "-vf", ",".join(chain), "-f", "rawvideo", "-"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        self.last = np.zeros((h, w, 3), np.uint8)

    def next(self):
        b = self.p.stdout.read(self.w * self.h * 3)
        if len(b) == self.w * self.h * 3:
            self.last = np.frombuffer(b, np.uint8).reshape(self.h, self.w, 3).copy()
        return self.last

    def close(self):
        try:
            self.p.stdout.close()
            self.p.kill()
        except Exception:
            pass


def rounded_mask(w, h, r):
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, w - 1, h - 1], radius=r, fill=255)
    return np.asarray(m, np.float32) / 255.0


def paste(dst, img, x, y, alpha=None, opacity=1.0):
    """Alpha-paste img (h, w, 3 uint8) at x, y (top-left, may be off-frame)."""
    H, W = dst.shape[:2]
    h, w = img.shape[:2]
    x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
    if x1 <= x0 or y1 <= y0:
        return
    sub = img[y0 - y:y1 - y, x0 - x:x1 - x].astype(np.float32)
    a = np.ones(sub.shape[:2], np.float32) if alpha is None else alpha[y0 - y:y1 - y, x0 - x:x1 - x]
    a = (a * opacity)[..., None]
    d = dst[y0:y1, x0:x1].astype(np.float32)
    dst[y0:y1, x0:x1] = (sub * a + d * (1 - a)).astype(np.uint8)


def text_layer(W, H, txt, fnt, px, color, cx, cy, shadow=True, track=0, glow=None, anchor="mm"):
    """A transparent RGBA layer with one line of text centred on cx, cy (pixels)."""
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = font(fnt, px)
    if track:
        widths = [d.textlength(ch, font=f) + track for ch in txt]
        x = cx - (sum(widths) - track) / 2
        pos = []
        for ch, wd in zip(txt, widths):
            pos.append((ch, x))
            x += wd
        draw = lambda dr, fill, dx=0, dy=0: [dr.text((px_ + dx, cy + dy), ch, font=f, fill=fill, anchor="lm") for ch, px_ in pos]
    else:
        draw = lambda dr, fill, dx=0, dy=0: dr.text((cx + dx, cy + dy), txt, font=f, fill=fill, anchor=anchor)
    if shadow:
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        draw(ImageDraw.Draw(sh), (0, 0, 0, 150), 0, max(2, px // 28))
        im = Image.alpha_composite(im, sh.filter(ImageFilter.GaussianBlur(max(3, px // 14))))
    if glow:
        gl = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        draw(ImageDraw.Draw(gl), hex_rgb(glow) + (200,))
        im = Image.alpha_composite(im, gl.filter(ImageFilter.GaussianBlur(max(6, px // 8))))
    draw(ImageDraw.Draw(im), hex_rgb(color) + (255,))
    return np.asarray(im)


def over(dst, rgba, opacity=1.0, scale=1.0, cx=None, cy=None):
    """Composite a full-frame RGBA layer, optionally scaled around cx, cy."""
    if scale != 1.0:
        H, W = dst.shape[:2]
        cx = W / 2 if cx is None else cx
        cy = H / 2 if cy is None else cy
        M = np.float32([[scale, 0, cx * (1 - scale)], [0, scale, cy * (1 - scale)]])
        rgba = cv2.warpAffine(rgba, M, (W, H), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
    al = rgba[..., 3]
    rows, cols = np.flatnonzero(al.any(1)), np.flatnonzero(al.any(0))
    if not len(rows):
        return
    bb = (rows[0], rows[-1] + 1, cols[0], cols[-1] + 1)  # only blend the box that has pixels
    if bb is not None:
        y0, y1, x0, x1 = bb
        rgba, d = rgba[y0:y1, x0:x1], dst[y0:y1, x0:x1]
    else:
        d = dst
    a = rgba[..., 3:4].astype(np.float32) * (opacity / 255.0)
    d[:] = (rgba[..., :3].astype(np.float32) * a + d.astype(np.float32) * (1 - a)).astype(np.uint8)


_tl = {}


def text_pop(frame, it, t, key):
    """A word that lands at it.at: blurred and big → sharp (0.2 s), like the references' title words."""
    if not it.get("text"):
        return
    a = float(it.get("tat", it.get("at", 0))) + float(it.get("tdelay", 0.08))
    if t < a:
        return
    H, W = frame.shape[:2]
    rect = it.get("_rect", (0, 0, W, H))
    if key not in _tl:
        px = int(W * float(it.get("size", 0.11)))
        cy = rect[1] + rect[3] * float(it.get("ty", 0.5))
        cx = rect[0] + rect[2] * float(it.get("tx", 0.5))
        _tl[key] = (text_layer(W, H, it["text"], it.get("font", "playfair"), px, it.get("color", "#FFFFFF"), cx, cy,
                               track=int(it.get("track", 0)), glow=it.get("glow")), cx, cy)
    lay, cx, cy = _tl[key]
    k = (t - a) / 0.2
    if k < 1:
        e = ease(k)
        lb = cv2.GaussianBlur(lay, (0, 0), 0.1 + 9 * (1 - e)) if e < 0.9 else lay  # only the word blurs in
        over(frame, lb, opacity=e, scale=1.18 - 0.18 * e, cx=cx, cy=cy)
    else:
        over(frame, lay)



# ------------------------------------------------------------------ the older house reels' blue look (factory/IG-EFFECTS.md 6, 7)
TEAL = (43, 184, 196)


def grad_box(w, h, c0=(27, 58, 107), c1=(32, 150, 170), r=0):
    """A left-to-right navy-to-teal gradient box (RGBA)."""
    x = np.linspace(0, 1, w, dtype=np.float32)[None, :, None]
    img = np.array(c0, np.float32) * (1 - x) + np.array(c1, np.float32) * x
    img = np.repeat(img, h, axis=0)
    a = (rounded_mask(w, h, r) * 255).astype(np.uint8) if r else np.full((h, w), 255, np.uint8)
    return np.dstack([img.astype(np.uint8), a])


class Bokeh:
    """Navy-to-teal background with drifting blurred teal blobs and slowly turning arc lines."""

    def __init__(self, W, H, seed=3):
        self.W, self.H = W, H
        self.w, self.h = W // 4, H // 4
        y = np.linspace(0, 1, self.h, dtype=np.float32)[:, None, None]
        base = np.array((14, 30, 66), np.float32) * (1 - y) + np.array((24, 70, 112), np.float32) * y
        self.base = np.repeat(base, self.w, axis=1)
        rng = np.random.default_rng(seed)
        self.blobs = [(rng.uniform(0, 1), rng.uniform(0, 1), rng.uniform(0.08, 0.2), rng.uniform(-0.04, 0.04),
                       rng.uniform(-0.03, 0.03), rng.uniform(0.35, 0.8)) for _ in range(9)]

    def frame(self, t):
        acc = np.zeros((self.h, self.w), np.float32)
        for (x, y, r, vx, vy, a) in self.blobs:
            cx, cy = ((x + vx * t) % 1.2 - 0.1) * self.w, ((y + vy * t) % 1.2 - 0.1) * self.h
            cv2.circle(acc, (int(cx), int(cy)), int(r * self.w), a, -1, lineType=cv2.LINE_AA)
        acc = cv2.GaussianBlur(acc, (0, 0), self.w * 0.06)
        img = self.base + acc[..., None] * np.array(TEAL, np.float32) * 0.9
        arcs = np.zeros((self.h, self.w), np.float32)
        for i, (rr, sp) in enumerate([(0.55, 12), (0.75, -8), (0.95, 6)]):
            cv2.ellipse(arcs, (self.w // 2, int(self.h * 0.42)), (int(self.w * rr), int(self.w * rr)), t * sp + i * 70, 0, 110, 0.35, 1, cv2.LINE_AA)
        img = img + arcs[..., None] * 255
        return cv2.resize(np.clip(img, 0, 255).astype(np.uint8), (self.W, self.H), interpolation=cv2.INTER_LINEAR)


def bars_layers(W, H, fx):
    """Highlight bars: a white term on a navy-to-teal bar, one row per item (pre-rendered RGBA strips)."""
    rows = []
    fs = int(W * float(fx.get("size", 0.052)))
    f = font(fx.get("font", "poppins-bold"), fs)
    for it in fx.get("items", []):
        tw = int(ImageDraw.Draw(Image.new("RGB", (4, 4))).textlength(it["t"], font=f))
        bh, pad = int(fs * 1.35), int(fs * 0.45)
        im = Image.fromarray(grad_box(tw + pad * 2, bh), "RGBA")
        ImageDraw.Draw(im).text((pad, bh / 2), it["t"], font=f, fill=(255, 255, 255, 255), anchor="lm")
        rows.append(np.asarray(im))
    return rows

# ------------------------------------------------------------------ layouts
def layout_frames(spec):
    L, W, H, fps, dur = spec["layout"], spec["W"], spec["H"], spec["fps"], spec["dur"]
    kind, items = L["kind"], L["items"]
    bg = np.zeros((H, W, 3), np.uint8)
    bg[:] = hex_rgb(L.get("bg", "#000000"))
    n = len(items)
    rects = []
    if kind == "panels":
        g = int(W * 0.008)
        ph = (H - g * (n - 1)) // n
        rects = [(0, i * (ph + g), W, ph) for i in range(n)]
    elif kind == "grid":
        m, g = int(W * 0.06), int(W * 0.03)
        cols = 2
        rows = math.ceil(n / cols)
        cw = (W - 2 * m - g) // 2
        ch = min(int(cw * 1.78), (H - 2 * int(H * 0.08) - g * (rows - 1)) // rows)
        top = (H - rows * ch - (rows - 1) * g) // 2
        rects = [(m + (i % cols) * (cw + g), top + (i // cols) * (ch + g), cw, ch) for i in range(n)]
    elif kind == "collage":
        # first item fills the frame (dimmed); the others pop in as bordered prints, scattered like a scrapbook
        rects = [(0, 0, W, H)]
        spots = [(0.06, 0.1, -4), (0.4, 0.22, 3), (0.1, 0.46, 2), (0.42, 0.56, -3), (0.2, 0.3, -1), (0.36, 0.06, 4)]
        for i in range(1, n):
            sx, sy, ang = spots[(i - 1) % len(spots)]
            it = items[i]
            w = int(W * float(it.get("w", 0.52)))
            h = int(w * float(it.get("aspect", 1.25)))
            rects.append((int(W * float(it.get("x", sx))), int(H * float(it.get("y", sy))), w, h, float(it.get("angle", ang))))
    elif kind == "card":
        rects = [(0, 0, W, H)]
    elif kind == "bokeh":  # a clip on a glowing rounded card over the blue bokeh, a title in a gradient box below
        cw = int(W * float(L.get("cardW", 0.7)))
        ch = int(cw * float(L.get("cardAspect", 0.8)))
        rects = [((W - cw) // 2, int(H * float(L.get("cardY", 0.34))) - ch // 2, cw, ch)]
        bk = Bokeh(W, H)
    for it, r in zip(items, rects):
        it["_rect"] = r[:4]
    readers = [Reader(it["src"], it.get("in", 0), it.get("speed", 1), r[2], r[3], dur, fps, it.get("vf", "")) for it, r in zip(items, rects)]
    masks = {}
    total = int(round(dur * fps))
    for fi in range(total):
        t = fi / fps
        fr = bg.copy()
        if kind == "panels":
            for i, (it, r, rd) in enumerate(zip(items, rects, readers)):
                a = float(it.get("at", 0))
                img = rd.next() if t >= a - 1e-6 else None
                if img is None:
                    continue
                k = ease((t - a) / 0.18)
                dx = int((1 - k) * W * (0.35 if i % 2 == 0 else -0.35))
                paste(fr, img, r[0] + dx, r[1], opacity=min(1.0, 0.3 + k))
        elif kind == "grid":
            rad = int(W * 0.035)
            for i, (it, r, rd) in enumerate(zip(items, rects, readers)):
                a = float(it.get("at", 0))
                if t < a:
                    continue
                img = rd.next()
                k = back((t - a) / 0.22)
                s = 0.78 + 0.22 * k
                w, h = max(2, int(r[2] * s)), max(2, int(r[3] * s))
                if (w, h) not in masks:
                    masks[(w, h)] = rounded_mask(w, h, rad)
                im2 = cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA)
                paste(fr, im2, r[0] + (r[2] - w) // 2, r[1] + (r[3] - h) // 2, masks[(w, h)], opacity=min(1.0, ease((t - a) / 0.12)))
        elif kind == "collage":
            base = readers[0].next()
            dim = float(L.get("dim", 0.55))
            fr[:] = (cv2.GaussianBlur(base, (0, 0), float(L.get("blur", 0))) if L.get("blur") else base) * dim
            for i in range(1, n):
                it, r, rd = items[i], rects[i], readers[i]
                a = float(it.get("at", 0))
                if t < a:
                    continue
                img = rd.next()
                k = back((t - a) / 0.2)
                bw = int(W * 0.018)
                card = cv2.copyMakeBorder(img, bw, bw, bw, int(bw * 1.0), cv2.BORDER_CONSTANT, value=hex_rgb(L.get("border", "#F3EBDD")))
                s = 1.25 - 0.25 * k
                ang = r[4] * (0.4 + 0.6 * k) if len(r) > 4 else 0
                h0, w0 = card.shape[:2]
                M = cv2.getRotationMatrix2D((w0 / 2, h0 / 2), ang, s)
                cosv, sinv = abs(M[0, 0]), abs(M[0, 1])
                nw, nh = int(h0 * sinv + w0 * cosv), int(h0 * cosv + w0 * sinv)
                M[0, 2] += nw / 2 - w0 / 2
                M[1, 2] += nh / 2 - h0 / 2
                rgba = cv2.warpAffine(np.dstack([card, np.full(card.shape[:2], 255, np.uint8)]), M, (nw, nh), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
                al = rgba[..., 3].astype(np.float32) / 255
                sh = cv2.GaussianBlur(al, (0, 0), W * 0.01) * 0.55
                cx, cy = r[0] + r[2] // 2, r[1] + r[3] // 2
                x0, y0 = cx - nw // 2, cy - nh // 2
                paste(fr, np.zeros_like(rgba[..., :3]), x0 + int(W * 0.008), y0 + int(W * 0.012), sh, opacity=min(1, ease((t - a) / 0.1)))
                paste(fr, rgba[..., :3], x0, y0, al, opacity=min(1, ease((t - a) / 0.08)))
        elif kind == "card":
            img = readers[0].next()
            s0 = float(L.get("shrinkAt", 0.4))
            k = ease((t - s0) / 0.45) if t > s0 else 0.0
            if k <= 0:
                fr = img.copy()
            else:
                s = 1 - 0.3 * k
                w, h = int(W * s), int(H * s)
                rad = int(W * 0.05 * k)
                key = (w, h, rad)
                if key not in masks:
                    masks.clear()
                    masks[key] = rounded_mask(w, h, max(1, rad))
                cy = int(H * (0.5 - 0.06 * k))
                sh = cv2.GaussianBlur(masks[key], (0, 0), W * 0.015) * 0.35 * k
                paste(fr, np.zeros((h, w, 3), np.uint8), (W - w) // 2, cy - h // 2 + int(W * 0.015), sh)
                paste(fr, cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA), (W - w) // 2, cy - h // 2, masks[key])
                if L.get("label") and k > 0.6:
                    key2 = "card_label"
                    if key2 not in _tl:
                        _tl[key2] = text_layer(W, H, L["label"], L.get("labelFont", "playfair"), int(W * 0.07), L.get("labelColor", "#2B2B2B"),
                                               W / 2, H * 0.915, shadow=False)
                    over(fr, _tl[key2], opacity=ease((k - 0.6) / 0.4))
        elif kind == "bokeh":
            fr = bk.frame(t)
            r = rects[0]
            img = readers[0].next()
            k = back(t / 0.3)
            s_ = 0.85 + 0.15 * k
            w, h = max(2, int(r[2] * s_)), max(2, int(r[3] * s_))
            if (w, h) not in masks:
                masks[(w, h)] = rounded_mask(w, h, int(W * 0.04))
            x0, y0 = r[0] + (r[2] - w) // 2, r[1] + (r[3] - h) // 2
            pad = int(W * 0.06)
            gm = np.zeros((h + 2 * pad, w + 2 * pad), np.float32)
            gm[pad:pad + h, pad:pad + w] = masks[(w, h)]
            glow = cv2.GaussianBlur(gm, (0, 0), W * 0.025) * min(1, t / 0.2)
            gcol = np.zeros((h + 2 * pad, w + 2 * pad, 3), np.uint8)
            gcol[:] = (120, 230, 240)
            paste(fr, gcol, x0 - pad, y0 - pad, glow, opacity=0.8)
            paste(fr, cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA), x0, y0, masks[(w, h)], opacity=min(1.0, t / 0.12))
            ta = float(L.get("titleAt", 0.25))
            if L.get("title") and t >= ta:
                if "bk_title" not in _tl:
                    fs = int(W * float(L.get("titleSize", 0.13)))
                    f = font("poppins", fs)
                    tw = int(ImageDraw.Draw(Image.new("RGB", (4, 4))).textlength(L["title"], font=f))
                    tp = int(fs * 0.35)
                    im = Image.fromarray(grad_box(tw + tp * 2, int(fs * 1.3), r=int(fs * 0.08)), "RGBA")
                    ImageDraw.Draw(im).text((tp, int(fs * 0.65)), L["title"], font=f, fill=(255, 255, 255, 255), anchor="lm")
                    _tl["bk_title"] = np.asarray(im).copy()
                box = _tl["bk_title"]
                bh, bw = box.shape[:2]
                k2 = ease((t - ta) / 0.16)
                bx = int((W - bw) / 2 - (1 - k2) * W * 0.3)
                by = int(H * float(L.get("titleY", 0.7))) - bh // 2
                b2 = box
                if k2 < 1:
                    b2 = cv2.blur(box, (max(1, int((1 - k2) * W * 0.08)), 1))
                g0 = ta + 0.45
                if g0 <= t < g0 + 0.5:  # a glint sweeps across the box
                    b2 = b2.copy()
                    gx = ((t - g0) / 0.5) * (bw + bh) - bh
                    yy, xx = np.mgrid[0:bh, 0:bw]
                    band = np.clip(1 - np.abs((xx - gx) + (yy - bh / 2) * 0.5) / (bh * 0.25), 0, 1) * (b2[..., 3] > 0)
                    b2[..., :3] = np.clip(b2[..., :3] + band[..., None] * 140, 0, 255).astype(np.uint8)
                paste(fr, b2[..., :3], bx, by, b2[..., 3] / 255.0, opacity=min(1, k2 * 1.5))
                if L.get("lead"):
                    if "bk_lead" not in _tl:
                        _tl["bk_lead"] = text_layer(W, H, L["lead"], "poppins-bold", int(W * 0.045), "#FFFFFF",
                                                    (W - bw) / 2 + W * 0.01, by - W * 0.035, shadow=False, anchor="lm")
                    over(fr, _tl["bk_lead"], opacity=k2)
        for i, it in enumerate(items):
            if t >= float(it.get("at", 0)):
                text_pop(fr, it, t, f"L{i}")
        yield fr
    for rd in readers:
        rd.close()


def base_frames(spec):
    W, H, fps = spec["W"], spec["H"], spec["fps"]
    rd = Reader(spec["base"], 0, 1, W, H, spec["dur"], fps)
    for _ in range(int(round(spec["dur"] * fps))):
        yield rd.next().copy()
    rd.close()


# ------------------------------------------------------------------ per-shot effects
def rec_overlay(W, H, t, f):
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    m, L, lw = int(W * 0.06), int(W * 0.09), max(3, W // 300)
    for (x, y, sx, sy) in [(m, int(H * 0.08), 1, 1), (W - m, int(H * 0.08), -1, 1), (m, int(H * 0.9), 1, -1), (W - m, int(H * 0.9), -1, -1)]:
        d.line([(x, y), (x + sx * L, y)], fill=(255, 255, 255, 230), width=lw)
        d.line([(x, y), (x, y + sy * L)], fill=(255, 255, 255, 230), width=lw)
    fs = int(W * 0.04)
    if int(t * 2) % 2 == 0:
        d.ellipse([m + L * 0.25, H * 0.08 + L * 0.3, m + L * 0.25 + fs * 0.7, H * 0.08 + L * 0.3 + fs * 0.7], fill=(235, 40, 40, 255))
    d.text((m + L * 0.25 + fs * 0.95, H * 0.08 + L * 0.3 - fs * 0.12), "REC", font=font("poppins-bold", fs), fill=(255, 255, 255, 240))
    fr = int(f) % 30
    sec = int(t + 4)
    d.text((W - m - L * 0.25, H * 0.08 + L * 0.3 - fs * 0.12), f"00:00:{sec:02d}:{fr:02d}", font=font("mono", int(fs * 0.85)), fill=(255, 255, 255, 230), anchor="ra")
    d.text((m + L * 0.25, H * 0.9 - L * 0.3 - fs * 0.9), "4K  30P", font=font("mono", int(fs * 0.75)), fill=(255, 255, 255, 220))
    d.text((W - m - L * 0.25, H * 0.9 - L * 0.3 - fs * 0.9), "ISO 800  1/60", font=font("mono", int(fs * 0.75)), fill=(255, 255, 255, 220), anchor="ra")
    c = (W // 2, H // 2)
    cs = int(W * 0.025)
    d.line([(c[0] - cs, c[1]), (c[0] + cs, c[1])], fill=(255, 255, 255, 150), width=2)
    d.line([(c[0], c[1] - cs), (c[0], c[1] + cs)], fill=(255, 255, 255, 150), width=2)
    return np.asarray(im)


def neon_layer(W, H, fx, k, pulse):
    x0, y0, x1, y1 = [float(v) for v in fx.get("box", [0.14, 0.2, 0.86, 0.72])]
    x0, x1, y0, y1 = x0 * W, x1 * W, y0 * H, y1 * H
    r = W * 0.06
    col = hex_rgb(fx.get("color", "#FFD27A"))
    # the perimeter as points, traced up to share k
    pts = []
    for (ax, ay, bx, by) in [(x0 + r, y0, x1 - r, y0), (x1, y0 + r, x1, y1 - r), (x1 - r, y1, x0 + r, y1), (x0, y1 - r, x0, y0 + r)]:
        for s in np.linspace(0, 1, 40):
            pts.append((ax + (bx - ax) * s, ay + (by - ay) * s))
    ck = ("neon", id(fx), k >= 1)
    if k >= 1 and ck in _tl:
        base_glow, core, out0 = _tl[ck]
        out = out0.copy()
        out[..., 3] = np.maximum(np.minimum(255, base_glow * (2.2 + 0.6 * pulse)), core).astype(np.uint8)
        return out
    n = max(2, int(len(pts) * k))
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if k >= 1:
        d.rounded_rectangle([x0, y0, x1, y1], radius=r, outline=col + (255,), width=max(4, W // 200))
    else:
        d.line(pts[:n], fill=col + (255,), width=max(4, W // 200), joint="curve")
    glow = im.filter(ImageFilter.GaussianBlur(W * 0.012))
    a = np.asarray(glow).astype(np.float32)
    a[..., 3] = np.minimum(255, a[..., 3] * (2.2 + 0.6 * pulse))
    core = np.asarray(im).astype(np.float32)
    out = a.copy()
    al = core[..., 3:4] / 255
    out[..., :3] = core[..., :3] * al + a[..., :3] * (1 - al)
    out[..., 3] = np.maximum(a[..., 3], core[..., 3])
    out[..., :3][core[..., 3] > 0] = np.minimum(255, np.array(col) * 0.4 + 255 * 0.6)
    out = out.astype(np.uint8)
    if k >= 1:
        _tl[ck] = (np.asarray(glow)[..., 3].astype(np.float32), core[..., 3], out)
    return out


def radial_blur(img, amount, cx, cy, steps=6):
    H, W = img.shape[:2]
    acc = img.astype(np.float32)
    for i in range(1, steps):
        s = 1 + amount * i / steps
        M = np.float32([[s, 0, cx * (1 - s)], [0, s, cy * (1 - s)]])
        acc += cv2.warpAffine(img, M, (W, H), borderMode=cv2.BORDER_REFLECT).astype(np.float32)
    return (acc / steps).astype(np.uint8)


# ------------------------------------------------------------------ Canva-style effects (factory/CANVA-EFFECTS.md)
# The owner's Canva reference reel (12 Dec 2026) plus Canva's own effect names: shader animations (Shake Zoom, Chroma
# Wave, Old TV, Brush Slide), text animations (Typewriter, Stomp, Rise, Tumble, Block) and its liquid / spin / flip /
# tile cuts. Cuts are drawn on the shots' own edge frames ("cut-in" / "cut-out", added by clip_render.mjs), so the reel
# still joins with a hard cut and the timing of every shot stays the same.
CANVA_CUTS = {"flow": ("in", "out"), "spin-blur": ("in", "out"), "flip": ("in", "out"), "chop": ("in",), "brush": ("in",)}
_cache = {}


def shift_layer(rgba, dx, dy, ang=0.0, scale=1.0, cx=None, cy=None):
    """Move / rotate / scale a full-frame RGBA layer around cx, cy."""
    H, W = rgba.shape[:2]
    cx = W / 2 if cx is None else cx
    cy = H / 2 if cy is None else cy
    M = cv2.getRotationMatrix2D((cx, cy), ang, scale)
    M[0, 2] += dx
    M[1, 2] += dy
    return cv2.warpAffine(rgba, M, (W, H), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))


def _grid(W, H):
    if ("grid", W, H) not in _cache:
        xs, ys = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
        _cache[("grid", W, H)] = (xs, ys)
    return _cache[("grid", W, H)]


def chroma_split(fr, s):
    """Red left, blue right by s pixels (the colour fringe of Canva's chroma / spin looks)."""
    s = int(s)
    if s:
        fr[..., 0] = np.roll(fr[..., 0], -s, axis=1)
        fr[..., 2] = np.roll(fr[..., 2], s, axis=1)
    return fr


def motion_blur(img, length, vertical=False):
    n = max(1, int(length)) | 1
    if n < 3:
        return img
    k = np.zeros((n, n), np.float32)
    if vertical:
        k[:, n // 2] = 1.0 / n
    else:
        k[n // 2, :] = 1.0 / n
    return cv2.filter2D(img, -1, k, borderType=cv2.BORDER_REFLECT)


def flow_frame(fr, p, t):
    """Canva-style liquid melt: the picture bends into horizontal waves, smears and splits colour."""
    H, W = fr.shape[:2]
    xs, ys = _grid(W, H)
    amp, lam = W * 0.07 * p, H * 0.16
    mx = xs + amp * np.sin(ys / lam * 2 * math.pi + t * 9)
    my = ys + amp * 0.45 * np.sin(xs / (W * 0.5) * 2 * math.pi + t * 6)
    out = cv2.remap(fr, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    out = motion_blur(out, W * 0.06 * p)
    return chroma_split(out, W * 0.012 * p)


def spin_blur_frame(fr, p, sign=1):
    """A spinning zoom blur with a colour fringe (the reference reel's 11.2 s cut, Canva's spin looks)."""
    H, W = fr.shape[:2]
    acc = np.zeros(fr.shape, np.float32)
    n = 7
    for i in range(n):
        M = cv2.getRotationMatrix2D((W / 2, H / 2), sign * 75 * p * (1 - i / (n + 2)), 1 + 0.4 * p)
        acc += cv2.warpAffine(fr, M, (W, H), borderMode=cv2.BORDER_REFLECT)
    out = (acc / n).astype(np.uint8)
    return chroma_split(out, W * 0.02 * p)


def card_quad(W, H, theta, shrink):
    """The four corners of the frame turned theta degrees about its vertical axis, scaled to shrink."""
    c, s = math.cos(math.radians(theta)), math.sin(math.radians(theta))
    hw, hh = W / 2 * shrink, H / 2 * shrink
    near, far = 1 + 0.22 * abs(s), 1 - 0.22 * abs(s)  # the edge that turns towards us grows
    lx, rx = W / 2 - hw * c, W / 2 + hw * c
    lh, rh = (hh * far, hh * near) if theta > 0 else (hh * near, hh * far)
    return np.float32([[lx, H / 2 - lh], [rx, H / 2 - rh], [rx, H / 2 + rh], [lx, H / 2 + lh]])


def flip_frame(fr, theta, shrink):
    """The shot as a card turning in 3D over black, with fading ghost copies trailing it (reference 13.3 s)."""
    H, W = fr.shape[:2]
    src = np.float32([[0, 0], [W, 0], [W, H], [0, H]])
    out = np.zeros_like(fr)
    if ("card", W, H) not in _cache:
        _cache[("card", W, H)] = (rounded_mask(W, H, int(W * 0.06)) * 255).astype(np.uint8)
    m0 = _cache[("card", W, H)]
    for g, op in ((3, 0.18), (2, 0.3), (1, 0.45), (0, 1.0)):  # ghosts first, the card on top
        th = theta - math.copysign(14 * g, theta) if theta else 0
        if abs(th) >= 89.5:
            continue
        M = cv2.getPerspectiveTransform(src, card_quad(W, H, th, shrink))
        img = cv2.warpPerspective(fr, M, (W, H))
        m = cv2.warpPerspective(m0, M, (W, H)).astype(np.float32)[..., None] / 255 * op
        out = (img * m + out * (1 - m)).astype(np.uint8)
        if g == 0:  # a thin glass edge on the card
            q = card_quad(W, H, th, shrink).astype(np.int32)
            cv2.polylines(out, [q], True, (235, 235, 235), max(2, W // 400), cv2.LINE_AA)
    return out


def chop_frame(fr, under, p, seed=3):
    """Canva-style tile cut: the new shot arrives as flying tiles that land over the old frame (reference 17.8 s)."""
    H, W = fr.shape[:2]
    out = (under.astype(np.float32) * (1 - 0.25 * min(1, p * 2))).astype(np.uint8)
    rng = np.random.default_rng(seed)
    cols, rows = 3, 5
    tw, th = W // cols, H // rows
    tiles = [(c, r) for r in range(rows) for c in range(cols)]
    order = rng.permutation(len(tiles))
    for oi in order:
        c, r = tiles[oi]
        delay = (oi % 7) / 7 * 0.55
        q = ease((p - delay) / 0.45)
        if q <= 0:
            continue
        dx, dy = rng.uniform(-0.7, 0.7) * W * (1 - q), rng.uniform(-0.5, 0.5) * H * (1 - q)
        ang, sc = rng.uniform(-40, 40) * (1 - q), 0.55 + 0.45 * q
        x0, y0 = c * tw, r * th
        tile = fr[y0:y0 + th, x0:x0 + tw]
        cx, cy = x0 + tw / 2 + dx, y0 + th / 2 + dy
        M = cv2.getRotationMatrix2D((tw / 2, th / 2), ang, sc)
        M[0, 2] += cx - tw / 2
        M[1, 2] += cy - th / 2
        img = cv2.warpAffine(tile, M, (W, H))
        m2 = cv2.warpAffine(np.full((th, tw), 255, np.uint8), M, (W, H)).astype(np.float32) / 255
        if q < 1:  # a soft shadow under a flying tile
            sh = cv2.GaussianBlur(m2, (0, 0), W * 0.01)[..., None]
            out = (out * (1 - 0.35 * sh * (1 - q))).astype(np.uint8)
        m = m2[..., None]
        out = (img * m + out * (1 - m)).astype(np.uint8)
    return out


def brush_frame(fr, under, p, t):
    """Canva's Brush Slide: the new shot is painted in by a ragged brush stroke sweeping left to right."""
    H, W = fr.shape[:2]
    key = ("brush", W, H)
    if key not in _cache:
        rng = np.random.default_rng(11)
        rag = cv2.GaussianBlur(rng.normal(0, 1, (H, 1)).astype(np.float32), (0, 0), H * 0.01)[:, 0]
        bristle = cv2.GaussianBlur(rng.normal(0, 1, (H, 1)).astype(np.float32), (0, 0), 1.5)[:, 0]
        _cache[key] = (rag / (np.abs(rag).max() + 1e-6), bristle / (np.abs(bristle).max() + 1e-6))
    rag, bristle = _cache[key]
    front = (p * 1.35 - 0.2) * W + rag * W * 0.08 + bristle * W * 0.03
    xs, _ = _grid(W, H)
    m = np.clip((front[:, None] - xs) / (W * 0.05), 0, 1)[..., None]
    paint = motion_blur(fr, W * 0.05 * (1 - p))
    return (paint * m + under * (1 - m)).astype(np.uint8)


def old_tv(fr, t, fi, strength=1.0):
    """Canva's Old TV: washed colour, scanlines, noise, vignette, a rolling flicker and the odd tear line."""
    H, W = fr.shape[:2]
    key = ("tv", W, H)
    if key not in _cache:
        ys = np.arange(H)[:, None]
        scan = np.where((ys // 3) % 2 == 0, 1.0, 0.8).astype(np.float32)
        yy, xx = np.ogrid[:H, :W]
        vig = 1 - 0.55 * (((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2) / 2
        _cache[key] = (scan, np.clip(vig, 0.3, 1).astype(np.float32))
    scan, vig = _cache[key]
    f = fr.astype(np.float32)
    g = f.mean(axis=2, keepdims=True)
    f = f * (1 - 0.55 * strength) + g * 0.55 * strength
    f = f * (0.96 + 0.04 * math.sin(fi * 2.1))
    f *= (1 - strength + strength * scan)[..., None]
    f *= (1 - strength + strength * vig)[..., None]
    rng = np.random.default_rng(fi)
    n = cv2.resize(rng.normal(0, 16 * strength, (H // 3, W // 3)).astype(np.float32), (W, H))
    f += n[..., None]
    out = np.clip(f, 0, 255).astype(np.uint8)
    if fi % 11 in (0, 1):  # a tear: one band slips sideways for two frames
        y0 = int((fi * 0.37 % 1) * H * 0.8)
        band = slice(y0, y0 + int(H * 0.04))
        out[band] = np.roll(out[band], int(W * 0.04 * strength), axis=1)
    return out


def chroma_wave(fr, t, e):
    """Canva's Chroma Wave: red and blue ripple sideways in a wave down the frame."""
    H, W = fr.shape[:2]
    xs, ys = _grid(W, H)
    dx = W * 0.02 * e * np.sin(ys / (H * 0.22) * 2 * math.pi + t * 12)
    out = fr.copy()
    out[..., 0] = cv2.remap(fr[..., 0], xs + dx, ys, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    out[..., 2] = cv2.remap(fr[..., 2], xs - dx, ys, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    return out


def word_anim(fr, w, key, t, wa, W, H, default_font="montserrat"):
    """One timed word with a Canva text animation: pop (default), typewriter, stomp, rise, tumble, block."""
    anim = w.get("anim", "pop")
    px = int(W * float(w.get("size", 0.12)))
    cx, cy = W * float(w.get("x", 0.5)), H * float(w.get("y", 0.5))
    fnt, col, txt = w.get("font", default_font), w.get("color", "#FFFFFF"), str(w["t"])
    k = t - wa
    if anim == "typewriter":  # letters appear one by one from the left, the line stays where it will end
        cps = float(w.get("cps", 16))
        n = min(len(txt), int(k * cps) + 1)
        fk = (key, "tw", n)
        if fk not in _tl:
            full = ImageDraw.Draw(Image.new("RGBA", (8, 8))).textlength(txt, font=font(fnt, px))
            _tl[fk] = text_layer(W, H, txt[:n], fnt, px, col, cx - full / 2, cy, glow=w.get("glow"), anchor="lm")
        over(fr, _tl[fk])
        return
    if key not in _tl:
        _tl[key] = text_layer(W, H, txt, fnt, px, col, cx, cy, track=int(w.get("track", 0)), glow=w.get("glow"))
    lay = _tl[key]
    if anim == "stomp":  # crashes in from huge and shakes the frame on landing
        e = ease(k / 0.16)
        if k > 0.16 and k < 0.45:
            amt = int(W * 0.012 * (1 - (k - 0.16) / 0.29) * (1 if int(k * 60) % 2 else -1))
            fr[:] = np.roll(fr, amt, axis=0)
        over(fr, lay, opacity=min(1, e * 2), scale=2.4 - 1.4 * e, cx=cx, cy=cy)
    elif anim == "rise":  # the line lifts into place while it fades in
        e = ease(k / 0.35)
        over(fr, shift_layer(lay, 0, H * 0.05 * (1 - e)), opacity=e)
    elif anim == "tumble":  # falls in upside down from above and settles upright
        e = back(k / 0.45)
        over(fr, shift_layer(lay, 0, -H * 0.12 * (1 - min(1, e)), ang=180 * (1 - min(1, e)), cx=cx, cy=cy), opacity=min(1, k / 0.12))
    elif anim == "block":  # a coloured block sweeps across and leaves the text behind it
        al = lay[..., 3]
        rows, cols = np.flatnonzero(al.any(1)), np.flatnonzero(al.any(0))
        if not len(rows):
            return
        y0, y1, x0, x1 = rows[0], rows[-1], cols[0], cols[-1]
        pad = int(px * 0.15)
        bc = hex_rgb(w.get("block", "#F5C400"))
        a1, a2 = ease(k / 0.18), ease((k - 0.18) / 0.18)
        if k >= 0.18:
            over(fr, lay)
        bx0 = x0 - pad + (x1 - x0 + 2 * pad) * a2
        bx1 = x0 - pad + (x1 - x0 + 2 * pad) * a1
        if bx1 > bx0:
            cv2.rectangle(fr, (int(bx0), int(y0 - pad)), (int(bx1), int(y1 + pad)), bc, -1)
    else:  # pop: blur-free scale settle (the older default)
        e = ease(k / 0.18)
        over(fr, lay, opacity=e, scale=1.12 - 0.12 * e, cx=cx, cy=cy)


def load_under(path, W, H):
    if not path:
        return None
    if ("under", path) not in _cache:
        im = cv2.imread(path)
        _cache[("under", path)] = None if im is None else cv2.cvtColor(cv2.resize(im, (W, H)), cv2.COLOR_BGR2RGB)
    return _cache[("under", path)]


def apply_fx(frames, spec):
    W, H, fps, dur = spec["W"], spec["H"], spec["fps"], spec["dur"]
    fxs = spec.get("fx", [])
    frozen = {}
    rng = np.random.default_rng(7)
    for fi, fr in enumerate(frames):
        t = fi / fps
        for j, fx in enumerate(fxs):
            ty = fx["type"]
            a = float(fx.get("at", 0))
            b = float(fx.get("until", dur))
            if ty == "freeze":
                hold = float(fx.get("hold", 1.0))
                if a <= t < a + hold:
                    if j not in frozen:
                        frozen[j] = fr.copy()
                    fr[:] = frozen[j]
                    k = t - a
                    if k < 0.07:
                        fr[:] = np.clip(fr.astype(np.int16) + int(200 * (1 - k / 0.07)), 0, 255).astype(np.uint8)
                    g = cv2.cvtColor(fr, cv2.COLOR_RGB2GRAY)
                    fr[:] = (fr * 0.55 + np.dstack([g] * 3) * 0.45).astype(np.uint8)
                    key = f"tag{j}"
                    if key not in _tl:
                        im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
                        d = ImageDraw.Draw(im)
                        f1, f2 = font("montserrat", int(W * 0.075)), font("caveat", int(W * 0.06))
                        tx, ty_ = W * float(fx.get("x", 0.08)), H * float(fx.get("y", 0.7))
                        tw = d.textlength(fx.get("tag", ""), font=f1)
                        d.rounded_rectangle([tx - W * 0.03, ty_ - W * 0.025, tx + tw + W * 0.03, ty_ + W * 0.1], radius=W * 0.02, fill=hex_rgb(fx.get("color", "#F2C66D")) + (255,))
                        d.text((tx, ty_), fx.get("tag", ""), font=f1, fill=(20, 20, 20, 255))
                        if fx.get("name"):
                            d.text((tx + W * 0.01, ty_ - W * 0.085), fx["name"], font=f2, fill=(255, 255, 255, 255))
                        _tl[key] = np.asarray(im)
                    kk = ease((k - 0.05) / 0.2)
                    sh = np.roll(_tl[f"tag{j}"], int(-(1 - kk) * W * 0.4), axis=1) if kk < 1 else _tl[f"tag{j}"]
                    over(fr, sh, opacity=kk)
                continue
            if not (a - 1e-6 <= t < b):
                continue
            k = (t - a)
            if ty == "rec":
                over(fr, rec_overlay(W, H, k, fi))
            elif ty == "neon":
                sweep = float(fx.get("sweep", 0.5))
                over(fr, neon_layer(W, H, fx, min(1, ease(k / sweep)), 0.5 + 0.5 * math.sin(k * 7)))
            elif ty in ("iris-in", "iris-out"):
                d = float(fx.get("dur", 0.4))
                p = ease(k / d) if ty == "iris-in" else 1 - ease((t - (b - d)) / d)
                if ty == "iris-out" and t < b - d:
                    p = 1
                rad = p * math.hypot(W, H) / 2
                m = np.zeros((H, W), np.uint8)
                cx, cy = int(W * float(fx.get("cx", 0.5))), int(H * float(fx.get("cy", 0.5)))
                cv2.circle(m, (cx, cy), int(rad), 255, -1, lineType=cv2.LINE_AA)
                if p < 1:
                    ring = np.zeros_like(m)
                    cv2.circle(ring, (cx, cy), int(rad), 255, max(6, W // 90), lineType=cv2.LINE_AA)
                    fr[:] = (fr * (m[..., None] / 255.0)).astype(np.uint8)
                    fr[ring > 0] = (fr[ring > 0] * 0.4 + 30).astype(np.uint8)
            elif ty == "bw-pop":  # B&W until "pop", a white flash, then colour
                pop = float(fx.get("pop", b))
                if t < pop:
                    g = cv2.cvtColor(fr, cv2.COLOR_RGB2GRAY)
                    g = cv2.convertScaleAbs(g, alpha=1.15, beta=-10)
                    fr[:] = np.dstack([g] * 3)
                elif t < pop + 0.1:
                    fr[:] = np.clip(fr.astype(np.int16) + int(180 * (1 - (t - pop) / 0.1)), 0, 255).astype(np.uint8)
            elif ty == "rgb":  # impact: RGB split + shake, decaying
                e = max(0.0, 1 - k / max(0.05, b - a))
                s = int(W * 0.012 * e)
                dx, dy = int(rng.integers(-1, 2) * W * 0.015 * e), int(rng.integers(-1, 2) * W * 0.015 * e)
                fr[:] = np.roll(fr, (dy, dx), axis=(0, 1))
                if s:
                    fr[..., 0] = np.roll(fr[..., 0], s, axis=1)
                    fr[..., 2] = np.roll(fr[..., 2], -s, axis=1)
            elif ty == "burst":  # a light burst from the centre opens the shot (ref6)
                d = float(fx.get("dur", 0.5))
                p = ease(k / d)
                yy, xx = np.ogrid[:H, :W]
                r = np.sqrt((xx - W * 0.5) ** 2 + (yy - H * float(fx.get("cy", 0.45))) ** 2) / (math.hypot(W, H) / 2)
                reveal = np.clip((p * 1.4 - r) / 0.25, 0, 1)[..., None]
                glow = np.clip(1 - np.abs(r - p * 1.2) / 0.25, 0, 1)[..., None] * (1 - p) * 1.4
                col = np.array(hex_rgb(fx.get("color", "#FFD9A0")), np.float32)
                fr[:] = np.clip(fr * reveal + col * glow, 0, 255).astype(np.uint8)
            elif ty in ("zoom-in", "zoom-out"):
                d = float(fx.get("dur", 0.25))
                p = (1 - ease(k / d)) if ty == "zoom-in" else ease((t - (b - d)) / d)
                if ty == "zoom-out" and t < b - d:
                    continue
                if p > 0.01:
                    s = 1 + float(fx.get("amount", 0.5)) * p
                    M = np.float32([[s, 0, W / 2 * (1 - s)], [0, s, H / 2 * (1 - s)]])
                    fr[:] = radial_blur(cv2.warpAffine(fr, M, (W, H), borderMode=cv2.BORDER_REFLECT), 0.12 * p, W / 2, H / 2)
            elif ty in ("spin-in", "spin-out"):
                d = float(fx.get("dur", 0.25))
                p = (1 - ease(k / d)) if ty == "spin-in" else ease((t - (b - d)) / d)
                if ty == "spin-out" and t < b - d:
                    continue
                if p > 0.01:
                    ang = (-1 if ty == "spin-in" else 1) * 90 * p
                    acc = np.zeros_like(fr, np.float32)
                    for i in range(5):
                        M = cv2.getRotationMatrix2D((W / 2, H / 2), ang * (1 - i * 0.08), 1 + 0.3 * p)
                        acc += cv2.warpAffine(fr, M, (W, H), borderMode=cv2.BORDER_REFLECT)
                    fr[:] = (acc / 5).astype(np.uint8)
            elif ty == "words":  # timed words: [{t, at, until, x, y, size, font, color, track, anim}]
                if fx.get("card"):  # a flat colour title card under the words (the Canva reel's text-only intro)
                    fr[:] = np.array(hex_rgb(fx["card"]), np.uint8)
                for wi, w in enumerate(fx.get("items", [])):
                    wa, wb = float(w.get("at", a)), float(w.get("until", b))
                    if wa <= t < wb:
                        word_anim(fr, w, f"w{j}_{wi}", t, wa, W, H, fx.get("font", "montserrat"))
            elif ty == "shake-zoom":  # Canva Shake Zoom: a punch-in that shakes and settles
                d = float(fx.get("dur", 0.4))
                if k < d:
                    p = 1 - ease(k / d)
                    s_ = 1 + float(fx.get("amount", 0.18)) * p
                    dx, dy = rng.uniform(-1, 1) * W * 0.025 * p, rng.uniform(-1, 1) * W * 0.025 * p
                    M = np.float32([[s_, 0, W / 2 * (1 - s_) + dx], [0, s_, H / 2 * (1 - s_) + dy]])
                    fr[:] = radial_blur(cv2.warpAffine(fr, M, (W, H), borderMode=cv2.BORDER_REFLECT), 0.06 * p, W / 2, H / 2)
            elif ty == "chroma-wave":  # Canva Chroma Wave: decays over "dur" unless "hold": true
                d = float(fx.get("dur", 0.6))
                e = 1.0 if fx.get("hold") else 1 - ease(k / d)
                if e > 0.02:
                    fr[:] = chroma_wave(fr, t, e * float(fx.get("amount", 1)))
            elif ty == "old-tv":  # Canva Old TV over the whole window
                fr[:] = old_tv(fr, t, fi, float(fx.get("amount", 1)))
            elif ty in ("cut-in", "cut-out"):  # Canva-style cuts on the shot's edge frames (set by clip_render.mjs)
                kind, d = fx.get("kind"), float(fx.get("dur", 0.3))
                if ty == "cut-in":
                    if k >= d:
                        continue
                    p = 1 - ease(k / d)  # 1 at the cut → 0
                else:
                    if t < b - d:
                        continue
                    p = ease((t - (b - d)) / d)  # 0 → 1 at the cut
                under = load_under(fx.get("under"), W, H)
                if kind == "flow":
                    fr[:] = flow_frame(fr, p, t)
                elif kind == "spin-blur":
                    fr[:] = spin_blur_frame(fr, p, 1 if ty == "cut-out" else -1)
                elif kind == "flip":
                    fr[:] = flip_frame(fr, (90 * p) if ty == "cut-out" else (-90 * p), 1 - 0.22 * min(1, p * 2.5))
                elif kind == "chop" and under is not None:
                    fr[:] = chop_frame(fr, under, 1 - p)
                elif kind == "brush" and under is not None:
                    fr[:] = brush_frame(fr, under, 1 - p, t)
            elif ty == "bars":  # highlight-bar list: rows wipe in left to right on their times
                key = f"bars{j}"
                if key not in _tl:
                    _tl[key] = bars_layers(W, H, fx)
                x0, y0 = int(W * float(fx.get("x", 0.07))), int(H * float(fx.get("y", 0.6)))
                gap = int(H * float(fx.get("gap", 0.048)))
                for ri, (it, bar) in enumerate(zip(fx.get("items", []), _tl[key])):
                    ra = float(it.get("at", a + ri * 0.25))
                    if t < ra:
                        continue
                    q = ease((t - ra) / 0.33)
                    bw = max(1, int(bar.shape[1] * q))
                    paste(fr, bar[:, :bw, :3], x0, y0 + ri * gap, bar[:, :bw, 3] / 255.0)
            elif ty == "defocus":  # the shot opens from a soft 108 % blur to sharp
                d = float(fx.get("dur", 0.27))
                if k < d:
                    p = ease(k / d)
                    s_ = 1.08 - 0.08 * p
                    M = np.float32([[s_, 0, W / 2 * (1 - s_)], [0, s_, H / 2 * (1 - s_)]])
                    g = cv2.warpAffine(fr, M, (W, H), borderMode=cv2.BORDER_REFLECT)
                    fr[:] = cv2.GaussianBlur(g, (0, 0), 0.1 + 15 * (1 - p))
            elif ty == "grain":
                n = rng.normal(0, float(fx.get("amount", 9)), (H // 2, W // 2)).astype(np.float32)
                n = cv2.resize(n, (W, H))
                fr[:] = np.clip(fr.astype(np.float32) + n[..., None], 0, 255).astype(np.uint8)
        yield fr


def main():
    spec = json.load(open(sys.argv[1], encoding="utf8"))
    out = sys.argv[2]
    W, H, fps = spec["W"], spec["H"], spec["fps"]
    frames = layout_frames(spec) if spec.get("layout") else base_frames(spec)
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-",
                            "-c:v", "libx264", "-preset", spec.get("preset", "veryfast"), "-crf", str(spec.get("crf", 16)), "-pix_fmt", "yuv420p", out],
                           stdin=subprocess.PIPE)
    for fr in apply_fx(frames, spec):
        enc.stdin.write(np.ascontiguousarray(fr).tobytes())
    enc.stdin.close()
    if enc.wait() != 0:
        sys.exit("encoder failed")


if __name__ == "__main__":
    main()
