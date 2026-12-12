"""Top Grills end cards where the lion ASSEMBLES, then the words assemble.
Variant = env ENDCARD; rendered by render.py.
  K-particles   : gold dust like fur in the wind spirals in and settles into the lion (dark)
  L-shards      : faceted shards fly in from all sides and snap together (cream)
  L2-shards-dark: the same on carbon
  M-cables      : gold cables shoot down, the lion drops in strip by strip along them (dark)"""
import sys, os, subprocess, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as E

W, H, FPS = E.W, E.H, E.FPS
clamp, ease = E.clamp, E.ease
sm = lambda p: (lambda q: q * q * (3 - 2 * q))(clamp(p))
NAME = os.environ["ENDCARD"]
DARK = NAME in ("K-particles", "L2-shards-dark", "M-cables")
CARD_S = 7.0
GOLDL = (226, 192, 136)
rng = np.random.default_rng(7)

BG = E.radial(E.GRAPHITE, E.CARBON) if DARK else E.paper(E.CREAM)
ink = E.WARM if DARK else E.INK
LION = E.logo(400)
LW, LH = LION.size
LX, LY = int(W / 2 - LW / 2), int(H * 0.33 - LH / 2)        # lion top-left
LA = np.asarray(LION, np.float32)

# ------------------------------------------------------------------ words assemble
WF = E.font("Montserrat-VF.ttf", 88, [800])
WORD = "TOPGRILLS"; TRACK = 12
_w = [WF.getlength(c) for c in WORD]; _tot = sum(_w) + TRACK * (len(WORD) - 1)
LETTERS = []
x = W / 2 - _tot / 2
for i, c in enumerate(WORD):
    img = E.text_img(c, WF, ink)
    ang = rng.uniform(0, 2 * math.pi); dist = rng.uniform(380, 820)
    LETTERS.append(dict(img=img, x=x + _w[i] / 2, sx=math.cos(ang) * dist, sy=math.sin(ang) * dist,
                        rot=rng.uniform(-150, 150), sc=rng.uniform(0.35, 2.2)))
    x += _w[i] + TRACK
WY = LY + LH + 80
TAGI = E.text_img(E.TAG, E.font("Montserrat-VF.ttf", 30, [600]), E.GOLD, 9)
ROWS = [E.contact_row(k, s, E.font("PlayfairDisplay-VF.ttf", 46, [500]), ink, E.GOLD)
        for k, s in (("phone", E.PHONE), ("ig", E.IG), ("web", E.WEB))]
MW = max(r.width for r in ROWS)

def words(fr, T, t0=2.4):
    for i, L in enumerate(LETTERS):
        p = sm((T - t0 - 0.08 * i) / 1.0)
        if p <= 0: continue
        q = 1 - p
        im = L["img"].rotate(L["rot"] * q, resample=Image.BICUBIC, expand=True) if q > 0.01 else L["img"]
        E.put(fr, im, L["x"] + L["sx"] * q, WY + L["sy"] * q, clamp(p * 1.6), 7 * q, 1 + (L["sc"] - 1) * q)
    # tagline: letters reveal left to right behind a soft edge
    p = sm((T - 3.4) / 0.8)
    if p > 0:
        m = Image.new("L", TAGI.size, 0); ImageDraw.Draw(m).rectangle((0, 0, int(TAGI.width * p), TAGI.height), fill=255)
        t = TAGI.copy(); t.putalpha(Image.composite(TAGI.getchannel("A"), Image.new("L", TAGI.size, 0), m.filter(ImageFilter.GaussianBlur(8))))
        E.put(fr, t, W / 2, WY + 75, 1.0)
    y0 = WY + 175
    for j, r in enumerate(ROWS):
        q = clamp((T - 3.7 - j * 0.25) / 0.45)   # all lines readable from ~4.7 s
        E.put(fr, r, W / 2 - MW / 2 + r.width / 2, y0 + j * 92 + 18 * (1 - ease(q)), ease(q), 8 * (1 - ease(q)))

def glint(fr, T, t0=4.9, dur=1.0):
    p = (T - t0) / dur
    if not 0 < p < 1: return
    yy, xx = np.mgrid[0:LH, 0:LW].astype(np.float32)
    d = (xx / LW + yy / LH * 0.6) / 1.6 - (-0.3 + 1.6 * sm(p))
    b = np.clip(1 - np.abs(d) / 0.07, 0, 1) ** 2 * (LA[..., 3] / 255)
    sh = Image.new("RGBA", (LW, LH), (255, 250, 236, 0)); sh.putalpha(Image.fromarray((b * 190).astype(np.uint8)))
    fr.alpha_composite(sh, (LX, LY))

