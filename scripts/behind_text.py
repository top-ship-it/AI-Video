"""Giant words BEHIND the person (the "text behind subject" edit trending on Instagram).

usage: behind_text.py <in.mp4> <out.mp4> <spec.json>
spec: {"items": [{"text": "SAFETY", "at": 0.1, "until": 2.4, "color": "#3AF6F6", "font": "Anton",
                  "y": null, "style": "solid" | "outline" | "stack", "sub": "small line under it"}],
       "dim": 0.82}
Times are seconds inside this shot. The word is drawn over the background, then the person is put back on top using
a BiRefNet matte file made beforehand (spec "matte", final renders) or else a MediaPipe selfie-segmenter mask (temporally smoothed so the edge does not flicker). Without a person in frame the
word simply sits on the picture. Called by scripts/clip_render.mjs for shots with "behind" in edit.json, and for 3D items (shot "3d" with
"behind": true, scripts/three_layer.mjs) given as PNG frames.
An item with "lines" is a LOCKUP (several sizes / colour roles landing word by word, count-ups, strike-through,
pictures): see the lockup section below and factory/CLIPS.md. Gujarati / Devanagari are shaped with HarfBuzz.
Run with tools/effects-venv (mediapipe, opencv, pillow, numpy)."""
import json
import math
import os
import subprocess
import sys

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import BaseOptions, vision
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL = os.path.join(ROOT, "tools", "effects", "models", "selfie_segmenter.tflite")
FONTS = os.path.join(ROOT, "motion-as-code", "app", "public", "fonts", "extra")
FONT_FILES = {"anton": "Anton-Regular.ttf", "bebas": "BebasNeue-Regular.ttf", "archivo": "ArchivoBlack-Regular.ttf",
              "poppins": "Poppins-Black.ttf", "unbounded": "Unbounded-VF.ttf", "oswald": "Oswald-VF.ttf",
              "marker": "PermanentMarker-Regular.ttf", "serif": "DMSerifDisplay-Regular.ttf"}
INDIC_FONT = "C:/Windows/Fonts/Nirmala.ttc"  # fallback for Gujarati / Devanagari words
# Gujarati fonts that match the styles' Latin fonts (Google Fonts, OFL; team, 9 Dec 2026: the system font looked
# nothing like the reference): heavy / thin = Hind Vadodara (Indian Type Foundry, same studio as Poppins),
# condensed = Anek Gujarati at its narrowest, heaviest (for Anton / Bebas / Oswald words)
INDIC_FACES = {
    "heavy": (os.path.join(FONTS, "HindVadodara-Bold.ttf"), 0, None),
    "thin": (os.path.join(FONTS, "HindVadodara-Regular.ttf"), 0, None),
    "condensed": (os.path.join(FONTS, "AnekGujarati-VF.ttf"), 0, {"wght": 800, "wdth": 75}),
}
NIRMALA = {"heavy": (INDIC_FONT, 1, None), "thin": (INDIC_FONT, 0, None), "condensed": (INDIC_FONT, 1, None)}


def indic_face(kind):
    f = INDIC_FACES.get(kind, INDIC_FACES["heavy"])
    return f if os.path.exists(f[0]) else NIRMALA.get(kind, NIRMALA["heavy"])


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate",
                          "-of", "csv=p=0", path], capture_output=True, text=True).stdout.strip().split(",")
    num, den = (out[2].split("/") + ["1"])[:2]
    return int(out[0]), int(out[1]), float(num) / float(den or 1)


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def font_for(name, text, size):
    if any("\u0900" <= ch <= "\u0dff" for ch in text):
        fp, fi, _ = indic_face("heavy")
        return ImageFont.truetype(fp, size, index=fi)
    return ImageFont.truetype(os.path.join(FONTS, FONT_FILES.get((name or "anton").lower(), "Anton-Regular.ttf")), size)


def is_indic(text):
    return any("ऀ" <= ch <= "෿" for ch in str(text))


_SHAPERS = {}


def shaped(text, size, face="heavy"):
    """Gujarati / Devanagari need real shaping (conjuncts like ક્ષ, matras, reph). This Pillow has no raqm, so
    the text is shaped with HarfBuzz and the glyphs drawn with FreeType. Returns (mask uint8, x_off, y_off, advance,
    ascender): the mask's top-left sits at (x + x_off, y + ascender + y_off) for a pen at x with the line top at y."""
    import freetype
    import uharfbuzz as hb
    path, index, var = indic_face(face)
    key = (path, index, json.dumps(var))
    if key not in _SHAPERS:
        ftf = freetype.Face(path, index=index)
        if var:  # a variable font: the same instance for shaping (HarfBuzz) and drawing (FreeType)
            ftf.set_var_design_coords(tuple(var.get(a.tag, a.default) for a in ftf.get_variation_info().axes))
        _SHAPERS[key] = (hb.Face(hb.Blob.from_file_path(path), index), ftf)
    hface, ft = _SHAPERS[key]
    font = hb.Font(hface)
    up = hface.upem
    font.scale = (up, up)
    if var:
        font.set_variations(var)
    buf = hb.Buffer()
    buf.add_str(str(text))
    buf.guess_segment_properties()
    hb.shape(font, buf, {})
    ft.set_pixel_sizes(0, int(size))
    k = size / up
    pen, glyphs = 0.0, []
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        ft.load_glyph(info.codepoint, freetype.FT_LOAD_RENDER)
        bm = ft.glyph.bitmap
        if bm.rows and bm.width:
            arr = np.array(bm.buffer, np.uint8).reshape(bm.rows, bm.pitch)[:, :bm.width]
            glyphs.append((pen + pos.x_offset * k + ft.glyph.bitmap_left, -pos.y_offset * k - ft.glyph.bitmap_top, arr))
        pen += pos.x_advance * k
    asc = ft.size.ascender / 64.0
    if not glyphs:
        return np.zeros((1, 1), np.uint8), 0, 0, pen, asc
    x0 = int(np.floor(min(g[0] for g in glyphs)))
    y0 = int(np.floor(min(g[1] for g in glyphs)))
    x1 = int(np.ceil(max(g[0] + g[2].shape[1] for g in glyphs)))
    y1 = int(np.ceil(max(g[1] + g[2].shape[0] for g in glyphs)))
    m = np.zeros((y1 - y0 + 1, x1 - x0 + 1), np.uint8)
    for gx, gy, arr in glyphs:
        xi, yi = int(round(gx)) - x0, int(round(gy)) - y0
        sub = m[yi:yi + arr.shape[0], xi:xi + arr.shape[1]]
        np.maximum(sub, arr[:sub.shape[0], :sub.shape[1]], out=sub)
    return m, x0, y0, pen, asc


