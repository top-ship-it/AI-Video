"""Light-ray end cards: the logo in the card's own material, long rays from a moving light that pull back into it,
then the colour, the contact lines and a last glint. Variant = env ENDCARD (see VARIANTS); rendered by render.py."""
import sys, os, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as E

W, H, FPS = E.W, E.H, E.FPS
clamp, ease = E.clamp, E.ease
sm = lambda p: (lambda q: q * q * (3 - 2 * q))(clamp(p))   # smooth in and out
GOLDL = (214, 182, 128)

VARIANTS = {
    # bg: cream|dark · light: where the light is (rays fall away from it) · rays: shadow|light
    # wipe: lr (left→right) | tb (top→bottom) | radial (from the centre) | fade · chrome: extra metal shine passes
    "F1-cream":        dict(bg="cream", light="top-right", rays="shadow", wipe="lr"),
    "F2-dark-gold":    dict(bg="dark", light="top-right", rays="light", wipe="lr"),
    "G-cream-left":    dict(bg="cream", light="top-left", rays="shadow", wipe="tb"),
    "H-spotlight":     dict(bg="dark", light="spot", rays="light", wipe="radial", spot=True),
    "I-halo-burst":    dict(bg="cream", light="behind", rays="shadow", wipe="radial"),
    "J-chrome-steel":  dict(bg="dark", light="top-right", rays="light", wipe="fade", chrome=True),
}
NAME = os.environ["ENDCARD"]
V = VARIANTS[NAME]
SLOW = float(os.environ.get("ENDCARD_SLOW", "2.2"))   # 1 = the first (too fast) demo
DARK = V["bg"] == "dark"
CARD_S = 7.0                                               # seconds of end card