def lion_full(fr, a):
    if a > 0: fr.alpha_composite(E.alpha(LION, a), (LX, LY))

# ------------------------------------------------------------------ K: particles / fur in the air
if NAME == "K-particles":
    ys, xs = np.nonzero(LA[..., 3] > 140)
    pick = rng.choice(len(xs), 32000, replace=False)
    TX = xs[pick] + LX; TY = ys[pick] + LY
    COL = LA[ys[pick], xs[pick], :3]
    CX, CY = LX + LW / 2, LY + LH / 2
    # six streams flow in from the edges like fur blowing in the wind, each a waving ribbon
    NS = len(TX); SI = rng.integers(0, 6, NS)
    SRC = np.array([(-200, 300), (W + 200, 500), (-200, 1300), (W + 200, 1500), (300, H + 200), (800, -200)], np.float32)
    SX = SRC[SI, 0] + rng.normal(0, 70, NS); SY = SRC[SI, 1] + rng.normal(0, 70, NS)
    DX, DY = TX - SX, TY - SY; DN = np.hypot(DX, DY) + 1e-3
    NX, NY = -DY / DN, DX / DN                       # perpendicular to the path
    BEND = (np.array([380, -420, 460, -380, 340, -300], np.float32)[SI] + rng.normal(0, 50, NS))
    CXp = SX + DX * 0.5 + NX * BEND; CYp = SY + DY * 0.5 + NY * BEND
    DL = np.array([0.0, 0.15, 0.3, 0.45, 0.2, 0.35], np.float32)[SI] + rng.uniform(0, 0.7, NS)
    PH = rng.uniform(0, 2 * np.pi, NS)
    BUF = np.zeros((H, W, 3), np.float32)

    def lion_layer(T):
        global BUF
        e = np.clip((T - DL) / 2.2, 0, 1); e = e * e * (3 - 2 * e)
        u = 1 - e
        wave = np.sin(e * np.pi * 3 + PH * 0.3 + T * 4) * u * 46
        x = u * u * SX + 2 * u * e * CXp + e * e * TX + NX * wave
        y = u * u * SY + 2 * u * e * CYp + e * e * TY + NY * wave
        live = (T > DL)
        k = (e ** 3)[:, None]
        c = np.array(GOLDL, np.float32)[None, :] * (1 - k) + COL * k
        bright = ((0.5 + 0.7 * (1 - e)) * live)[:, None]
        BUF *= 0.80                                  # trails: each speck leaves a short wisp, like fur
        ok = (x >= 0) & (x < W - 1) & (y >= 0) & (y < H - 1)      # specks off screen are not drawn
        xi = x[ok].astype(int); yi = y[ok].astype(int); cv = (c * bright)[ok] * 0.5
        for dx, dy in ((0, 0), (1, 0), (0, 1), (1, 1)):
            np.add.at(BUF, (yi + dy, xi + dx), cv)
        img = np.clip(BUF, 0, 255)
        out = np.asarray(BG, np.float32)[..., :3] + img * (1 - clamp((T - 3.4) / 0.5))
        return Image.fromarray(np.dstack([out.clip(0, 255), np.full((H, W, 1), 255.0)]).astype(np.uint8), "RGBA")

    def card(T):
        fr = lion_layer(T)
        lion_full(fr, sm((T - 3.0) / 0.7))
        words(fr, T); glint(fr, T)
        return fr