def draw_indic(layer, xy, text, size, fill, face="heavy"):
    """Pastes shaped Indian-script text into an RGBA PIL image, its line top-left at xy (like ImageDraw.text)."""
    m, xo, yo, _, asc = shaped(text, size, face)
    col = Image.new("RGBA", (m.shape[1], m.shape[0]), tuple(fill[:3]) + (0,))
    col.putalpha(Image.fromarray((m.astype(np.float32) * (fill[3] if len(fill) > 3 else 255) / 255).astype(np.uint8)))
    tmp = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    tmp.paste(col, (int(round(xy[0] + xo)), int(round(xy[1] + asc + yo))))
    return Image.alpha_composite(layer, tmp)


def indic_width(text, size, face="heavy"):
    return shaped(text, size, face)[3]


def render_word(item, W, H):
    """The word as an RGBA layer the size of the frame, fitted to ~94% of the width (big, like the trend)."""
    if "lines" in item:
        return lk_full(item, W, H)
    raw = str(item["text"]).replace("\\n", "\n")  # a line break may be written as \n (or \\n) in edit.json
    lines = [l.upper() if item.get("upper", True) else l for l in raw.split("\n")]
    text = " ".join(lines)
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    size = int(H * 0.30)
    font = font_for(item.get("font"), text, size)
    ind = is_indic(text)
    gface = "condensed" if str(item.get("font") or "anton").lower() in ("anton", "bebas", "oswald") else "heavy"  # matches the Latin font
    widest = lambda f: max((indic_width(l, f.size, gface) if ind else d.textlength(l, font=f)) for l in lines)
    while (widest(font) > W * float(item.get("w", 0.94)) or size * len(lines) * 0.92 > H * 0.5) and size > 40:
        size -= 6
        font = font_for(item.get("font"), text, size)
    color = hex_rgb(item.get("color", "#3AF6F6"))
    style = item.get("style", "solid")
    lh = int(size * 0.9)
    total = lh * len(lines)
    cy = item.get("cy", 0.30) * H
    y0 = cy - total / 2
    for k, l in enumerate(lines):
        tw = indic_width(l, size, gface) if ind else d.textlength(l, font=font)
        x, y = W * float(item.get("cx", 0.5)) - tw / 2, y0 + k * lh - size * 0.12
        if ind:  # shaped (HarfBuzz) so conjuncts join; outline style falls back to solid for Indian scripts
            layer = draw_indic(layer, (x + size * 0.03, y + size * 0.04), l, size, (0, 0, 0, 150), gface)
            layer = draw_indic(layer, (x, y), l, size, color + (255,), gface)
            d = ImageDraw.Draw(layer)
            continue
        if style == "outline":
            d.text((x, y), l, font=font, fill=(0, 0, 0, 0), stroke_width=max(3, size // 40), stroke_fill=color + (255,))
        else:
            # soft shadow first so the word has depth against a busy background
            sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            ImageDraw.Draw(sh).text((x + size * 0.03, y + size * 0.04), l, font=font, fill=(0, 0, 0, 190))
            layer = Image.alpha_composite(layer, sh.filter(ImageFilter.GaussianBlur(size * 0.04)))
            d = ImageDraw.Draw(layer)
            d.text((x, y), l, font=font, fill=color + (255,))
    if item.get("sub"):
        sf = font_for("poppins", item["sub"], max(24, int(size * 0.16)))
        tw = d.textlength(item["sub"], font=sf)
        d.text((W * float(item.get("cx", 0.5)) - tw / 2, y0 + total + size * 0.02), item["sub"], font=sf, fill=(255, 255, 255, 235))
    return np.asarray(layer).astype(np.float32) / 255.0


def ease_back(x):
    c1, c3 = 1.70158, 2.70158
    return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2


class Matter:
    """The person's mask, as clean as the small selfie model allows. That model sees 256x256 and was made for an
    upper body in a square picture, so a quick pass on the whole frame only finds WHERE the person is; the person is
    then cut again from square tiles of a crop around them (head and shoulders get ~4x the detail), and the edge is
    snapped to the real picture with a guided filter (hair, shoulders, hands follow the actual pixels instead of a
    blurry blob). Very little temporal smoothing, so a moving hand or head never lags behind into the word."""

    def __init__(self):
        self.seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
            base_options=BaseOptions(model_asset_path=MODEL), running_mode=vision.RunningMode.IMAGE, output_confidence_masks=True))
        self.prev = None

    def _run(self, rgb):
        res = self.seg.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb)))
        return res.confidence_masks[-1].numpy_view().copy()

    def raw(self, img):
        H, W = img.shape[:2]
        sw = 256
        sh = int(round(H * sw / W))
        m1 = cv2.resize(self._run(cv2.resize(img, (sw, sh), interpolation=cv2.INTER_AREA)), (W, H))
        ys, xs = np.where(m1[::4, ::4] > 0.5)
        if len(ys) < (W // 4) * (H // 4) * 0.004:
            return m1  # nobody (or a tiny figure): the whole-frame mask is all there is
        x0, x1, y0, y1 = xs.min() * 4, xs.max() * 4 + 4, ys.min() * 4, ys.max() * 4 + 4
        px, py = int((x1 - x0) * 0.15) + 12, int((y1 - y0) * 0.06) + 12
        x0, x1, y0, y1 = max(0, x0 - px), min(W, x1 + px), max(0, y0 - py), min(H, y1 + py)
        cw = x1 - x0
        side = max(cw, 96)
        acc = np.zeros((y1 - y0, cw), np.float32)
        wsum = np.zeros_like(acc)
        ty = y0
        while True:
            tb = min(ty + side, y1)
            tile = img[ty:tb, x0:x1]
            k = min(1.0, 512 / max(tile.shape[:2]))
            t_in = cv2.resize(tile, (max(32, int(tile.shape[1] * k)), max(32, int(tile.shape[0] * k))), interpolation=cv2.INTER_AREA) if k < 1 else tile
            mt = cv2.resize(self._run(t_in), (tile.shape[1], tile.shape[0]))
            # tiles overlap by a quarter: a ramp weight hides the seam
            w = np.ones(tile.shape[0], np.float32)
            ov = side // 4
            if ty > y0:
                w[:ov] = np.linspace(0.05, 1, ov)[: len(w[:ov])]
            if tb < y1:
                w[-ov:] = np.minimum(w[-ov:], np.linspace(1, 0.05, ov)[-len(w[-ov:]):])
            acc[ty - y0:tb - y0] += mt * w[:, None]
            wsum[ty - y0:tb - y0] += w[:, None]
            if tb >= y1:
                break
            ty = tb - ov
        out = m1.copy()
        out[y0:y1, x0:x1] = acc / np.maximum(wsum, 1e-6)
        return out

    def mask(self, img):
        H, W = img.shape[:2]
        m = self.raw(img)
        hw, hh = W // 2, H // 2
        g = cv2.resize(img, (hw, hh), interpolation=cv2.INTER_AREA)
        mh = cv2.resize(m, (hw, hh), interpolation=cv2.INTER_AREA)
        ref = cv2.ximgproc.guidedFilter(g, mh, max(3, int(hw * 0.01)), 40.0)
        a = cv2.resize(np.clip((ref - 0.3) / 0.4, 0, 1), (W, H), interpolation=cv2.INTER_LINEAR)
        if self.prev is not None:
            a = 0.85 * a + 0.15 * self.prev  # just enough to calm edge shimmer, not enough to lag
        self.prev = a
        return a


class FileMatter:
    """A person matte made beforehand by BiRefNet (scripts/ai/cutout.py via scripts/ai_tools.mjs cutout, 16 Dec 2026):
    one grey frame per picture frame, white = person. Much cleaner than the selfie model (legs, shoulders, hair and the
    gap under a table come out right), so no guided filter or threshold is needed. spec "matte": "<file.mkv>"."""

    def __init__(self, path, W, H):
        self.path, self.W, self.H = path, W, H
        self.prev = None
        self.dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", path, "-vf", f"scale={W}:{H}", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
                                    stdout=subprocess.PIPE, bufsize=1 << 26)
        self.quarter = None

    def at(self, k, w, h):
        """The matte of frame k of the 4-a-second sampling place() uses (same fps filter, so the same frames)."""
        if self.quarter is None:
            dec = subprocess.run(["ffmpeg", "-v", "error", "-i", self.path, "-vf", f"fps=4,scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
                                 capture_output=True).stdout
            self.quarter = [np.frombuffer(dec[i:i + w * h], np.uint8).reshape(h, w).astype(np.float32) / 255 for i in range(0, len(dec) - w * h + 1, w * h)]
        return self.quarter[min(len(self.quarter) - 1, k)] if self.quarter else np.zeros((h, w), np.float32)

    def next(self):
        buf = self.dec.stdout.read(self.W * self.H)
        return np.frombuffer(buf, np.uint8).reshape(self.H, self.W).astype(np.float32) / 255 if len(buf) == self.W * self.H else None


# ------------------------------------------------------------------ lockups (the professional version of the look)
# A lockup is a group of 2–5 lines of different sizes, weights and colours that land one by one on the spoken word:
#   {"lines": [{"t": "we", "size": "s"}, {"t": "don't", "size": "xl", "role": "no", "at": 0.4},
#              {"t": "just list", "size": "m", "role": "our", "at": 0.7, "dx": 0.1}],
#    "at": 0.3, "until": 2.6, "cy": 0.3, "strike": 2.0, "strikeLines": [1]}
# Colour roles stay the same through a whole reel: no = red (the old way, the fear), our = cyan→blue (our way, our
# numbers), result = yellow→orange (the payoff), plain = white. Small lines (xs/s) are thin, big lines heavy.
# A line may count up ("count": [0, 3000]), be a picture ("img": "file.png", "w": 0.6) instead of text, and come in
# "from" left | right | up | down | zoom | drop (default: alternating sides). "front": true draws the whole lockup over the person.
# drop: the line falls in from above the frame, lands with a squash and a small bounce. "leave": "fall" on the lockup
# drops every line out through the bottom instead of the sideways smear.
ROLES = {
    "no": ((255, 78, 66), (206, 8, 8)),
    "our": ((120, 246, 255), (24, 112, 255)),
    "result": ((255, 206, 46), (255, 96, 0)),
    "plain": ((255, 255, 255), (232, 236, 244)),
    "dark": ((40, 40, 48), (12, 12, 16)),
}
SIZES = {"xs": 0.062, "s": 0.085, "m": 0.13, "l": 0.185, "xl": 0.25}  # font size as a share of the frame width
ENTER, LEAVE = 0.24, 0.2
DROP = 0.3  # seconds a dropped word takes to fall from above the frame


def lk_font(text, size, thin, name=None):
    if name and str(name).lower() in FONT_FILES and not any("ऀ" <= ch <= "෿" for ch in text):  # a chosen Latin font (serif, anton …)
        return ImageFont.truetype(os.path.join(FONTS, FONT_FILES[str(name).lower()]), size)
    if any("ऀ" <= ch <= "෿" for ch in text):
        fp, fi, _ = indic_face("thin" if thin else "heavy")
        return ImageFont.truetype(fp, size, index=fi)
    if thin:
        f = ImageFont.truetype(os.path.join(FONTS, "Montserrat-VF.ttf"), size)
        f.set_variation_by_name("SemiBold")
        return f
    return ImageFont.truetype(os.path.join(FONTS, "Poppins-Black.ttf"), size)


def lk_text(ln, text, size, W):
    """One line as a premultiplied float RGBA patch (gradient fill + soft shadow). Returns patch and the ink box
    (left, top, right, bottom) inside it."""
    thin = ln.get("weight") == "thin" or (ln.get("size", "m") in ("xs", "s") and ln.get("weight") != "bold")
    pad = int(size * 0.18) + 4
    if is_indic(text):
        sm = shaped(text, size, "thin" if thin else "heavy")[0]
        a = np.pad(sm, pad).astype(np.float32) / 255.0
        h, w = a.shape
    else:
        font = lk_font(text, size, thin, ln.get("font"))
        l, t, r, b = font.getbbox(text)
        w, h = r - l + 2 * pad, b - t + 2 * pad
        m = Image.new("L", (w, h), 0)
        ImageDraw.Draw(m).text((pad - l, pad - t), text, font=font, fill=255)
        a = np.asarray(m).astype(np.float32) / 255.0
    top, bot = ROLES.get(ln.get("role", "plain"), ROLES["plain"])
    if ln.get("color"):
        top = bot = hex_rgb(ln["color"])
    g = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    g = np.clip((g * h - pad) / max(1, h - 2 * pad), 0, 1)  # the gradient runs over the letters, not the padding
    rgb = (np.array(top, np.float32) * (1 - g[..., None]) + np.array(bot, np.float32) * g[..., None]) / 255.0
    rgb = np.broadcast_to(rgb, (h, w, 3))
    # soft contact shadow so light letters still read on a bright sky
    sh = cv2.GaussianBlur(np.roll(np.roll(a, int(size * 0.03), 0), int(size * 0.02), 1), (0, 0), max(1.0, size * 0.035)) * 0.38
    out_a = a + sh * (1 - a)
    out = np.dstack([rgb * a[..., None], out_a])  # shadow is black: adds alpha only
    return out.astype(np.float32), (pad, pad, w - pad, h - pad)


def lk_img(ln, W):
    im = Image.open(ln["img"]).convert("RGBA")
    tw = int(W * float(ln.get("w", 0.6)))
    im = im.resize((tw, max(1, int(im.height * tw / im.width))), Image.LANCZOS)
    p = np.asarray(im).astype(np.float32) / 255.0
    p[..., :3] *= p[..., 3:4]
    return p, (0, 0, p.shape[1], p.shape[0])


def count_text(ln, v):
    tail = str(ln["t"])
    import re
    mt = re.match(r"^(\D*)([\d,\.]+)(.*)$", tail)
    pre, suf = (mt.group(1), mt.group(3)) if mt else ("", "")
    s = f"{int(round(v)):,}" if "," in tail else str(int(round(v)))
    return pre + s + suf


def lk_size(ln, text, W):
    size = int(W * SIZES.get(ln.get("size", "m"), 0.13) * float(ln.get("scale", 1)))
    thin = ln.get("weight") == "thin" or (ln.get("size", "m") in ("xs", "s") and ln.get("weight") != "bold")
    wid = (lambda sz: shaped(text, sz, "thin" if thin else "heavy")[0].shape[1]) if is_indic(text) else (lambda sz: (lambda b: b[2] - b[0])(lk_font(text, sz, thin, ln.get("font")).getbbox(text)))
    while size > 24 and wid(size) > W * float(ln.get("maxw", 0.94)):
        size -= 4
    return size


def lk_layout(it, W, H):
    """Rest position of every line: stacked tight (lines may overlap a little, like the reference), centred on cx/cy."""
    rows = []
    for k, ln in enumerate(it["lines"]):
        if ln.get("img"):
            patch, ink = lk_img(ln, W)
            size = patch.shape[0]
        else:
            size = lk_size(ln, str(ln["t"]), W)
            patch, ink = lk_text(ln, str(ln["t"]), size, W)
        rows.append({"ln": ln, "k": k, "patch": patch, "ink": ink, "size": size, "cache": {}})
    # Gujarati / Devanagari have tall vowel signs above and below the letters: a touch more air between lines
    gap = float(it.get("gap", 0.004 if any(is_indic(l.get("t", "")) for l in it["lines"]) else -0.012)) * W
    heights = [r["ink"][3] - r["ink"][1] for r in rows]
    total = sum(heights) + gap * (len(rows) - 1)
    y = float(it.get("cy", 0.3)) * H - total / 2
    cx = float(it.get("cx", 0.5)) * W
    for r, h in zip(rows, heights):
        ln = r["ln"]
        iw = r["ink"][2] - r["ink"][0]
        r["x"] = int(round(cx + float(ln.get("dx", 0)) * W - iw / 2 - r["ink"][0]))
        r["y"] = int(round(y + float(ln.get("dy", 0)) * W - r["ink"][1]))
        y += h + gap
    it["_lay"] = rows
    it["_lay_cy"] = it.get("cy")
    return rows


def over(dst, src, x, y):
    """Premultiplied src over premultiplied dst at (x, y), clipped to dst."""
    H, W = dst.shape[:2]
    h, w = src.shape[:2]
    x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
    if x1 <= x0 or y1 <= y0:
        return
    s = src[y0 - y:y1 - y, x0 - x:x1 - x]
    d = dst[y0:y1, x0:x1]
    d *= (1 - s[..., 3:4])
    d += s


def lk_frame(it, t, W, H, fps):
    """The lockup at time t (seconds in the shot) as a premultiplied RGBA frame; None if nothing shows yet."""
    if "_lay" not in it or it.get("_lay_cy") != it.get("cy"):
        lk_layout(it, W, H)
    canvas = np.zeros((H, W, 4), np.float32)
    t0, t1 = float(it.get("at", 0)), float(it.get("until", 1e9))
    left = t1 - t
    shown = False
    for r in it["_lay"]:
        ln = r["ln"]
        at = float(ln.get("at", t0))
        age = t - at
        if age < 0:
            continue
        shown = True
        patch = r["patch"]
        if ln.get("count") and not ln.get("img"):
            a, b = ln["count"]
            cd = float(ln.get("dur", 0.9))
            q = min(1.0, age / cd)
            txt = count_text(ln, a + (b - a) * (1 - (1 - q) ** 3))
            if txt not in r["cache"]:
                r["cache"][txt] = lk_text(ln, txt, r["size"], W)[0]
            patch = r["cache"][txt]
            if q < 1:  # the digits spin: blurred up/down while counting
                k = int((1 - q) * r["size"] * 0.25)
                if k > 2:
                    patch = cv2.blur(patch, (1, k))
            # re-centre on the final width so a growing number stays put
            dxc = (r["patch"].shape[1] - patch.shape[1]) // 2
        else:
            dxc = 0
        p = min(1.0, age / ENTER)
        e = 1 - (1 - p) ** 3
        vel = 3 * (1 - p) ** 2 / ENTER  # d(e)/dt
        mode = ln.get("from") or ("left" if r["k"] % 2 == 0 else "right")
        ox = oy = 0.0
        sc = 1.0
        blur_x = blur_y = 0
        dist = 0.32 * W
        if mode in ("left", "right"):
            sgn = -1 if mode == "left" else 1
            ox = sgn * (1 - e) * dist
            blur_x = int(vel * dist / fps * 0.9)
        elif mode in ("up", "down"):
            sgn = -1 if mode == "up" else 1
            oy = sgn * (1 - e) * 0.12 * H
            blur_y = int(vel * 0.12 * H / fps * 0.9)
        elif mode == "drop":  # falls from above the frame (gravity), lands with a squash and a little bounce
            squash = None
            top = r["y"] + patch.shape[0] + 0.04 * H
            if age < DROP:
                q = age / DROP
                oy = -top * (1 - q * q)
                blur_y = int(2 * top * q / DROP / fps * 0.5)
            else:
                b = age - DROP
                if b < 0.6:
                    oy = -0.03 * H * abs(math.sin(b * math.pi / 0.17)) * math.exp(-b * 9)
                    sq = 0.2 * math.exp(-b * 14) * math.cos(b * 28)
                    if abs(sq) > 0.004:
                        squash = (1 + sq * 0.6, 1 - sq)
            if squash:
                ph, pw = patch.shape[:2]
                nw, nh = max(1, int(pw * squash[0])), max(1, int(ph * squash[1]))
                patch = cv2.resize(patch, (nw, nh), interpolation=cv2.INTER_LINEAR)
                ox += (pw - nw) / 2
                oy += ph - nh  # squash onto the line it lands on
        else:  # zoom: pops from small with a little overshoot
            sc = 0.45 + 0.55 * ease_back(p)
        alpha = min(1.0, age / 0.07)
        if left < LEAVE:  # the whole lockup smears out sideways together
            q = 1 - max(0.0, left) / LEAVE
            if it.get("leave") == "fall":  # every line drops out through the bottom
                oy += q * q * 0.7 * H
                blur_y = max(blur_y, int(q * 0.1 * H))
            else:
                ox += q * q * 0.4 * W
                blur_x = max(blur_x, int(q * 0.12 * W))
                alpha *= 1 - q
        if alpha <= 0.01:
            continue
        img = patch
        if abs(sc - 1) > 1e-3:
            nh, nw = max(1, int(img.shape[0] * sc)), max(1, int(img.shape[1] * sc))
            img = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_LINEAR)
            ox += (patch.shape[1] - nw) / 2
            oy += (patch.shape[0] - nh) / 2
        if blur_x > 2:
            img = cv2.blur(img, (min(blur_x, 301), 1))
        if blur_y > 2:
            img = cv2.blur(img, (1, min(blur_y, 301)))
        over(canvas, img * alpha, int(r["x"] + ox + dxc), int(r["y"] + oy))
    if not shown:
        return None
    st = it.get("strike")
    if st is not None and t >= float(st):
        q = min(1.0, (t - float(st)) / 0.22)
        idx = it.get("strikeLines") or list(range(len(it["_lay"])))
        boxes = [(r["x"] + r["ink"][0], r["y"] + r["ink"][1], r["x"] + r["ink"][2], r["y"] + r["ink"][3]) for r in it["_lay"] if r["k"] in idx]
        bx0, by0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
        bx1, by1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
        pa = (bx0 - 0.03 * W, by0 + (by1 - by0) * 0.62)
        pb = (bx1 + 0.03 * W, by0 + (by1 - by0) * 0.38)
        pe = (pa[0] + (pb[0] - pa[0]) * q, pa[1] + (pb[1] - pa[1]) * q)
        lay = np.zeros((H, W), np.float32)
        cv2.line(lay, (int(pa[0] * 4), int(pa[1] * 4)), (int(pe[0] * 4), int(pe[1] * 4)), 1.0, max(6, int(0.016 * H)), cv2.LINE_AA, shift=2)
        fade = 1.0 if left >= LEAVE else max(0.0, left) / LEAVE
        sa = lay * fade
        red = np.array([232, 24, 24], np.float32) / 255.0
        canvas *= (1 - sa[..., None])
        canvas[..., :3] += red * sa[..., None]
        canvas[..., 3] += sa
    return canvas


