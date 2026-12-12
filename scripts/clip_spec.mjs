// What a clip edit (edit.json) may use: shared by scripts/clip_render.mjs (makes it) and factory/run.mjs (checks it).
export const GRADES = {
  natural: "eq=contrast=1.03:saturation=1.06",
  warm: "colorbalance=rs=.06:gs=.02:bs=-.06:rm=.04:bm=-.04,eq=saturation=1.1:contrast=1.04",
  cool: "colorbalance=rs=-.05:bs=.06:rm=-.03:bm=.04,eq=contrast=1.06:saturation=0.95",
  vivid: "eq=saturation=1.35:contrast=1.08",
  cinematic: "colorbalance=rs=-.07:gs=-.02:bs=.09:rh=.07:gh=.02:bh=-.07,eq=contrast=1.12:saturation=1.08,vignette=PI/5",
  golden: "colorbalance=rm=.08:gm=.03:bm=-.08:rh=.06:bh=-.06,eq=saturation=1.15:brightness=0.02",
  dramatic: "eq=contrast=1.3:saturation=0.85:brightness=-0.03,vignette=PI/4",
  muted: "eq=saturation=0.6:contrast=1.05",
  fresh: "eq=saturation=1.2:brightness=0.04:contrast=1.04",
  sunset: "colorbalance=rs=.08:bs=-.05:rm=.1:gm=.02:bm=-.1:rh=.05,eq=saturation=1.3",
  // the account's own reels (factory/house/refs): bright, soft daylight, low saturation
  airy: "eq=brightness=0.08:contrast=0.97:saturation=1.02:gamma=1.06",
  highkey: "eq=brightness=0.15:contrast=0.92:saturation=0.95:gamma=1.14",
  mono: "hue=s=0,eq=contrast=1.15",
  noir: "hue=s=0,eq=contrast=1.4:brightness=-0.04,vignette=PI/4",
};
export const MOVES = ["none", "push", "pull", "punch", "drift-left", "drift-right", "beat", "shake"];
/** transition → [ffmpeg xfade name (null = hard cut), seconds, sound role] */
export const TRANSITIONS = {
  cut: [null, 0, null], flash: ["fadewhite", 0.18, "impact"], whip: ["smoothleft", 0.22, "whoosh"], "whip-right": ["smoothright", 0.22, "whoosh"],
  zoom: ["zoomin", 0.28, "whoosh"], fade: ["fade", 0.4, "swoosh"], dissolve: ["dissolve", 0.35, null], slide: ["slideup", 0.25, "swoosh"],
  glitch: ["pixelize", 0.2, "glitch"], iris: ["circleopen", 0.3, "swoosh"], blur: ["hblur", 0.25, "whoosh"], dip: ["fadeblack", 0.3, null],
  // the Top Grills house cuts (factory/IG-EFFECTS.md): hard cuts dressed by the overlay (leak = warm light-leak wash,
  // leak-long = magenta edge, yellow from below, peach wash) or by blur on both sides of the cut (smear = directional
  // motion blur, smear-v = vertical, blur-cut = defocus out and back in)
  // more editor cuts from the BTS references: slice panels, radial wipe, fade through grey, squeeze, circle crop
  slice: ["hlslice", 0.3, "whoosh"], "slice-v": ["vuslice", 0.3, "whoosh"], radial: ["radial", 0.3, "whoosh"], "gray-fade": ["fadegrays", 0.4, null],
  squeeze: ["squeezeh", 0.25, "whoosh"], circle: ["circlecrop", 0.35, "swoosh"], wipe: ["wipeleft", 0.2, "whoosh"], diagonal: ["diagtl", 0.3, "swoosh"],
  leak: [null, 0, "swoosh"], "leak-long": [null, 0, "swoosh"], smear: [null, 0, "whoosh"], "smear-v": [null, 0, "whoosh"], "blur-cut": [null, 0, "whoosh"],
  // Canva-style cuts (factory/CANVA-EFFECTS.md, drawn by scripts/bts_fx.py on the shots' edge frames, so still hard cuts):
  // flow = liquid wave melt · spin-blur = spinning zoom blur with a colour fringe · flip = 3D card turn with ghost
  // trails over black · chop = the new shot flies in as tiles · brush = Canva Brush Slide, painted in by a brush stroke
  flow: [null, 0, "swoosh"], "spin-blur": [null, 0, "whoosh"], flip: [null, 0, "whoosh"], chop: [null, 0, "glitch"], brush: [null, 0, "swoosh"],
};
/** Canva-style cuts: which side of the cut each one is drawn on, and for how long (seconds). */
export const CANVA_CUTS = { flow: { out: 0.2, in: 0.27 }, "spin-blur": { out: 0.2, in: 0.23 }, flip: { out: 0.25, in: 0.25 }, chop: { in: 0.4 }, brush: { in: 0.35 } };
export const CAPTION_STYLES = ["pop", "bold-stroke", "clean", "boxed", "giant", "word", "house", "none"];
export const SFX_ROLES = ["impact", "hit", "sub", "reverse", "riser", "whoosh", "swoosh", "pop", "click", "shutter", "metal", "tool", "kaching", "shine", "glitch", "tick", "notify", "buzz"];
export const TEXT_STYLES = ["title", "label", "number"];
export const RAMPS = ["slow-end", "slow-start"];
export const FITS = ["crop", "blur"];

// BTS effects from the reference reels (scripts/bts_fx.py, reference/BTS_STYLE_GUIDE.md)
export const LAYOUTS = ["panels", "grid", "collage", "card", "bokeh"];
export const SHOT_FX = ["rec", "neon", "iris-in", "iris-out", "bw-pop", "rgb", "burst", "zoom-in", "zoom-out", "spin-in", "spin-out", "freeze", "words", "grain", "bars", "defocus",
  "shake-zoom", "chroma-wave", "old-tv"]; // the last three: Canva shader animations (factory/CANVA-EFFECTS.md)
/** Canva text animations for "words" items ("anim"). */
export const WORD_ANIMS = ["pop", "typewriter", "stomp", "rise", "tumble", "block"];
/** A layout shot ({ layout: { kind, items: [{ clip, in, speed, at, text … }] }, dur }) plays its first item's clip
 *  as far as the timeline is concerned: clip / in / out are filled from it so timing, beat-sync and checks work. */
export function expandLayout(s) {
  if (!s || !s.layout || !Array.isArray(s.layout.items) || !s.layout.items.length) return s;
  const it = s.layout.items[0], dur = +s.dur || 2, sp = +(it.speed ?? 1) || 1;
  return { ...s, clip: it.clip, in: +it.in || 0, out: (+it.in || 0) + dur * sp, speed: sp };
}
