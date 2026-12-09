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
  leak: [null, 0, "swoosh"], "leak-long": [null, 0, "swoosh"], smear: [null, 0, "whoosh"], "smear-v": [null, 0, "whoosh"], "blur-cut": [null, 0, "whoosh"],
};
export const CAPTION_STYLES = ["bold-stroke", "clean", "boxed", "giant", "word", "house", "none"];
export const SFX_ROLES = ["impact", "hit", "sub", "reverse", "riser", "whoosh", "swoosh", "pop", "click", "shutter", "metal", "tool", "kaching", "shine", "glitch", "tick"];
export const TEXT_STYLES = ["title", "label", "number"];
export const RAMPS = ["slow-end", "slow-start"];
export const FITS = ["crop", "blur"];