def lk_full(it, W, H):
    """Every line at rest (counts at their final value), straight alpha: for placement."""
    rows = lk_layout(dict(it), W, H)
    canvas = np.zeros((H, W, 4), np.float32)
    for r in rows:
        over(canvas, r["patch"], r["x"], r["y"])
    out = canvas.copy()
    out[..., :3] = np.where(canvas[..., 3:4] > 1e-4, canvas[..., :3] / np.maximum(canvas[..., 3:4], 1e-4), 0)
    return out


def line_alphas(it, W, H, hw, hh):
    """Each text line of a word / lockup laid out at cy 0.5, as a half-size alpha mask, with its letter count."""
    out = []
    if "lines" in it:
        for r in lk_layout(dict(it, cy=0.5), W, H):
            if r["ln"].get("img"):
                continue
            can = np.zeros((H, W), np.float32)
            pa = r["patch"][..., 3]
            x, y = r["x"], r["y"]
            x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + pa.shape[1]), min(H, y + pa.shape[0])
            if x1 > x0 and y1 > y0:
                can[y0:y1, x0:x1] = pa[y0 - y:y1 - y, x0 - x:x1 - x]
            out.append((cv2.resize(can, (hw, hh), interpolation=cv2.INTER_AREA), max(1, len(str(r["ln"]["t"]).replace(" ", "")))))
    else:
        A = render_word({**it, "cy": 0.5}, W, H)[..., 3]
        n = max([len(x.replace(" ", "")) for x in str(it.get("text", "")).split("\n")] or [1])
        out.append((cv2.resize(A, (hw, hh), interpolation=cv2.INTER_AREA), max(1, n)))
    return out