lion = E.logo(380)
ink = E.WARM if DARK else E.INK
wm = E.text_img("TOPGRILLS", E.font("Montserrat-VF.ttf", 84, [800]), ink, 12)
tg = E.text_img(E.TAG, E.font("Montserrat-VF.ttf", 30, [600]), E.GOLD, 9)
gw = max(lion.width, wm.width, tg.width) + 40
gh = lion.height + 30 + wm.height + 10 + tg.height + 20
G = Image.new("RGBA", (gw, gh), (0, 0, 0, 0))
G.alpha_composite(lion, ((gw - lion.width) // 2, 0))
G.alpha_composite(wm, ((gw - wm.width) // 2, lion.height + 30))
G.alpha_composite(tg, ((gw - tg.width) // 2, lion.height + 30 + wm.height + 10))
GX, GY = int(W / 2 - gw / 2), int(H * 0.42 - gh / 2)
GCX, GCY = GX + gw / 2, GY + lion.height * 0.5
M = G.getchannel("A")
MA = np.asarray(M, np.float32) / 255
LUM = np.asarray(G.convert("L"), np.float32)

BG = E.radial(E.GRAPHITE, E.CARBON) if DARK else E.paper(E.CREAM)
PAPER = (52, 54, 58) if DARK else (250, 248, 243)
SHADE = (0, 0, 0) if DARK else (120, 112, 100)

def relief(chrome=False):
    """the logo in the card's material (or polished steel): its line detail as relief, no colour yet"""
    if chrome:
        y = np.linspace(0, 1, gh)[:, None]
        v = 90 + 120 * np.abs(np.sin(y * 7.0 + 0.6)) + (LUM / 255 - 0.4) * 60
    elif DARK:
        v = 78 + (LUM / 255) * 110
    else:
        v = 236 + (LUM / 255 - 0.45) * 40
    e = (np.asarray(Image.fromarray(LUM.astype(np.uint8)).filter(ImageFilter.EMBOSS), np.float32) - 128) * (0.9 if DARK else 0.7)
    v = np.clip(v + e, 0, 255)
    base = (np.array((200, 206, 212) if chrome else ((150, 158, 166) if DARK else PAPER), np.float32)[None, None, :] / 230.0) * v[..., None]
    img = Image.fromarray(np.dstack([base.clip(0, 255), MA * 255]).astype(np.uint8), "RGBA")
    out = Image.new("RGBA", G.size, (0, 0, 0, 0))
    sh = Image.new("RGBA", G.size, SHADE + (0,)); sh.putalpha(M.point(lambda q: int(q * (0.5 if DARK else 0.3))))
    out.alpha_composite(sh.filter(ImageFilter.GaussianBlur(3)).transform(G.size, Image.AFFINE, (1, 0, -3, 0, 1, -4)))
    out.alpha_composite(img)
    return out
EMB = relief(V.get("chrome", False))

HS = 2
_text = np.zeros_like(MA); _text[lion.height:, :] = 1
RM = Image.fromarray((MA * np.maximum(np.clip((LUM - 120) / 70, 0, 1), _text) * 255).astype(np.uint8))
MH = Image.new("L", (W // HS, H // HS), 0)
MH.paste(RM.resize((gw // HS, gh // HS), Image.BILINEAR), (GX // HS, GY // HS))

def light_pos(t):
    """where the light is at reel-card time t (half-res coords); rays fall away from it"""
    if V["light"] == "top-right":
        a = 0.35 + 0.25 * t
        return W / HS * (0.5 + 1.6 * np.cos(a)), -H / HS * (0.15 + 0.6 * np.sin(a))
    if V["light"] == "top-left":
        a = 0.35 + 0.25 * t
        return W / HS * (0.5 - 1.6 * np.cos(a)), -H / HS * (0.15 + 0.6 * np.sin(a))
    if V["light"] == "spot":  # a near light that travels across above the logo
        x = -0.3 + 1.6 * sm(t / 1.6)
        return W / HS * x, GY / HS - 120
    return GCX / HS, GCY / HS  # behind the logo: a halo burst outward

def rays(t):
    life = 1 - sm((t - 0.2) / 1.5)
    if life <= 0.01:
        return None
    px, py = light_pos(t)
    L = (0.45 if V["light"] == "behind" else 0.65) * life + 0.02
    N = 56
    acc = np.zeros((H // HS, W // HS), np.float32)
    for n in range(1, N + 1):
        inv = 1 / (1 + L * n / N)
        im = MH.transform(MH.size, Image.AFFINE, (inv, 0, px * (1 - inv), 0, inv, py * (1 - inv)), Image.BILINEAR)
        acc = np.maximum(acc, np.asarray(im, np.float32) * (1 - n / N) ** 1.2)
    r = Image.fromarray(acc.clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.5)).resize((W, H), Image.BILINEAR)
    k = clamp(t / 0.15) * clamp(life * 3)
    if V["rays"] == "light":
        col, k = GOLDL, k * 0.36
    else:
        col, k = SHADE, k * 0.5
    lay = Image.new("RGBA", (W, H), col + (0,)); lay.putalpha(r.point(lambda v: int(v * k)))
    return lay

def spot(t):
    """H: a soft gold pool of light travelling across the dark card"""
    x = W * (-0.3 + 1.6 * sm(t / 1.6)); y = GCY
    yy, xx = np.mgrid[0:H // 4, 0:W // 4].astype(np.float32)
    d = np.sqrt((xx * 4 - x) ** 2 + ((yy * 4 - y) * 0.8) ** 2) / 520
    a = np.clip(1 - d, 0, 1) ** 2 * 0.22 * (1 - clamp((t - 1.6) / 0.6))
    im = Image.fromarray((a * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR)
    lay = Image.new("RGBA", (W, H), GOLDL + (0,)); lay.putalpha(im)
    return lay

XX = np.arange(gw, dtype=np.float32)[None, :].repeat(gh, 0)
YY = np.arange(gh, dtype=np.float32)[:, None].repeat(gw, 1)
RR = np.sqrt((XX - gw / 2) ** 2 + (YY - lion.height * 0.5) ** 2)

def colour(t):
    p = sm((t - 0.8) / 1.3)
    if p <= 0:
        return None, None
    w = V["wipe"]
    if w == "lr":
        coord, span = XX, gw
    elif w == "tb":
        coord, span = YY, gh
    elif w == "radial":
        coord, span = RR, RR.max()
    else:
        coord, span = None, 1
    if coord is None:
        wipe = np.full_like(MA, p); band = np.zeros_like(MA)
    else:
        edge = -160 + p * (span + 320)
        wipe = np.clip((edge - coord) / 120 + 0.5, 0, 1)
        band = np.clip(1 - np.abs(coord - edge + 40) / 70, 0, 1) * (1 - clamp((t - 2.05) / 0.2)) * (0.35 if w == 'radial' else 1) * clamp((edge - 40) / 120)
    col = G.copy(); col.putalpha(Image.fromarray((MA * wipe * 255).astype(np.uint8)))
    sh = Image.new("RGBA", G.size, (255, 255, 255, 0)); sh.putalpha(Image.fromarray((MA * band * 220).astype(np.uint8)))
    return col, sh

def shine(t, t0, dur=0.8, a=0.75):
    """a diagonal metal glint across the logo"""
    p = (t - t0) / dur
    if not 0 < p < 1:
        return None
    pos = -0.3 + 1.6 * sm(p)
    d = (XX / gw + YY / gh * 0.6) / 1.6 - pos
    b = np.clip(1 - np.abs(d) / 0.08, 0, 1) ** 2
    sh = Image.new("RGBA", G.size, (255, 250, 238, 0)); sh.putalpha(Image.fromarray((MA * b * 255 * a).astype(np.uint8)))
    return sh

ROWS = [E.contact_row(k, s, E.font("PlayfairDisplay-VF.ttf", 46, [500]), ink, E.GOLD)
        for k, s in (("phone", E.PHONE), ("ig", E.IG), ("web", E.WEB))]
MW = max(r.width for r in ROWS)

def card(T):
    t = T / SLOW                      # every move takes SLOW times longer
    fr = BG.copy()
    if V.get("spot"):
        fr.alpha_composite(spot(t))
    rl = rays(t)
    if rl is not None:
        fr.alpha_composite(rl)
    fr.alpha_composite(E.alpha(EMB, clamp(t / 0.2)), (GX, GY))
    if V.get("chrome"):
        for t0 in (0.25, 0.95):
            s = shine(t, t0, 0.7)
            if s is not None: fr.alpha_composite(s, (GX, GY))
    col, sh = colour(t)
    if col is not None:
        fr.alpha_composite(col, (GX, GY)); fr.alpha_composite(sh, (GX, GY))
    s = shine(t, 2.1, 0.7, 0.45)     # one last glint once the colour is in
    if s is not None: fr.alpha_composite(s, (GX, GY))
    y0 = GY + gh + 110
    for j, r in enumerate(ROWS):
        q = clamp((t - 1.45 - j * 0.15) / 0.3)   # all lines readable from ~4.5 s (slow 2.2)
        E.put(fr, r, W / 2 - MW / 2 + r.width / 2, y0 + j * 92, ease(q), 10 * (1 - ease(q)))
    return fr

