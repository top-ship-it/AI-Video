// ===== STYLE KIT (default look for every reel) =====
// Soft cream background, navy text, periwinkle accents,
// flat-vector mascot characters in arch and circle tiles.

export const COLORS = {
  bg: "#F6F7EF", // cream background
  ink: "#12153A", // navy text / outlines
  lavender: "#BEC3DA", // periwinkle accent
  indigo: "#4E5380", // secondary text, key-word highlight
  pale: "#D9DBEC", // pale tiles / cards
  white: "#FFFFFF",
} as const;

// Accent colours for illustrations (icons only, never body text)
export const ACCENTS = {
  chai: "#C98B55", // milky tea
  chaiDark: "#8A5A33",
  gold: "#F2C26B", // pakora / sun
  rose: "#E9939B", // heart / tongue
  leaf: "#7FB685",
  leafDark: "#4F8A5E",
  sky: "#8FB4E3",
  hot: "#E8705B",
  grey: "#AEB3C2",
  glass: "#EEF3F6",
} as const;

export const VIDEO = {
  width: 1080,
  height: 1920,
  fps: 30,
} as const;

// Safe zones: keep text out of the top 14% and bottom 35% (Instagram UI covers them)
export const SAFE = {
  top: Math.round(VIDEO.height * 0.14), // 269 px
  bottom: Math.round(VIDEO.height * 0.35), // 672 px
  side: 72,
} as const;

export const FONT_FAMILY =
  "'Poppins', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

// Caption style
export const CAPTION = {
  fontSize: 76,
  fontWeight: 800,
  color: COLORS.ink, // words not yet spoken / already spoken
  activeBg: COLORS.ink, // pill behind the word being spoken
  activeColor: COLORS.bg, // text of the word being spoken
  keyWordColor: COLORS.indigo, // key words in a different colour
  maxWordsPerLine: 3,
} as const;