def letter_hidden(lines, masks, dy, hh):
    """The most of any one letter the person hides (0..1) with the word moved dy rows from cy 0.5. A whole-word
    cover of 10% can still swallow one letter (a thin figure standing inside "ACTION" reads "ACT ON"), so the word is
    cut into letter-wide slices and the worst slice counts."""
    worst = 0.0
    for L, n in lines:
        rows = np.where(L.max(axis=1) > 0.05)[0]
        cols = np.where(L.max(axis=0) > 0.05)[0]
        if not len(rows) or not len(cols):
            continue
        a, b, x0, x1 = rows.min(), rows.max() + 1, cols.min(), cols.max() + 1
        if a + dy < 0 or b + dy > hh:
            return 1.0
        Lb = L[a:b, x0:x1]
        cw = max(2, int((x1 - x0) / n * 0.8))
        k = np.ones(cw, np.float32)
        winL = np.convolve(Lb.sum(axis=0), k, "valid")
        ok = winL > 0.25 * winL.max()
        if not ok.any():
            continue
        for mm in masks:
            winP = np.convolve((Lb * mm[a + dy:b + dy, x0:x1]).sum(axis=0), k, "valid")
            worst = max(worst, float((winP[ok] / winL[ok]).max()))
    return worst


LETTER_MAX = 0.06  # the person may only graze a letter: the owner reads any bigger bite as a collision ("ACT ON", "SFT")