# ------------------------------------------------------------------ L: shards
elif NAME in ("L-shards", "L2-shards-dark"):
    # a jittered grid cut into triangles (two per cell, the diagonal alternating): faceted shards like the lion's face
    NXc, NYc = 10, 11
    gx, gy = np.meshgrid(np.linspace(0, LW, NXc + 1), np.linspace(0, LH, NYc + 1))
    pts = np.c_[gx.ravel(), gy.ravel()]
    inner = (pts[:, 0] > 0) & (pts[:, 0] < LW) & (pts[:, 1] > 0) & (pts[:, 1] < LH)
    pts[inner] += rng.uniform(-14, 14, (inner.sum(), 2))
    idx = lambda i, j: j * (NXc + 1) + i
    TRIS = []
    for j in range(NYc):
        for i in range(NXc):
            a, b, c, d = idx(i, j), idx(i + 1, j), idx(i, j + 1), idx(i + 1, j + 1)
            TRIS += [(a, b, d), (a, d, c)] if (i + j) % 2 else [(a, b, c), (b, d, c)]
    SH = []
    for s in TRIS:
        P = pts[list(s)]; x0, y0 = np.floor(P.min(0)).astype(int); x1, y1 = np.ceil(P.max(0)).astype(int) + 1
        x1, y1 = min(x1, LW), min(y1, LH)
        crop = LION.crop((x0, y0, x1, y1))
        m = Image.new("L", crop.size, 0); ImageDraw.Draw(m).polygon([tuple(p - (x0, y0)) for p in P], fill=255)
        a = Image.composite(crop.getchannel("A"), Image.new("L", crop.size, 0), m)
        if np.asarray(a).mean() < 6: continue
        piece = crop.copy(); piece.putalpha(a)
        cx, cy = LX + (x0 + x1) / 2, LY + (y0 + y1) / 2
        ang = math.atan2(cy - (LY + LH / 2), cx - W / 2) + rng.uniform(-0.6, 0.6)
        dist = rng.uniform(700, 1300)
        SH.append(dict(img=piece, cx=cx, cy=cy, sx=math.cos(ang) * dist, sy=math.sin(ang) * dist - 200,
                       rot=rng.uniform(-200, 200), d=rng.uniform(0.0, 1.5)))
    SH.sort(key=lambda s: s["d"], reverse=True)

    def card(T):
        fr = BG.copy()
        shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        top = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        settled = sm((T - 3.1) / 0.5)
        for s in SH:
            p = sm((T - s["d"]) / 1.5)
            if p <= 0: continue
            q = 1 - p
            im = s["img"].rotate(s["rot"] * q, resample=Image.BICUBIC, expand=True) if q > 0.005 else s["img"]
            if q > 0.01:
                sc = 1 + 0.8 * q
                im = im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc))), Image.BILINEAR)
            x = s["cx"] + s["sx"] * q; y = s["cy"] + s["sy"] * q - math.sin(p * math.pi) * 90
            a = clamp(p * 3)
            sh = Image.new("RGBA", im.size, (0, 0, 0, 0)); sh.putalpha(im.getchannel("A").point(lambda v: int(v * (0.45 if DARK else 0.3) * a)))
            off = 8 + 40 * q
            shadow.alpha_composite(sh, (int(x - im.width / 2 + off), int(y - im.height / 2 + off * 1.3)))
            top.alpha_composite(E.alpha(im, a), (int(x - im.width / 2), int(y - im.height / 2)))
        fr.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(7)))
        fr.alpha_composite(E.alpha(top, 1 - settled))
        lion_full(fr, settled)                       # hide the seams once every shard is home
        words(fr, T); glint(fr, T)
        return fr

# ------------------------------------------------------------------ M: cables, strip by strip
elif NAME == "M-cables":
    SW = 14
    STR = []
    order = sorted(range(0, LW, SW), key=lambda x: abs(x + SW / 2 - LW / 2))
    for rank, x0 in enumerate(order):
        crop = LION.crop((x0, 0, min(LW, x0 + SW), LH))
        if np.asarray(crop.getchannel("A")).max() < 20: continue
        col = np.nonzero(np.asarray(crop.getchannel("A")).max(1) > 60)[0]
        STR.append(dict(img=crop, x=LX + x0, d=0.25 + rank * 0.045, up=rank % 2 == 1, y0=LY + col.min(), y1=LY + col.max()))

    def card(T):
        fr = BG.copy(); d = ImageDraw.Draw(fr)
        for s in STR:
            # the cable shoots down (or up) first …
            c = sm((T - s["d"] + 0.35) / 0.45)
            xm = s["x"] + SW / 2
            if 0 < c:
                fade = 1 - clamp((T - s["d"] - 1.0) / 0.5)
                if fade > 0:
                    span = s["y1"] - s["y0"]
                    y0, y1 = (s["y1"] - c * span, s["y1"]) if s["up"] else (s["y0"], s["y0"] + c * span)
                    d.line((xm, y0, xm, y1), fill=GOLDL + (int(200 * fade),), width=2)
            # … then the lion's strip slides along it and clicks into place
            p = clamp((T - s["d"]) / 0.9)
            if p <= 0: continue
            e = E.back(p, 1.2)
            dy = (1 - e) * (H * 0.55) * (1 if s["up"] else -1)
            fr.alpha_composite(E.alpha(s["img"], clamp(p * 2.5)), (s["x"], int(LY + dy)))
        words(fr, T); glint(fr, T)
        return fr

