"""Shared drawing helpers for the Top Grills animated end cards (scripts/endcards/render.py).
Contacts come from factory/brand/facts.json; fonts from motion-as-code (as scripts/house_overlay.py)."""
import os, json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FONTS = os.environ.get("ENDCARD_FONTS") or os.path.join(ROOT, "motion-as-code", "app", "public", "fonts", "extra")
FONTS = FONTS.rstrip("/\\") + "/"
W, H, FPS = 1080, 1920, 30
CARBON, GRAPHITE, WARM, STEEL, GOLD = (24, 25, 27), (40, 42, 45), (242, 239, 233), (135, 150, 159), (197, 165, 114)
CREAM, INK = (241, 237, 229), (44, 46, 50)
_facts = json.load(open(os.path.join(ROOT, "factory", "brand", "facts.json"), encoding="utf-8"))
_co = _facts.get("company", {})
PHONE = _co.get("phone", "")
IG = _co.get("instagram", "")
WEB = _co.get("website", "")
TAG = "PREMIUM INVISIBLE GRILLS"

# alpha_composite that accepts positions partly or fully off the canvas (flying pieces start off screen)
_ac = Image.Image.alpha_composite
def _safe_ac(self, im, dest=(0, 0), source=(0, 0)):
    x, y = int(dest[0]), int(dest[1])
    l, t = max(0, -x), max(0, -y)
    r, b = min(im.width, self.width - x), min(im.height, self.height - y)
    if r <= l or b <= t:
        return
    _ac(self, im if (l, t, r, b) == (0, 0, im.width, im.height) else im.crop((l, t, r, b)), (x + l, y + t))
Image.Image.alpha_composite = _safe_ac

clamp = lambda v, a=0.0, b=1.0: max(a, min(b, v))
ease = lambda p: 1 - (1 - clamp(p)) ** 3
def back(p, s=1.7):
    p = clamp(p) - 1
    return 1 + (s + 1) * p ** 3 + s * p ** 2
_f = {}
def font(n, s, var=None):
    k = (n, s, tuple(var) if var else None)
    if k not in _f:
        f = ImageFont.truetype(FONTS + n, s)
        if var:
            try: f.set_variation_by_axes(var)
            except Exception: pass
        _f[k] = f
    return _f[k]

LOGO = Image.open(os.path.join(ROOT, "factory", "brand", "logo.png")).convert("RGBA")
def logo(w):
    return LOGO.resize((w, int(LOGO.height * w / LOGO.width)), Image.LANCZOS)

def alpha(im, a):
    if a >= 1: return im
    im = im.copy(); im.putalpha(im.getchannel("A").point(lambda v: int(v * clamp(a)))); return im

def put(dst, im, cx, cy, a=1.0, blur=0, scale=1.0):
    if a <= 0.01: return
    if scale != 1.0:
        im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))), Image.BILINEAR)
    if blur > 0.3:
        pad = int(blur * 3)
        big = Image.new("RGBA", (im.width + 2 * pad, im.height + 2 * pad), (0, 0, 0, 0)); big.alpha_composite(im, (pad, pad))
        im = big.filter(ImageFilter.GaussianBlur(blur))
    dst.alpha_composite(alpha(im, a), (int(cx - im.width / 2), int(cy - im.height / 2)))

def text_img(s, f, fill, track=0):
    w = int(f.getlength(s) + track * len(s)) + 20
    bb = f.getbbox("Hg|")
    im = Image.new("RGBA", (w, bb[3] - bb[1] + 20), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    x = 10
    for ch in s:
        d.text((x, 10 - bb[1]), ch, font=f, fill=fill); x += f.getlength(ch) + track
    return im.crop((0, 0, int(x) + 10, im.height))

# ---- icons (drawn, 2x then reduced)
def icon(kind, col, size=44):
    z = 4; s = size * z; im = Image.new("RGBA", (s, s), (0, 0, 0, 0)); d = ImageDraw.Draw(im); lw = int(s * 0.09)
    if kind == "phone":
        d.rounded_rectangle((s * .26, s * .06, s * .74, s * .94), s * .12, outline=col, width=lw)
        d.line((s * .42, s * .80, s * .58, s * .80), fill=col, width=lw)
    elif kind == "ig":
        d.rounded_rectangle((s * .08, s * .08, s * .92, s * .92), s * .26, outline=col, width=lw)
        d.ellipse((s * .30, s * .30, s * .70, s * .70), outline=col, width=lw)
        d.ellipse((s * .68, s * .18, s * .80, s * .30), fill=col)
    else:
        d.ellipse((s * .08, s * .08, s * .92, s * .92), outline=col, width=lw)
        d.ellipse((s * .32, s * .08, s * .68, s * .92), outline=col, width=int(lw * .8))
        d.line((s * .1, s * .5, s * .9, s * .5), fill=col, width=int(lw * .8))
    return im.resize((size, size), Image.LANCZOS)

def contact_row(kind, s, f, col, icol, gap=22):
    ic = icon(kind, icol, int(f.size * 0.95)); t = text_img(s, f, col)
    im = Image.new("RGBA", (ic.width + gap + t.width, max(ic.height, t.height)), (0, 0, 0, 0))
    im.alpha_composite(ic, (0, (im.height - ic.height) // 2)); im.alpha_composite(t, (ic.width + gap, (im.height - t.height) // 2))
    return im

def paper(base, grain=5, seed=3):
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    v = 1 - 0.05 * (((xx - W / 2) / W) ** 2 + ((yy - H * .45) / H) ** 2) * 4
    n = rng.normal(0, grain, (H // 4, W // 4)).astype(np.float32)
    n = np.array(Image.fromarray(n).resize((W, H), Image.BICUBIC)) + rng.normal(0, grain * .4, (H, W))
    a = np.array(base, np.float32)[None, None, :] * v[..., None] + n[..., None]
    return Image.fromarray(np.dstack([a.clip(0, 255), np.full((H, W, 1), 255.0)]).astype(np.uint8), "RGBA")

def radial(c0, c1, cy=0.42):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    k = np.clip(np.sqrt(((xx - W / 2) / W) ** 2 + ((yy - H * cy) / H) ** 2 * .8) / .75, 0, 1)[..., None]
    a = np.array(c0, np.float32) * (1 - k) + np.array(c1, np.float32) * k
    return Image.fromarray(np.dstack([a, np.full((H, W, 1), 255.0)]).astype(np.uint8), "RGBA")