# 3D items (edit.json shot "3d" with "behind": true, drawn by scripts/three_layer.mjs as see-through PNG frames, one
# per reel frame, the size of the shot): {"frames": dir, "at", "until", "fps", "name"}. The person is put back in
# front of them like a word; place_3d checks the person never hides more than LETTER_MAX of a letter-wide column of
# the 3D item, and draws it in front of the person otherwise.
def frames_count(it):
    if "_n" not in it:
        it["_n"] = len([f for f in os.listdir(it["frames"]) if f.startswith("f_") and f.endswith(".png")])
    return it["_n"]

def frame_rgba(it, k):
    """Frame k (1-based) of a 3D item as premultiplied float RGBA, or None."""
    k = max(1, min(frames_count(it), k))
    im = cv2.imread(os.path.join(it["frames"], f"f_{k:04d}.png"), cv2.IMREAD_UNCHANGED)
    if im is None or im.ndim < 3 or im.shape[2] < 4:
        return None
    C = cv2.cvtColor(im, cv2.COLOR_BGRA2RGBA).astype(np.float32) / 255.0
    C[..., :3] *= C[..., 3:4]
    return C

def frame_at(it, t, fps):
    return frame_rgba(it, int(round((t - it.get("at", 0)) * float(it.get("fps", fps)))) + 1)

def place_3d(it, frames, cache, matter, hw, hh):
    it["_dim"] = float(it.get("dim", 1.0))
    if not frames_count(it) or it.get("front"):
        return
    idx = [k for k in range(len(frames)) if it.get("at", 0) + 0.15 <= k / 4 < it.get("until", 1e9)]
    worst = 0.0
    for k in idx[:: max(1, len(idx) // 10)]:
        if k not in cache:
            cache[k] = matter.at(k, hw, hh) if isinstance(matter, FileMatter) else cv2.resize(matter.raw(frames[k]), (hw, hh))
        C = frame_at(it, k / 4, 30)
        if C is None:
            continue
        A = cv2.resize(C[..., 3], (hw, hh), interpolation=cv2.INTER_AREA)
        rows, cols = np.where(A.max(axis=1) > 0.1)[0], np.where(A.max(axis=0) > 0.1)[0]
        if not len(rows):
            continue
        y0, y1, x0, x1 = rows.min(), rows.max() + 1, cols.min(), cols.max() + 1
        step = max(4, int((y1 - y0) * 0.55))  # about one letter wide
        m = cache[k]
        for cx in range(x0, x1, step):
            a = A[y0:y1, cx:cx + step]
            tot = float(a.sum())
            if tot > 1.0:
                worst = max(worst, float((a * m[y0:y1, cx:cx + step]).sum()) / tot)
    it["_letter"] = round(worst, 2)
    if worst > LETTER_MAX:
        it["front"] = True
        print(f"behind_text: the person would hide {worst:.0%} of the 3D {it.get('name', 'item')}: drawn in front of the person", file=sys.stderr)

def place(items, src, W, H, matter, dim):
    """Picks each word's height before rendering. The word sits behind the person but every letter must stay readable:
    samples the person every 0.25 s while the word is up and keeps the height closest to the one asked for where no
    letter is more than LETTER_MAX hidden (owner feedback 2026-12-09: a head inside ACTION / SET is a mistake, not the
    look). When no height works the word is drawn in front of the person instead. Bright backgrounds get dimmed a bit more."""
    hw, hh = W // 2, H // 2
    dec = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-vf", f"fps=4,scale={hw}:{hh}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         capture_output=True).stdout
    frames = [np.frombuffer(dec[k:k + hw * hh * 3], np.uint8).reshape(hh, hw, 3) for k in range(0, len(dec) - hw * hh * 3 + 1, hw * hh * 3)]
    cache = {}
    for it in items:
        if "frames" in it:  # a 3D item (scripts/three_layer.mjs): its frames are fixed, so it is checked, not moved
            place_3d(it, frames, cache, matter, hw, hh)
            continue
        lock = "lines" in it
        it["_dim"] = float(it.get("dim", max(dim, 0.92) if lock else dim))  # lockups keep the picture bright, like the reference
        idx = [k for k in range(len(frames)) if it.get("at", 0) + 0.15 <= k / 4 < it.get("until", 1e9)] or ([min(len(frames) - 1, int(it.get("at", 0) * 4))] if frames else [])
        idx = idx[:: max(1, len(idx) // 10)]
        if not idx:
            continue
        for k in idx:
            if k not in cache:
                cache[k] = matter.at(k, hw, hh) if isinstance(matter, FileMatter) else cv2.resize(matter.raw(frames[k]), (hw, hh))
        masks = [cache[k] for k in idx]
        pref = float(it.get("cy", 0.30))
        lines = line_alphas(it, W, H, hw, hh)
        person = max(float(mm.mean()) for mm in masks) > 0.01
        if it.get("fixed") and person:
            lh = letter_hidden(lines, masks, int(round((pref - 0.5) * hh)), hh)
            it["_letter"] = round(lh, 2)
            if lh > LETTER_MAX:  # pinned, but the person would swallow a letter there: search after all
                print(f"behind_text: cy {pref} hides {lh:.0%} of a letter of {it.get('text') or [l.get('t') for l in it.get('lines', [])]}: moving it", file=sys.stderr)
                it["fixed"] = False
        if not it.get("fixed") and person:
            A = cv2.resize(render_word({**it, "cy": 0.5}, W, H)[..., 3], (hw, hh), interpolation=cv2.INTER_AREA)
            rows = np.where(A.max(axis=1) > 0.05)[0]
            r0, r1 = rows.min(), rows.max() + 1
            Aw = A[r0:r1]
            tot = float(Aw.sum()) or 1.0
            best = None
            for c in np.arange(0.16, 0.86, 0.01):  # not up into the logo corner
                dy = int(round((c - 0.5) * hh))
                if r0 + dy < int(hh * (0.075 if lock else 0.03)) or r1 + dy > hh:  # a lockup stays clear of the logo corner
                    continue
                cov = float(np.mean([(Aw * mm[r0 + dy:r1 + dy]).sum() / tot for mm in masks]))
                worst = max((Aw * mm[r0 + dy:r1 + dy]).sum() / tot for mm in masks)
                lh = letter_hidden(lines, masks, dy, hh)
                # clear letters first, then the height asked for; a word touching the person's outline is fine
                score = 1.5 * abs(c - pref) + (20 if lh > LETTER_MAX else 0) + 6 * lh + 2 * worst
                if best is None or score < best[0]:
                    best = (score, round(float(c), 3), cov, lh)
            if best:
                it["cy"] = best[1]
                it["_cover"] = round(best[2], 2)
                it["_letter"] = round(best[3], 2)
                if best[3] > LETTER_MAX:
                    it["front"] = True
                    print(f"behind_text: no height keeps every letter of {it.get('text') or [l.get('t') for l in it.get('lines', [])]} clear "
                          f"(worst {best[3]:.0%}): drawn in front of the person", file=sys.stderr)
        # a bright wall behind a white or cyan word: dim a little more so the letters stand out
        dy0, dy1 = int(max(0, it["cy"] - 0.12) * hh), int(min(1, it["cy"] + 0.12) * hh)
        lum = float(np.mean([frames[k][dy0:dy1].mean() for k in idx])) / 255
        if "dim" in it:
            pass
        elif lum > 0.62:
            it["_dim"] = min(it["_dim"], 0.84 if lock else 0.66)
        elif lum > 0.5:
            it["_dim"] = min(it["_dim"], 0.88 if lock else 0.74)


def main(src, dst, spec_file):
    spec = json.load(open(spec_file, encoding="utf8"))
    items = spec.get("items", [])
    W, H, fps = probe(src)
    dim = float(spec.get("dim", 0.82))
    matte = spec.get("matte")
    matter = FileMatter(matte, W, H) if matte and os.path.exists(matte) else Matter()
    fallback = None  # the selfie model, only if a matte file ends early
    place(items, src, W, H, matter, dim)
    layers = {}
    dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", src, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE, bufsize=1 << 26)
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", f"{fps}", "-i", "-",
                            "-c:v", "libx264", "-preset", spec.get("preset", "veryfast"), "-crf", str(spec.get("crf", 14)), "-pix_fmt", "yuv420p", dst],
                           stdin=subprocess.PIPE, bufsize=1 << 26)
    n, size = 0, W * H * 3
    while True:
        buf = dec.stdout.read(size)
        if len(buf) < size:
            break
        img = np.frombuffer(buf, np.uint8).reshape(H, W, 3)
        t = n / fps
        fm = matter.next() if isinstance(matter, FileMatter) else None  # read every frame so the matte stays in step
        live = [it for it in items if it.get("at", 0) <= t < it.get("until", 1e9)]
        if not live:
            enc.stdin.write(buf); n += 1; matter.prev = None; continue
        if isinstance(matter, FileMatter):
            if fm is None:
                fallback = fallback or Matter()
            alpha = fm if fm is not None else fallback.mask(img)
        else:
            alpha = matter.mask(img)
        # the whole picture dims a little while a word is up (a strip only would leave hard edges); the person is
        # cut from the dimmed picture so they match their surroundings
        fmax = max(min(1.0, (t - it.get("at", 0)) / 0.12, (it.get("until", 1e9) - t) / 0.15) for it in live)
        d = min(it.get("_dim", dim) for it in live)
        frame = (img.astype(np.float32) * (1 - (1 - d) * fmax)).astype(np.uint8)
        base = frame.copy()
        for it in live:
            if "frames" in it:  # a 3D item: its frame over the picture, then the person back in front
                C = frame_at(it, t, fps)
                if C is None or C.shape[0] != H or C.shape[1] != W:
                    continue
                rows = np.where(C[..., 3].max(axis=1) > 1e-3)[0]
                if not len(rows):
                    continue
                y0, y1 = rows.min(), rows.max() + 1
                band = frame[y0:y1].astype(np.float32) / 255.0
                person = base[y0:y1].astype(np.float32) / 255.0
                Cb = C[y0:y1]
                band = band * (1 - Cb[..., 3:4]) + Cb[..., :3]
                if not it.get("front"):
                    a = alpha[y0:y1, :, None]
                    band = band * (1 - a) + person * a
                frame[y0:y1] = (np.clip(band, 0, 1) * 255).astype(np.uint8)
                continue
            if "lines" in it:
                C = lk_frame(it, t - 0, W, H, fps)
                if C is None:
                    continue
                rows = np.where(C[..., 3].max(axis=1) > 1e-3)[0]
                if not len(rows):
                    continue
                y0, y1 = rows.min(), rows.max() + 1
                band = frame[y0:y1].astype(np.float32) / 255.0
                person = base[y0:y1].astype(np.float32) / 255.0
                Cb = C[y0:y1]
                band = band * (1 - Cb[..., 3:4]) + Cb[..., :3]
                if not it.get("front"):
                    a = alpha[y0:y1, :, None]
                    band = band * (1 - a) + person * a
                frame[y0:y1] = (np.clip(band, 0, 1) * 255).astype(np.uint8)
                continue
            key = id(it)
            if key not in layers:
                L = render_word(it, W, H)
                rows = np.where(L[..., 3].max(axis=1) > 0)[0]
                pad = int(H * 0.08)
                layers[key] = (L, max(0, rows.min() - pad) if len(rows) else 0, min(H, rows.max() + pad) if len(rows) else H)
            L, y0, y1 = layers[key]
            age, left = t - it.get("at", 0), it.get("until", 1e9) - t
            p = min(1.0, age / 0.28)
            s = 0.55 + 0.45 * ease_back(p)           # pops in, slight overshoot
            fade = min(1.0, age / 0.12, left / 0.15)
            if abs(s - 1) > 1e-3:
                M = cv2.getRotationMatrix2D((W * float(it.get("cx", 0.5)), it.get("cy", 0.30) * H), 0, s)
                L2 = cv2.warpAffine(L, M, (W, H), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))[y0:y1]
            else:
                L2 = L[y0:y1]
            # only the band the word covers is blended: word over the picture, then the person back in front
            band = frame[y0:y1].astype(np.float32) / 255.0
            person = base[y0:y1].astype(np.float32) / 255.0
            a = alpha[y0:y1, :, None]
            la = L2[..., 3:4] * fade
            band = band * (1 - la) + L2[..., :3] * la
            if not it.get("front"):
                band = band * (1 - a) + person * a
            frame[y0:y1] = (np.clip(band, 0, 1) * 255).astype(np.uint8)
        enc.stdin.write(frame.tobytes())
        n += 1
    dec.wait()
    enc.stdin.close()
    enc.wait()
    if enc.returncode != 0 or n == 0:
        sys.exit(f"behind_text: encoding failed ({n} frames)")
    print(json.dumps({"frames": n, "fps": fps, "size": [W, H], "items": len(items), "matte": "birefnet" if isinstance(matter, FileMatter) else "selfie",
                      "placed": [{"text": it.get("text") or (f"3D {it.get('name', 'item')}" if "frames" in it else " / ".join(str(l.get("t", "img")) for l in it.get("lines", []))), "cy": it.get("cy"), "cover": it.get("_cover"), "letter": it.get("_letter"), "front": bool(it.get("front")), "at": it.get("at"), "until": it.get("until"), "dim": it.get("_dim")} for it in items]}))

if __name__ == "__main__":
    main(*sys.argv[1:4])
