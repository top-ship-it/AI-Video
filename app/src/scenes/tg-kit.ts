// Top Grills explainer toolkit, 9:16 Instagram reel (1080x1920): shared look for every plate.
// Every plate: a real Top Grills photo behind (slow push-in, darkened, graph paper over it), a scrolling spec
// ticker, viewfinder brackets, an orange sweep + zoom punch at the cut, floating embers, plotter pen + spark,
// karaoke captions (digits for spoken numbers) placed above Instagram's bottom UI.
// Everything is a pure function of time.
import type * as THREE from 'three';
import { Scene, type Frame, type PostOverrides } from '../engine/scene';
import { Layer2D, W, H } from '../engine/gl';
import { LineBatch } from '../engine/lines';
import { F as BASE_F, font } from '../engine/type';
import { HEX as BASE_HEX, rgba as baseRgba } from '../engine/palette';
import type { Lyrics, Word } from '../engine/lyrics';
import { TITLES, renderTitles } from './tg-3d';
import { clamp, ease, hash, hexToLinear, lerp, polylineLengths, pointAtLength, prog, TAU, type V2 } from '../engine/util';

export { font, W, H, clamp, ease, prog, lerp, TAU };

// ------------------------------------------------------------------ style pack (Style Clone)
// A style pack (factory/styles/<id>/style.json, copied to data/style.json) can swap the fonts, switch the
// background chrome on/off, grade the photos (e.g. black & white), set grain/bloom/vignette and the zoom punch.
// Templates call F.archivo(...) for display text: with a style font it returns that font (per weight).
// indic: a Gujarati / Devanagari font that matches the Latin one (e.g. Poppins → Hind Vadodara, both Indian Type
// Foundry), so Indian words do not fall back to a system font that looks nothing like the reference (team, 9 Dec 2026)
type FontRole = { family: string; file: string; upper?: boolean; tracking?: number; indic?: string };
export const STYLE = {
  display: null as FontRole | null,
  caption: null as FontRole | null,
  chrome: { grid: true, ticker: true, brackets: true, embers: true, chapter: true },
  look: { post: {} as PostOverrides, photoFilter: '', photoDark: 1 },
  punch: 0.05,
  /** true = the style's photo grade on every scene (old behaviour); false = per-scene grades, colour by default */
  gradeAll: false,
};

// ------------------------------------------------------------------ colour grade per scene
// A scene picks its grade with params.grade: a name below, "style" (the style pack's grade) or any CSS filter.
// Without one, a scene stays in colour: a style's black-and-white grade is an accent for chosen scenes, not a filter
// over the whole reel (colour-keeping parts of the style grade, like contrast, still apply).
export const GRADES: Record<string, string> = {
  natural: '',
  vivid: 'saturate(1.28) contrast(1.08)',
  warm: 'sepia(0.16) saturate(1.15) contrast(1.05)',
  golden: 'sepia(0.28) saturate(1.2) brightness(1.04)',
  cool: 'saturate(0.92) hue-rotate(-10deg) contrast(1.08)',
  muted: 'saturate(0.55) contrast(1.06)',
  mono: 'grayscale(1) contrast(1.15) brightness(1.04)',
  noir: 'grayscale(1) contrast(1.35) brightness(0.95)',
  cinematic: 'contrast(1.14) saturate(1.1) sepia(0.1) hue-rotate(-8deg)', // film look: deep contrast, warm skin, cool shadows feel
  fresh: 'saturate(1.2) brightness(1.05) contrast(1.04)', // bright, clean, daytime
  dramatic: 'contrast(1.3) saturate(0.85) brightness(0.92)', // tension, the problem
  sunset: 'sepia(0.35) saturate(1.35) hue-rotate(-12deg) brightness(1.03)', // evening, emotion, family
};
/** The grade the current scene draws its photos with (set by TgPlate.render). */
export const GRADE = { filter: '' };
/** Drop the colour-removing parts (grayscale / strong sepia) of a style grade, keep the rest. */
const keepColour = (f: string) => f.replace(/grayscale\([^)]*\)/g, '').replace(/sepia\((0?\.[6-9]\d*|1(\.0+)?)\)/g, '').trim();
export function resolveGrade(g: unknown): string {
  if (typeof g === 'string' && g) return g === 'style' ? STYLE.look.photoFilter : GRADES[g] ?? g;
  return STYLE.gradeAll ? STYLE.look.photoFilter : keepColour(STYLE.look.photoFilter);
}
const w100 = (w: number) => Math.min(900, Math.max(100, Math.round(w / 100) * 100));
const alias = (role: 'display' | 'caption', weight: number) => `TG-${role}-${w100(weight)}`;
export const F = {
  ...BASE_F,
  archivo(width = 100, weight = 700): string { return STYLE.display ? alias('display', weight) : BASE_F.archivo(width, weight); },
};
/** Caption font: the style's caption font, else its display font, else Archivo. */
export const captionFamily = (width: number, weight: number) => (STYLE.caption ? alias('caption', weight) : STYLE.display ? alias('display', weight) : BASE_F.archivo(width, weight));
/** Register a style's fonts (one alias family per weight, so canvas font strings can pick the weight). */
export async function loadStyleFonts(fonts: { display?: FontRole; caption?: FontRole } | undefined) {
  for (const role of ['display', 'caption'] as const) {
    const r = fonts?.[role];
    if (!r?.file) continue;
    const buf = await (await fetch(`fonts/extra/${r.file}`)).arrayBuffer();
    for (let w = 100; w <= 900; w += 100) {
      const ff = new FontFace(alias(role, w), buf, { weight: String(w) });
      await ff.load();
      document.fonts.add(ff);
    }
    // the Indian-script companion under the SAME family name, limited to those letters: added last, so the browser
    // takes it first for Gujarati / Devanagari and the Latin font for everything else
    if (r.indic) {
      const res = await fetch(`fonts/extra/${r.indic}`);
      if (res.ok) {
        const ib = await res.arrayBuffer();
        for (let w = 100; w <= 900; w += 100) {
          const ff = new FontFace(alias(role, w), ib, { weight: String(w), unicodeRange: 'U+0900-097F, U+0A80-0AFF, U+200C-200D, U+25CC' });
          await ff.load();
          document.fonts.add(ff);
        }
      }
    }
    STYLE[role] = r;
  }
}
export type StylePack = {
  id?: string; name?: string;
  theme?: string | Record<string, string>;
  captionStyle?: string;
  transitions?: string[];
  fonts?: { display?: FontRole; caption?: FontRole };
  chrome?: Partial<typeof STYLE.chrome>;
  look?: { grain?: number; bloom?: number; vignette?: number; halation?: number; ca?: number; photoFilter?: string; photoDark?: number };
  punch?: number;
};
/** Apply everything a style pack sets except fonts (loadStyleFonts is async). */
export function applyStyle(s: StylePack | null | undefined) {
  if (!s) return;
  if (s.theme) applyTheme(s.theme);
  if (s.captionStyle) REEL.captionStyle = s.captionStyle;
  if (s.transitions?.length) REEL.transition = s.transitions[0]!;
  Object.assign(STYLE.chrome, s.chrome ?? {});
  const L = s.look ?? {};
  STYLE.look.post = Object.fromEntries(Object.entries({ grain: L.grain, bloom: L.bloom, vignette: L.vignette, halation: L.halation, ca: L.ca }).filter(([, v]) => typeof v === 'number')) as PostOverrides;
  STYLE.look.photoFilter = L.photoFilter ?? '';
  STYLE.look.photoDark = L.photoDark ?? 1;
  if (typeof s.punch === 'number') STYLE.punch = s.punch;
}

// ------------------------------------------------------------------ theme (set from the reel spec)
// Plates use these keys; a theme swaps their values. ink = background, ink2 = panels, graphite/ash = dim/muted
// lines and text, bone = main text, signal = accent, ember = second accent.
type Key = keyof typeof BASE_HEX;
export const HEX = { ...BASE_HEX } as { -readonly [K in Key]: string };
export const LIN = {} as { [K in Key]: [number, number, number] };
export function rgba(k: Key | string, a = 1) { return baseRgba((HEX as Record<string, string>)[k] ?? k, a); }
export type ThemeTokens = Partial<Record<Key, string>>;
export const THEMES: Record<string, ThemeTokens> = {
  'ink-signal': {}, // the look of the first Top Grills reel (engine defaults): black + hazard orange
  'royal-gold': { ink: '#070B1A', ink2: '#111833', graphite: '#4A5272', ash: '#9AA3C0', bone: '#F4EFE2', signal: '#E8B04A', ember: '#FFD27A' }, // lion-logo navy + gold
  blueprint: { ink: '#04101F', ink2: '#0A1D36', graphite: '#3F6187', ash: '#8FB3D9', bone: '#EAF4FF', signal: '#39C6FF', ember: '#9BE7FF' },
  crimson: { ink: '#0F0609', ink2: '#1D0C12', graphite: '#5E3A44', ash: '#B08C95', bone: '#FBEFF1', signal: '#FF3D5A', ember: '#FF8A9B' },
  emerald: { ink: '#05100C', ink2: '#0B1D16', graphite: '#3D5E51', ash: '#94B5A7', bone: '#ECF7F1', signal: '#2EE59D', ember: '#B4FF6A' },
  'violet-neon': { ink: '#0A0614', ink2: '#160D29', graphite: '#4D3D6E', ash: '#A596C7', bone: '#F3EEFF', signal: '#B46CFF', ember: '#FF6CD9' },
};
export const CAPTION_STYLES = ['orange-tile', 'glass-pill', 'underline', 'giant', 'typewriter', 'glow', 'bold-stroke', 'highlight', 'cascade', 'keyword-stack'] as const;
export const TRANSITIONS = ['sweep', 'iris', 'slats', 'flash', 'glitch', 'shutter', 'whip', 'zoom', 'leak'] as const;
/** Camera energy for the whole reel (spec.camera): calm 0.5 · normal 1 · energetic 1.6 · off 0. */
export const CAMERA = { amount: 1 };
const IMPACT_KEYS = ['title', 'big', 'slam', 'stamp', 'busted', 'value', 'win', 'myth', 'price', 'word1', 'word2', 'fact'];
export function applyTheme(t: string | ThemeTokens | undefined) {
  const tokens = typeof t === 'string' ? THEMES[t] ?? {} : t ?? {};
  Object.assign(HEX, BASE_HEX, tokens);
  for (const k of Object.keys(HEX) as Key[]) LIN[k] = hexToLinear(HEX[k]);
}
applyTheme(undefined);

/** Start time of the first word matching `q` (case/punctuation-insensitive) at or after `from`. */
export function wordAt(lyrics: Lyrics, q: string, from = 0): number {
  // compare cleaned words on both sides; a cue may also be one part of a hyphenated word ("મરીન" in "મરીન-ગ્રેડ")
  const k = bare(q), part = (s: string) => s.split(/[-‐–]/).some((x) => bare(x) === k);
  const w = lyrics.words.find((x) => x.start >= from - 0.25 && (bare(x.w) === k || part(x.w)));
  if (!w) throw new Error(`word "${q}" not found after ${from.toFixed(2)} s`);
  return w.start;
}

// Layout zones (px): Instagram covers the top ~220 and the bottom ~420 with its UI.
export const Z = { chrome: 150, ticker: 215, top: 270, bottom: 1300, caption: 1430 };

const imgCache = new Map<string, Promise<HTMLImageElement>>();
export function loadImg(url: string): Promise<HTMLImageElement> {
  let p = imgCache.get(url);
  if (!p) {
    p = (async () => { const img = new Image(); img.src = url; await img.decode(); return img; })();
    imgCache.set(url, p);
  }
  return p;
}

// ------------------------------------------------------------------ base plate
export type PhotoBg = { src: string; dark?: number; z0?: number; z1?: number; px0?: number; px1?: number; py?: number };

export abstract class TgPlate extends Scene {
  layer = new Layer2D();
  glow = new LineBatch(8000, { screen2D: true, blend: 'add' });
  caption = true;
  chapter = '';
  bg: PhotoBg | null = null;
  bgImg: HTMLImageElement | null = null;
  brackets = true;
  embers = true;
  ticker = true; // story pictures turn the facts ticker off
  private cam: { punch: number[]; hit: number[] } | null = null;

  /**
   * The editor's camera over the whole frame: a slow push-in through the scene, a quick punch-in on each *key* word
   * (at most one per 1.2 s), a short shake on impact cues (params.at title / big / slam / stamp / busted / value …)
   * and a very small handheld drift. Pure function of time; strength from spec.camera.
   */
  camera(f: Frame): { zoom: number; shake: [number, number] } {
    const A = CAMERA.amount;
    if (!A) return { zoom: 1, shake: [0, 0] };
    if (!this.cam) {
      const { lyrics, start, end } = this.ctx;
      const punch: number[] = [];
      for (const w of lyrics.words as (Word & { key?: boolean })[]) if (w.key && w.start >= start + 0.45 && w.start < end - 0.25 && (!punch.length || w.start - punch.at(-1)! > 1.2)) punch.push(w.start);
      const hit: number[] = [];
      for (const [k, q] of Object.entries((this.ctx.params?.at ?? {}) as Record<string, unknown>)) {
        if (!IMPACT_KEYS.includes(k) || typeof q !== 'string') continue;
        try { const t = wordAt(lyrics, q, start); if (t < end) hit.push(t); } catch { /* cue checked by the factory */ }
      }
      this.cam = { punch, hit };
    }
    let z = 1 + 0.015 * A * ease.inOutQuad(f.p);
    for (const t of this.cam.punch) {
      const d = f.t - t;
      if (d >= -0.03 && d < 0.6) z += 0.035 * A * (d < 0.08 ? ease.outCubic(clamp((d + 0.03) / 0.11)) : 1 - ease.inOutCubic(clamp((d - 0.08) / 0.52)));
    }
    let sx = 0, sy = 0;
    for (const t of this.cam.hit) {
      const d = f.t - t;
      if (d >= 0 && d < 0.32) { const k = (1 - d / 0.32) ** 2 * 14 * A; sx += Math.sin(d * 95) * k; sy += Math.cos(d * 77) * k * 0.7; z += 0.02 * A * (1 - d / 0.32); }
    }
    const hd = 1.6 * A;
    sx += Math.sin(f.t * 0.9) * hd + Math.sin(f.t * 2.3 + 1) * hd * 0.4;
    sy += Math.cos(f.t * 0.7 + 2) * hd;
    return { zoom: z, shake: [sx, sy] };
  }

  abstract draw(c: CanvasRenderingContext2D, f: Frame): PostOverrides | void;
  drawGlow(_lb: LineBatch, _f: Frame) {}
  /** Real 3D geometry over the 2D layer (before glow and titles). */
  draw3D(_renderer: THREE.WebGLRenderer, _out: THREE.WebGLRenderTarget, _f: Frame) {}
  /** A param from the reel spec (scene.params), or the fallback. */
  p<T>(key: string, fallback: T): T { const v = this.ctx.params?.[key]; return v === undefined ? fallback : (v as T); }
  /** Time of the cue word for `key` (spec scene.params.at[key], else `word`), searched from this scene's start. */
  at(key: string, word: string): number {
    const set = this.ctx.params?.at?.[key] as string | undefined;
    if (set) return wordAt(this.ctx.lyrics, set, this.ctx.start); // a cue the spec chose must exist (the validator checks it)
    // the template's default cue words are Hinglish ("sawaal", "safety"): in another language they are not spoken,
    // so an unset cue falls back to a moment early in the scene, one after the other
    try { return wordAt(this.ctx.lyrics, word, this.ctx.start); }
    catch { return this.ctx.start + 0.25 + 0.4 * (this.fallbackN++); }
  }
  private fallbackN = 0;
  /** True when the template's default cue word is spoken in this scene (false in a non-Hinglish reel), so its
   *  default Hinglish text is only shown where it fits the voice. */
  spoken(word: string): boolean { try { wordAt(this.ctx.lyrics, word, this.ctx.start); return true; } catch { return false; } }
  /** Background photo from params.bg (string or PhotoBg), else the plate's default. */
  useBg(def: PhotoBg) {
    const b = this.ctx.params?.bg;
    // "none": no photo, a drawn infographic background (so reels don't repeat the same few photos)
    if (b === 'none' || b === 'drawn') { this.bg = null; this.drawnBg = true; return; }
    this.bg = typeof b === 'string' ? { ...def, src: b } : { ...def, ...(b ?? {}) };
  }
  drawnBg = false;
  /** Subclasses set `bg` and timings here. */
  setup(): void | Promise<void> {}

  override async init() {
    await this.setup();
    if (this.bg) this.bgImg = await loadImg(this.bg.src);
  }

  render(f: Frame, out: THREE.WebGLRenderTarget) {
    GRADE.filter = resolveGrade(this.ctx.params?.grade);
    const { renderer, comp, lyrics } = this.ctx;
    const L = this.layer;
    L.clear(HEX.ink);
    const c = L.ctx;
    if (this.bg && this.bgImg) {
      const b = this.bg;
      cover(c, this.bgImg, 0, 0, W, H, lerp(b.z0 ?? 1.0, b.z1 ?? 1.12, ease.inOutQuad(f.p)), lerp(b.px0 ?? -0.3, b.px1 ?? 0.3, f.p), b.py ?? 0);
      c.fillStyle = rgba('ink', clamp((b.dark ?? 0.72) * STYLE.look.photoDark, 0, 0.97)); c.fillRect(0, 0, W, H);
      vignette(c);
    } else if (this.drawnBg) drawnBackdrop(c, f.t, this.ctx.params?.grade);
    if (STYLE.chrome.grid) graphPaper(c, this.bg ? 0.45 : 0.7, 40, -f.t * 5, 0);
    TITLES.queue = TITLES.on && this.p<boolean>('titles3d', true) !== false ? [] : null;
    const post = this.draw(c, f) ?? {};
    const titles = TITLES.queue ?? [];
    TITLES.queue = null;
    if (this.brackets && STYLE.chrome.brackets) brackets(c, f);
    if (STYLE.chrome.ticker && this.ticker) ticker(c, f.t);
    if (this.chapter && STYLE.chrome.chapter) chrome(c, this.chapter);
    if (this.caption) drawCaption(c, lyrics, f.t);
    const kind = this.p<string>('transition', REEL.transition);
    const tr = transition(c, f, kind);
    comp.draw(renderer, L.upload(), out, { mode: 'replace' });
    this.draw3D(renderer, out, f);
    this.glow.clear();
    if (STYLE.chrome.embers && this.embers) embers(this.glow, f.t);
    this.drawGlow(this.glow, f);
    if (this.glow.count) this.glow.render(renderer, out);
    // the 3D titles sit over the 2D layer, so a transition that covers the frame hides them until it opens
    const covers = ['iris', 'slats', 'shutter'].includes(kind) ? clamp((f.lt - 0.18) / 0.27) : 1;
    renderTitles(renderer, out, titles, covers);
    // zoom punch at the cut
    const punch = 1 - prog(f.lt, 0, 0.35, ease.outCubic);
    const cam = this.camera(f);
    return { hud: 0, zoom: (1 + STYLE.punch * punch) * cam.zoom, shake: cam.shake, ...STYLE.look.post, ...tr, ...post };
  }
}

// ------------------------------------------------------------------ motion layer helpers
/** Drawn background for infographic scenes: theme gradient, a slow drifting light, and thin vertical cables with a
 *  glint running down them (the invisible-grill motif). Changes every frame, so it never looks like a still photo. */
// Grades only filter photos, so a motion-graphics reel (no photos, owner 4 Dec 2026) looked the same in every scene.
// The drawn backdrop's slow light takes a mood colour from the scene's named grade instead (11 Dec 2026), so colour
// follows the story; no grade / natural / style keeps the theme's signal colour as before.
const GLOW: Record<string, [number, number, number, number]> = {
  vivid: [58, 246, 246, 0.26], fresh: [70, 230, 170, 0.22], warm: [255, 170, 80, 0.2], golden: [255, 196, 90, 0.22],
  sunset: [255, 120, 70, 0.22], cool: [80, 140, 255, 0.22], muted: [150, 160, 165, 0.1], cinematic: [40, 190, 200, 0.16],
  dramatic: [235, 60, 60, 0.2], mono: [220, 220, 220, 0.12], noir: [200, 200, 200, 0.08],
};
export function drawnBackdrop(c: CanvasRenderingContext2D, t: number, grade?: unknown) {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, HEX.ink2 ?? HEX.ink); g.addColorStop(1, HEX.ink);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  const cx = W * (0.5 + 0.28 * Math.sin(t * 0.21)), cy = H * (0.34 + 0.12 * Math.cos(t * 0.16));
  const r = c.createRadialGradient(cx, cy, 0, cx, cy, W * 0.95);
  const m = typeof grade === 'string' ? GLOW[grade] : undefined;
  const glow = (a: number) => (m ? `rgba(${m[0]},${m[1]},${m[2]},${(a / 0.2) * m[3]})` : rgba('signal', a));
  r.addColorStop(0, glow(0.2)); r.addColorStop(0.55, glow(0.05)); r.addColorStop(1, glow(0));
  c.fillStyle = r; c.fillRect(0, 0, W, H);
  const n = 13;
  for (let i = 0; i < n; i++) {
    const x = 50 + (i * (W - 100)) / (n - 1);
    c.fillStyle = rgba('bone', 0.055); c.fillRect(x, 0, 1.5, H);
    const gy = ((t * 240 + i * 173) % (H + 500)) - 250;
    const lg = c.createLinearGradient(0, gy - 170, 0, gy + 170);
    lg.addColorStop(0, rgba('bone', 0)); lg.addColorStop(0.5, rgba('bone', 0.32)); lg.addColorStop(1, rgba('bone', 0));
    c.fillStyle = lg; c.fillRect(x - 0.5, gy - 170, 2.5, 340);
  }
  vignette(c);
}

export function vignette(c: CanvasRenderingContext2D) {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, rgba('ink', 0.75)); g.addColorStop(0.18, rgba('ink', 0));
  g.addColorStop(0.62, rgba('ink', 0)); g.addColorStop(1, rgba('ink', 0.9));
  c.fillStyle = g; c.fillRect(0, 0, W, H);
}

/** Scene-in transition, drawn over the first ~0.45 s of a plate. Returns post overrides (shake, flash). */
export function transition(c: CanvasRenderingContext2D, f: Frame, kind: string): PostOverrides {
  const lt = f.lt;
  if (lt > 0.5 || kind === 'none') return {};
  const p = ease.inOutCubic(clamp(lt / 0.45));
  switch (kind) {
    case 'iris': { // the new scene opens from a growing circle, with an accent ring on the edge
      const r = lerp(0, Math.hypot(W, H) / 2 + 40, p);
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.arc(W / 2, H * 0.45, r, 0, TAU, true); c.fillStyle = HEX.ink; c.fill();
      c.strokeStyle = HEX.signal; c.lineWidth = 8 * (1 - p) + 2; c.beginPath(); c.arc(W / 2, H * 0.45, r, 0, TAU); c.stroke(); c.restore();
      return {};
    }
    case 'slats': { // 8 vertical bars retract upwards, staggered
      const n = 8, bw = W / n;
      c.save(); c.fillStyle = HEX.ink;
      for (let i = 0; i < n; i++) { const q = ease.inOutCubic(clamp(lt / 0.45 * 1.6 - i * 0.08)); c.fillRect(i * bw, 0, bw + 1, H * (1 - q)); c.fillStyle = HEX.signal; c.fillRect(i * bw, H * (1 - q) - 6, bw + 1, q < 1 ? 6 : 0); c.fillStyle = HEX.ink; }
      c.restore();
      return {};
    }
    case 'flash': { // white flash + quick blur-in
      const a = Math.max(0, 1 - lt / 0.35);
      c.save(); c.fillStyle = `rgba(255,255,255,${0.75 * a * a})`; c.fillRect(0, 0, W, H); c.restore();
      return { flash: 0.15 * a };
    }
    case 'glitch': { // RGB-split slices for 0.3 s + shake
      if (lt > 0.32) return {};
      const k = 1 - lt / 0.32, cv = c.canvas, s = cv.width / W;
      c.save();
      for (let i = 0; i < 9; i++) {
        const y = hash(i, frameKey(f.t)) * H, h = 20 + hash(i, 3, frameKey(f.t)) * 140, dx = (hash(i, 5, frameKey(f.t)) - 0.5) * 160 * k;
        c.drawImage(cv, 0, y * s, cv.width, h * s, dx, y, W, h);
        c.fillStyle = rgba(i % 2 ? 'signal' : 'ember', 0.25 * k); c.fillRect(0, y, W, 3);
      }
      c.restore();
      return { shake: [(hash(1, frameKey(f.t)) - 0.5) * 24 * k, (hash(2, frameKey(f.t)) - 0.5) * 16 * k], ca: 6 * k };
    }
    case 'shutter': { // two panels slide apart (top up, bottom down)
      const h = (H / 2) * (1 - p);
      c.save(); c.fillStyle = HEX.ink2; c.fillRect(0, 0, W, h); c.fillRect(0, H - h, W, h);
      c.fillStyle = HEX.signal; if (p < 1) { c.fillRect(0, h - 4, W, 4); c.fillRect(0, H - h, W, 4); } c.restore();
      return {};
    }
    case 'whip': { // whip pan: the new scene arrives smeared sideways and snaps into place
      if (lt > 0.3) return {};
      const k = 1 - ease.outCubic(lt / 0.3), cv = c.canvas, s = cv.width / W, off = W * 0.32 * k;
      c.save(); c.globalAlpha = 0.22 * k;
      for (let n = 1; n <= 6; n++) c.drawImage(cv, 0, 0, cv.width, cv.height, off * (n / 6), 0, W, H);
      c.restore(); void s;
      return { shake: [off * 0.12, 0], ca: 5 * k };
    }
    case 'zoom': { // zoom-blur punch: radial streaks out of the centre, settling in 0.3 s
      if (lt > 0.32) return {};
      const k = 1 - ease.outCubic(lt / 0.32), cv = c.canvas;
      c.save();
      for (let n = 1; n <= 5; n++) { const z = 1 + 0.05 * n * k; c.globalAlpha = 0.2 * k; c.drawImage(cv, 0, 0, cv.width, cv.height, (W - W * z) / 2, (H - H * z) / 2, W * z, H * z); }
      c.restore();
      return { zoom: 1 + 0.1 * k * k, ca: 3 * k };
    }
    case 'leak': { // warm film light leak washing across the cut
      if (lt > 0.7) return {};
      const q = lt / 0.7, a = Math.sin(Math.PI * q);
      const x = lerp(-W * 0.3, W * 1.3, ease.inOutCubic(q)), y = H * (0.35 + 0.2 * Math.sin(q * 3));
      c.save(); c.globalCompositeOperation = 'screen';
      const g = c.createRadialGradient(x, y, 0, x, y, W * 0.9);
      g.addColorStop(0, `rgba(255,214,150,${0.85 * a})`); g.addColorStop(0.35, `rgba(255,140,60,${0.45 * a})`); g.addColorStop(1, 'rgba(255,90,40,0)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.restore();
      return { flash: 0.08 * a, halation: 0.3 };
    }
    default: { // 'sweep': an accent line wipes down the frame
      if (lt > 0.4) return {};
      const y = lerp(-40, H + 40, ease.inOutCubic(clamp(lt / 0.4)));
      const g = c.createLinearGradient(0, y - 160, 0, y);
      g.addColorStop(0, rgba('signal', 0)); g.addColorStop(1, rgba('signal', 0.35));
      c.fillStyle = g; c.fillRect(0, y - 160, W, 160);
      c.fillStyle = HEX.signal; c.fillRect(0, y - 3, W, 6);
      return {};
    }
  }
}
const frameKey = (t: number) => Math.round(t * 60);

/** Viewfinder corner brackets around the stage; they snap in at the cut and breathe. */
function brackets(c: CanvasRenderingContext2D, f: Frame) {
  const p = prog(f.lt, 0.05, 0.45, ease.outCubic);
  const m = lerp(120, 40, p) + Math.sin(f.t * 2) * 4, L = 60;
  const x0 = m, x1 = W - m, y0 = Z.top + 10, y1 = Z.bottom + 30;
  c.save(); c.strokeStyle = rgba('bone', 0.55 * p); c.lineWidth = 3;
  for (const [x, y, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]] as const) {
    c.beginPath(); c.moveTo(x, y + L * sy); c.lineTo(x, y); c.lineTo(x + L * sx, y); c.stroke();
  }
  const blink = Math.floor(f.t * 2) % 2 === 0 ? 1 : 0.25;
  c.fillStyle = rgba('signal', blink * p); c.beginPath(); c.arc(x0 + 18, y1 + 30, 7, 0, TAU); c.fill();
  c.restore();
  const s = Math.floor(f.t), fr = Math.floor((f.t - s) * 60);
  mono(c, `TG-CAM  00:${String(s).padStart(2, '0')}:${String(fr).padStart(2, '0')}`, x0 + 36, y1 + 30, 18, rgba('ash', 0.8 * p), 'left', 3);
}

export const REEL = {
  ticker: 'SS 316 MARINE GRADE   ·   2.5 MM CABLE   ·   430+ KGF PER LINE   ·   7 SAAL WARRANTY   ·   FREE SITE VISIT   ·   ',
  brand: 'TOP GRILLS',
  captionStyle: 'orange-tile' as string,
  transition: 'sweep' as string,
};
function ticker(c: CanvasRenderingContext2D, t: number) {
  c.save();
  c.fillStyle = 'rgba(10,10,11,0.6)'; c.fillRect(0, Z.ticker - 22, W, 44);
  c.strokeStyle = rgba('graphite', 0.8); c.lineWidth = 1;
  c.beginPath(); c.moveTo(0, Z.ticker - 22); c.lineTo(W, Z.ticker - 22); c.moveTo(0, Z.ticker + 22); c.lineTo(W, Z.ticker + 22); c.stroke();
  c.font = font(F.mono(500), 19); c.letterSpacing = '3px'; c.textBaseline = 'middle';
  const w = c.measureText(REEL.ticker).width;
  let x = -((t * 70) % w);
  c.fillStyle = HEX.ash;
  while (x < W) { c.fillText(REEL.ticker, x, Z.ticker + 1); x += w; }
  c.restore();
}

/** Slow floating embers (additive), deterministic. */
function embers(lb: LineBatch, t: number) {
  for (let i = 0; i < 26; i++) {
    const sp = 30 + hash(i, 7) * 50, ph = hash(i, 8);
    const life = (H + 200) / sp;
    const age = (t + ph * life) % life;
    const y = H + 100 - age * sp;
    const x = hash(i, 9) * W + Math.sin(t * (0.5 + hash(i, 10)) + i) * 30;
    const k = 0.35 + 0.4 * hash(i, 11);
    lb.seg2(x, y, x + 0.5, y + 6, 2.2, [LIN.ember[0] * k, LIN.ember[1] * k, LIN.ember[2] * k], 0.7);
  }
}

// ------------------------------------------------------------------ drawing helpers
export function cover(c: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, z = 1, px = 0, py = 0) {
  const s = Math.max(w / img.width, h / img.height) * z;
  const dw = img.width * s, dh = img.height * s;
  const ox = x + (w - dw) / 2 + (px * (dw - w)) / 2, oy = y + (h - dh) / 2 + (py * (dh - h)) / 2;
  c.save();
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  if (GRADE.filter) c.filter = GRADE.filter; // this scene's grade (params.grade), e.g. "grayscale(1) contrast(1.15)"
  c.drawImage(img, ox, oy, dw, dh);
  c.restore();
}

/** A framed photo card that pops in at t0 (scale + slide), with a white border and label. */
export function photoCard(c: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, t: number, t0: number, o: { label?: string; num?: string; z?: number; px?: number; rot?: number; from?: number } = {}) {
  const p = prog(t, t0 - 0.05, t0 + 0.4, ease.outBack);
  if (p <= 0) return 0;
  c.save();
  c.globalAlpha = Math.min(1, p * 1.6);
  c.translate(x + w / 2 + (1 - p) * (o.from ?? 0), y + h / 2 + (1 - p) * 140);
  c.rotate((o.rot ?? 0) * (1 - p * 0.6));
  c.scale(0.8 + 0.2 * p, 0.8 + 0.2 * p);
  c.translate(-(x + w / 2), -(y + h / 2));
  c.fillStyle = HEX.bone; c.fillRect(x - 8, y - 8, w + 16, h + 16);
  cover(c, img, x, y, w, h, o.z ?? 1.08, o.px ?? 0);
  if (o.label) {
    const g = c.createLinearGradient(0, y + h - 120, 0, y + h);
    g.addColorStop(0, 'rgba(10,10,11,0)'); g.addColorStop(1, 'rgba(10,10,11,0.85)');
    c.fillStyle = g; c.fillRect(x, y + h - 120, w, 120);
    c.font = font(F.archivo(112, 900), 52); c.fillStyle = HEX.bone; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText(o.label, x + 28, y + h - 44);
    if (o.num) { c.font = font(F.mono(600), 22); c.fillStyle = HEX.signal; c.fillText(o.num, x + 28, y + h - 92); }
  }
  c.restore();
  return p;
}

export function graphPaper(c: CanvasRenderingContext2D, alpha = 1, step = 40, dx = 0, dy = 0) {
  c.save();
  c.lineWidth = 1;
  for (let k = 0; k < 2; k++) {
    const s = k ? step * 5 : step;
    c.strokeStyle = rgba('graphite', (k ? 0.32 : 0.14) * alpha);
    c.beginPath();
    for (let x = ((dx % s) + s) % s; x < W; x += s) { c.moveTo(x, 0); c.lineTo(x, H); }
    for (let y = ((dy % s) + s) % s; y < H; y += s) { c.moveTo(0, y); c.lineTo(W, y); }
    c.stroke();
  }
  c.restore();
}

/** Letter spacing for `text`: none for Indic and other joined scripts (spacing pulls their letters apart). */
export const trackOf = (text: string, px: number) => /[ऀ-෿]/.test(text) ? '0px' : `${px}px`;

export function mono(c: CanvasRenderingContext2D, text: string, x: number, y: number, size = 22, color = rgba('ash'), align: CanvasTextAlign = 'left', track = 3) {
  c.save();
  c.font = font(F.mono(500), size);
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.letterSpacing = trackOf(text, track);
  c.fillText(text, x, y);
  c.restore();
}

/** Big Archivo display text with a pop-in at t0; shrinks to fit maxW. */
export function display(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, t: number, t0: number, o: { color?: string; width?: number; weight?: number; align?: CanvasTextAlign; s0?: number; alpha?: number; dur?: number; maxW?: number; hero?: boolean } = {}) {
  const p = prog(t, t0, t0 + (o.dur ?? 0.35), ease.outCubic);
  if (p <= 0) return 0;
  const s = (o.s0 ?? 1.25) + (1 - (o.s0 ?? 1.25)) * p;
  c.save();
  c.font = font(F.archivo(o.width ?? 100, o.weight ?? 900), size);
  if (STYLE.display?.upper) text = text.toUpperCase();
  if (STYLE.display?.tracking) c.letterSpacing = trackOf(text, STYLE.display.tracking);
  const mw = o.maxW ?? W - 100, tw = c.measureText(text).width;
  const fit = tw > mw ? mw / tw : 1;
  c.globalAlpha = clamp(p * 2) * (o.alpha ?? 1);
  if (TITLES.queue && o.hero) { // the scene's hero words: real 3D letters, drawn over the frame by TgPlate.render
    const m = c.getTransform(), pt = m.transformPoint({ x, y }), k = Math.hypot(m.a, m.b);
    TITLES.queue.push({ text, font: c.font, spacing: c.letterSpacing, x: pt.x, y: pt.y, size, scale: s * fit * k, rot: Math.atan2(m.b, m.a),
      color: o.color ?? HEX.bone, align: o.align ?? 'center', alpha: c.globalAlpha, p, t, t0 });
    c.restore();
    return p;
  }
  c.translate(x, y);
  c.scale(s * fit, s * fit);
  // flat titles, modern finish (as in the Top Grills website reels): blur into focus, a top-lit gradient, soft shadow
  const col = o.color ?? HEX.bone;
  const g = c.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
  g.addColorStop(0, col); g.addColorStop(1, shade(col, 0.22));
  c.fillStyle = g;
  c.textAlign = o.align ?? 'center';
  c.textBaseline = 'middle';
  if (p < 1) c.filter = `blur(${((1 - p) * 12).toFixed(1)}px)`;
  c.shadowColor = 'rgba(0,0,0,0.55)'; c.shadowBlur = 22; c.shadowOffsetY = 6;
  c.fillText(text, 0, 0);
  c.restore();
  return p;
}

export function stamp(c: CanvasRenderingContext2D, text: string, x: number, y: number, t: number, t0: number, size = 34, color: string = HEX.signal, rot = -0.05) {
  const p = prog(t, t0, t0 + 0.22, ease.outBack);
  if (p <= 0) return;
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.scale(1.6 - 0.6 * p, 1.6 - 0.6 * p);
  c.globalAlpha = clamp(p * 1.5);
  c.font = font(F.archivo(112, 900), size);
  c.letterSpacing = trackOf(text, 4);
  const w = c.measureText(text).width + size * 1.1, h = size * 1.7;
  c.fillStyle = 'rgba(10,10,11,0.75)'; c.fillRect(-w / 2, -h / 2, w, h);
  c.strokeStyle = color; c.lineWidth = 4;
  c.strokeRect(-w / 2, -h / 2, w, h);
  c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(text, 0, size * 0.04);
  c.restore();
}

/** Expanding ring burst at (x,y) after t0 (motion accent for hits). */
export function ringBurst(c: CanvasRenderingContext2D, x: number, y: number, t: number, t0: number, r0 = 40, r1 = 420, color = 'signal') {
  const p = prog(t, t0, t0 + 0.7, ease.outCubic);
  if (p <= 0 || p >= 1) return;
  c.save();
  for (let k = 0; k < 2; k++) {
    const q = clamp(p - k * 0.15);
    c.strokeStyle = rgba(color, (1 - q) * 0.8); c.lineWidth = 6 * (1 - q) + 1;
    c.beginPath(); c.arc(x, y, lerp(r0, r1, q), 0, TAU); c.stroke();
  }
  c.restore();
}

/** Spec chip: small rounded tag (mono) that slides in from the side at t0. */
export function chip(c: CanvasRenderingContext2D, text: string, x: number, y: number, t: number, t0: number, color: string = HEX.signal, align: 'left' | 'right' = 'left') {
  const p = prog(t, t0, t0 + 0.3, ease.outCubic);
  if (p <= 0) return;
  c.save();
  c.font = font(F.mono(600), 24); c.letterSpacing = trackOf(text, 3);
  const w = c.measureText(text).width + 40, h = 50;
  const x0 = (align === 'left' ? x : x - w) + (1 - p) * (align === 'left' ? -60 : 60);
  c.globalAlpha = p;
  c.fillStyle = 'rgba(10,10,11,0.8)'; c.strokeStyle = color; c.lineWidth = 2;
  c.beginPath(); c.roundRect(x0, y - h / 2, w, h, 25); c.fill(); c.stroke();
  c.fillStyle = color; c.textBaseline = 'middle'; c.fillText(text, x0 + 20, y + 1);
  c.restore();
}

// ------------------------------------------------------------------ plotter pen
export type Path = { pts: V2[]; L: Float32Array; len: number };
export function mkPath(pts: V2[]): Path {
  const L = polylineLengths(pts);
  return { pts, L, len: L[L.length - 1]! };
}
export function penStroke(c: CanvasRenderingContext2D, p: Path, frac: number, color: string = HEX.bone, width = 3): V2 | null {
  if (frac <= 0) return null;
  const s = Math.min(1, frac) * p.len;
  c.save();
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(p.pts[0]!.x, p.pts[0]!.y);
  for (let i = 1; i < p.pts.length; i++) {
    if (p.L[i]! <= s) c.lineTo(p.pts[i]!.x, p.pts[i]!.y);
    else { const h = pointAtLength(p.pts, p.L, s); c.lineTo(h.x, h.y); break; }
  }
  c.stroke();
  c.restore();
  return frac < 1 ? pointAtLength(p.pts, p.L, s) : null;
}
export function penHead(p: Path, t: number, t0: number, t1: number, e = ease.inOutCubic): V2 | null {
  if (t < t0 || t > t1) return null;
  return pointAtLength(p.pts, p.L, e(clamp((t - t0) / (t1 - t0))) * p.len);
}
/** The pen spark (themed: halo = accent, core white-hot) with sputtering particles. Deterministic in t. */
export function spark(lb: LineBatch, t: number, headAt: (t: number) => V2 | null, scale = 1, seed = 1) {
  const A = LIN.signal, E = LIN.ember;
  const rate = 70, life = 0.45, speed = 200, g = 520;
  for (let n = Math.floor((t - life) * rate); n <= Math.floor(t * rate); n++) {
    const tb = n / rate; if (tb > t) continue;
    const age = t - tb, h = headAt(tb); if (!h) continue;
    const a = hash(n, seed) * TAU, sp = speed * (0.25 + hash(n, seed + 1) ** 2 * 1.2), lf = life * (0.35 + 0.65 * hash(n, seed + 2));
    if (age > lf) continue;
    const vx = Math.cos(a) * sp, vy = Math.sin(a) * sp - speed * 0.3, a0 = Math.max(0, age - 0.018);
    const k = 1 - age / lf, heat = k * k;
    const col: [number, number, number] = [(A[0] + (1 - A[0]) * heat) * 2.2, (A[1] + (0.85 - A[1]) * heat) * 2.2, (A[2] + (0.6 - A[2]) * heat) * 2.2];
    lb.seg2(h.x + vx * a0, h.y + vy * a0 + 0.5 * g * a0 * a0, h.x + vx * age, h.y + vy * age + 0.5 * g * age * age, 1.6 * (0.5 + k * 0.7), col, Math.min(1, k * 1.4));
  }
  const h = headAt(t);
  if (!h) return;
  const I = 0.85 + 0.15 * Math.sin(t * 91.7) * Math.sin(t * 57.3);
  lb.seg2(h.x, h.y, h.x + 0.01, h.y, 26 * scale, [A[0] * 0.5 * I, A[1] * 0.5 * I, A[2] * 0.5 * I], 0.35);
  lb.seg2(h.x, h.y, h.x + 0.01, h.y, 12 * scale, [E[0] * 2.5 * I, E[1] * 2.5 * I, E[2] * 2.5 * I], 0.8);
  lb.seg2(h.x, h.y, h.x + 0.01, h.y, 5 * scale, [6 * I, 5.5 * I, 5 * I], 1);
  for (let i = 0; i < 4; i++) {
    const a = i * (TAU / 4) + t * 3 + 0.4, r = (9 + 5 * hash(Math.floor(t * 30), i)) * scale;
    lb.seg2(h.x, h.y, h.x + Math.cos(a) * r, h.y + Math.sin(a) * r, 1.2 * scale, [E[0] * 3 * I, E[1] * 3 * I, E[2] * 3 * I], 0.8);
  }
}
export function hotLine(lb: LineBatch, x0: number, y0: number, x1: number, y1: number, k: number, w = 3) {
  if (k <= 0.01) return;
  lb.seg2(x0, y0, x1, y1, w, [LIN.signal[0] * 2 * k, LIN.signal[1] * 2 * k, LIN.signal[2] * 2 * k], 1);
}

// ------------------------------------------------------------------ captions
// Key words: from the script's *stars* (lyrics.json words with key:true), plus these brand words.
const KEY = new Set(['ss', '316', '2.5', 'top', 'grills', 'topgrills.in', '430', '7']);
// Spoken numbers shown as digits. A spec can add more with `numbers: [{ say: "chaar sau tees", show: "430" }]`.
// "a|b" shows a, then keeps the next word b (e.g. "saat saal" → "7" "saal").
export const MERGE: [string[], string][] = [[['do', 'point', 'paanch'], '2.5'], [['chaar', 'sau', 'tees'], '430'], [['topgrills', 'dot', 'in'], 'topgrills.in'], [['saat', 'saal'], '7|saal'],
  [['ek', 'sau', 'pachaas'], '150'], [['bees', 'saal'], '20|saal'], [['das', 'saal'], '10|saal'], [['pachchees', 'sau'], '2,500'], [['assi'], '80'], [['aath'], '8']];
const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}.]/gu, '').replace(/\.+$/, ''); // any script (Gujarati too)

type Tok = { w: string; start: number; end: number; key: boolean };
const tokCache = new WeakMap<object, Tok[]>();
function tokens(words: Word[]): Tok[] {
  const hit = tokCache.get(words);
  if (hit) return hit;
  const out: Tok[] = [];
  for (let i = 0; i < words.length; ) {
    let done = false;
    for (const [seq, rep] of MERGE) {
      if (seq.every((s, j) => words[i + j] && bare(words[i + j]!.w) === bare(s))) { // both sides cleaned: "sixty-three" = "sixtythree"
        const last = words[i + seq.length - 1]!;
        const punct = last.w.match(/[.,?!…:]+$/)?.[0] ?? '';
        if (rep.includes('|')) {
          const [a, b] = rep.split('|') as [string, string];
          out.push({ w: a, start: words[i]!.start, end: words[i]!.end, key: true });
          out.push({ w: b + punct, start: last.start, end: last.end, key: false });
        } else out.push({ w: rep + (rep.endsWith('.in') ? '' : punct), start: words[i]!.start, end: last.end, key: true });
        i += seq.length; done = true; break;
      }
    }
    if (done) continue;
    const w = words[i]!;
    out.push({ w: w.w, start: w.start, end: w.end, key: (w as Word & { key?: boolean }).key === true || KEY.has(bare(w.w)) });
    i++;
  }
  tokCache.set(words, out);
  return out;
}

/**
 * Karaoke captions above Instagram's bottom UI, in one of CAPTION_STYLES (REEL.captionStyle, from the spec):
 * orange-tile (live word on an accent tile) · glass-pill (frosted pill, live word accent) · underline (live word gets a
 * sliding accent bar) · giant (one huge word at a time) · typewriter (mono, letters type on) · glow (live word glows).
 */
export function drawCaption(c: CanvasRenderingContext2D, lyrics: Lyrics, t: number, y = Z.caption, style = REEL.captionStyle) {
  const line = lyrics.lines.find((l) => t >= l.start - 0.15 && t < l.end + 0.5);
  if (!line) return;
  const toks = tokens(line.words);
  if (style === 'giant') return captionGiant(c, toks, t, y);
  if (style === 'keyword-stack') return captionKeywordStack(c, toks, t, y);
  const maxN = style === 'typewriter' || style === 'cascade' ? 5 : style === 'bold-stroke' ? 3 : 4;
  const chunks: Tok[][] = [];
  let cur: Tok[] = [];
  for (const k of toks) {
    cur.push(k);
    if (cur.length >= maxN || /[.,?!…:]$/.test(k.w)) { chunks.push(cur); cur = []; }
  }
  if (cur.length) chunks.push(cur);
  let ch = chunks[0]!;
  for (const x of chunks) if (x[0]!.start - 0.1 <= t) ch = x;
  const t0 = ch[0]!.start;
  const pop = prog(t, t0 - 0.1, t0 + 0.15, ease.outBack);
  const fam = style === 'typewriter' ? F.mono(600) : captionFamily(style === 'underline' ? 112 : 100, style === 'glass-pill' ? 700 : style === 'bold-stroke' ? 900 : 800);
  let size = style === 'typewriter' ? 50 : style === 'glass-pill' ? 58 : style === 'bold-stroke' ? 80 : style === 'cascade' ? 62 : 64;
  c.save();
  c.font = font(fam, size);
  c.textBaseline = 'middle';
  const upper = style === 'underline' || style === 'bold-stroke' || !!STYLE.caption?.upper;
  const text = (k: Tok) => (upper ? k.w.toUpperCase() : k.w);
  const gap = style === 'typewriter' ? 22 : style === 'bold-stroke' ? Math.round(size * 0.32) : style === 'cascade' ? 22 : 18;
  let ws = ch.map((k) => c.measureText(text(k)).width);
  let total = ws.reduce((a, b) => a + b, 0) + gap * (ch.length - 1);
  if (total > W - 140) { size = Math.floor((size * (W - 140)) / total); c.font = font(fam, size); ws = ch.map((k) => c.measureText(text(k)).width); total = ws.reduce((a, b) => a + b, 0) + gap * (ch.length - 1); }
  if (style !== 'typewriter' && style !== 'cascade') {
    c.translate(W / 2, y); c.scale(0.85 + 0.15 * pop, 0.85 + 0.15 * pop);
    if (style === 'bold-stroke') c.rotate((hash(Math.round(t0 * 10), 41) - 0.5) * 0.06); // each phrase lands at a slightly different angle
    c.translate(-W / 2, -y);
  }
  if (style === 'glass-pill') {
    c.fillStyle = rgba('ink', 0.62); c.strokeStyle = rgba('bone', 0.22); c.lineWidth = 2;
    c.beginPath(); c.roundRect((W - total) / 2 - 34, y - size * 0.85, total + 68, size * 1.7, size * 0.85); c.fill(); c.stroke();
  }
  if (style === 'typewriter') {
    c.fillStyle = rgba('ink', 0.75); c.fillRect((W - total) / 2 - 24, y - size * 0.8, total + 48, size * 1.6);
    c.fillStyle = HEX.signal; c.fillRect((W - total) / 2 - 24, y - size * 0.8, 6, size * 1.6);
  }
  let x = (W - total) / 2;
  ch.forEach((k, i) => {
    const said = t >= k.start;
    const nx = ch[i + 1];
    const live = said && (nx ? t < nx.start : t < k.end + 0.3);
    const word = text(k);
    c.shadowColor = 'rgba(0,0,0,0.55)'; c.shadowBlur = 18; c.shadowOffsetY = 4;
    // modern entry (website reels): the word sharpens from a blur and settles up as it is spoken
    const qIn = said ? prog(t, k.start - 0.05, k.start + 0.16, ease.outCubic) : 1;
    c.save();
    if (qIn < 1) { c.filter = `blur(${((1 - qIn) * 9).toFixed(1)}px)`; c.translate(0, (1 - qIn) * 14); }
    const kg = c.createLinearGradient(0, y - size * 0.5, 0, y + size * 0.5);
    kg.addColorStop(0, HEX.ember); kg.addColorStop(1, shade(HEX.ember, 0.3));
    switch (style) {
      case 'glass-pill':
        c.fillStyle = live ? HEX.signal : k.key && said ? kg : said ? HEX.bone : rgba('bone', 0.5);
        c.shadowBlur = 0; c.fillText(word, x, y + 2); break;
      case 'underline': {
        c.fillStyle = said ? (k.key ? kg : HEX.bone) : rgba('bone', 0.4);
        c.fillText(word, x, y + 2);
        if (live) { const q = prog(t, k.start, k.start + 0.18, ease.outCubic); c.shadowBlur = 0; c.fillStyle = HEX.signal; c.fillRect(x, y + size * 0.55, ws[i]! * q, 8); }
        break;
      }
      case 'typewriter': {
        const n = !said ? 0 : live ? Math.ceil(word.length * clamp((t - k.start) / Math.max(0.08, (nx?.start ?? k.end) - k.start))) : word.length;
        c.shadowBlur = 0; c.fillStyle = k.key ? kg : HEX.bone; c.fillText(word.slice(0, n), x, y + 2);
        if (live && Math.floor(t * 4) % 2 === 0) { const cw = c.measureText(word.slice(0, n)).width; c.fillStyle = HEX.signal; c.fillRect(x + cw + 3, y - size * 0.45, size * 0.5, size * 0.9); }
        break;
      }
      case 'glow':
        if (live) { c.shadowColor = HEX.signal; c.shadowBlur = 30; c.fillStyle = HEX.bone; c.fillText(word, x, y + 2); c.fillText(word, x, y + 2); }
        else { c.fillStyle = k.key && said ? kg : said ? rgba('bone', 0.85) : rgba('bone', 0.35); c.fillText(word, x, y + 2); }
        break;
      case 'bold-stroke': { // pro reel captions: heavy caps, thick black outline, the live word bigger in the accent colour
        const sc = live ? 1 + 0.05 + 0.05 * (1 - prog(t, k.start, k.start + 0.16, ease.outCubic)) : 1; // a small bounce; the gap below leaves room
        c.save(); c.translate(x + ws[i]! / 2, y + 2); c.scale(sc, sc);
        c.lineJoin = 'round'; c.miterLimit = 2; c.lineWidth = size * 0.2; c.strokeStyle = 'rgba(0,0,0,0.92)'; c.shadowBlur = 18;
        c.strokeText(word, -ws[i]! / 2, 0);
        c.shadowBlur = 0; c.fillStyle = live ? HEX.signal : k.key && said ? kg : HEX.bone;
        c.fillText(word, -ws[i]! / 2, 0);
        c.restore();
        break;
      }
      case 'highlight': { // a marker swipes behind the live word
        if (live) {
          const q = prog(t, k.start - 0.02, k.start + 0.12, ease.outCubic);
          c.save(); c.shadowColor = 'transparent'; c.fillStyle = HEX.signal;
          const mt = c.measureText(word), up = Math.max(size * 0.5, mt.actualBoundingBoxAscent - 2 + 10), dn = Math.max(size * 0.52, mt.actualBoundingBoxDescent + 2 + 8); // tall enough for Gujarati / Hindi marks above and below the line
          c.beginPath(); c.moveTo(x - 10, y + 2 - up); c.lineTo(x - 10 + (ws[i]! + 22) * q, y + 2 - up - size * 0.06); c.lineTo(x - 14 + (ws[i]! + 22) * q, y + 2 + dn); c.lineTo(x - 14, y + 2 + dn + size * 0.06); c.closePath(); c.fill();
          c.restore(); c.fillStyle = HEX.ink; c.shadowBlur = 0;
        } else c.fillStyle = k.key && said ? kg : said ? HEX.bone : rgba('bone', 0.55);
        c.fillText(word, x, y + 2);
        break;
      }
      case 'cascade': { // words drop in one by one as they are spoken and stay; key words larger in the accent colour
        if (!said) break;
        const q = prog(t, k.start - 0.04, k.start + 0.2, ease.outBack);
        c.save(); c.globalAlpha = clamp(q * 1.6);
        const ks = k.key ? 1.22 : 1;
        c.translate(x + ws[i]! / 2, y + 2 - (1 - q) * 46); c.scale(ks, ks);
        c.fillStyle = k.key ? HEX.signal : live ? HEX.bone : rgba('bone', 0.88);
        c.fillText(word, -ws[i]! / 2, 0);
        c.restore();
        break;
      }
      default: // orange-tile
        if (live) {
          c.shadowColor = 'transparent'; c.fillStyle = HEX.signal;
          const mt = c.measureText(word), up = Math.max(size * 0.62, mt.actualBoundingBoxAscent + 10), dn = Math.max(size * 0.58, mt.actualBoundingBoxDescent + 10); // fits Gujarati / Hindi marks
          c.beginPath(); c.roundRect(x - 10, y + 2 - up, ws[i]! + 20, up + dn, 10); c.fill();
          c.fillStyle = HEX.ink;
        } else c.fillStyle = k.key && said ? kg : said ? HEX.bone : rgba('bone', 0.45);
        c.fillText(word, x, y + 2);
    }
    c.restore();
    x += ws[i]! + gap;
  });
  c.restore();
}

/** One giant word at a time, popping in on its start; key words in the accent colour. */
function captionGiant(c: CanvasRenderingContext2D, toks: Tok[], t: number, y: number) {
  let k: Tok | undefined;
  for (const x of toks) if (x.start <= t + 0.02) k = x;
  if (!k) return;
  const pop = prog(t, k.start - 0.02, k.start + 0.16, ease.outBack);
  const word = k.w.replace(/[.,?!…:]+$/, '').toUpperCase();
  c.save();
  let size = 132;
  c.font = font(captionFamily(125, 900), size);
  const w = c.measureText(word).width;
  if (w > W - 120) { size = Math.floor((size * (W - 120)) / w); c.font = font(captionFamily(125, 900), size); }
  c.translate(W / 2, y); c.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.shadowColor = 'rgba(0,0,0,0.85)'; c.shadowBlur = 26;
  c.fillStyle = k.key ? HEX.signal : HEX.bone;
  c.fillText(word, 0, 0);
  c.restore();
}

/** A hex colour mixed toward black (f = 0..1). */
function shade(hex: string, f: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const ch = (s: number) => Math.round(((n >> s) & 255) * (1 - f));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

/**
 * The Top Grills website-reel look: a phrase is shown as small white lead-in words, the key word huge in a
 * cyan-to-teal gradient (it blurs into focus as it is said) and small trailing words under its right edge.
 * Phrases without a key word stay small. Key words = the *starred* script words.
 */
function captionKeywordStack(c: CanvasRenderingContext2D, toks: Tok[], t: number, y: number) {
  const chunks: Tok[][] = [];
  let cur: Tok[] = [];
  const keyAt = (ch: Tok[]) => ch.findIndex((k) => k.key);
  for (const k of toks) {
    cur.push(k);
    const ki = keyAt(cur);
    // a phrase ends on punctuation, 3 words after its key word, or at 6 words
    if (/[.,?!…:]$/.test(k.w) || (ki >= 0 && cur.length - 1 - ki >= 3) || cur.length >= 6) { chunks.push(cur); cur = []; }
    else if (k.key && ki >= 0 && keyAt(cur.slice(0, -1)) >= 0) { cur.pop(); chunks.push(cur); cur = [k]; } // one key word per phrase
  }
  if (cur.length) chunks.push(cur);
  let ch = chunks[0]!;
  for (const x of chunks) if (x[0]!.start - 0.1 <= t) ch = x;
  const said = ch.filter((k) => t >= k.start - 0.03);
  if (!said.length) return;
  const ki = keyAt(ch);
  const smallFam = captionFamily(100, 700), bigFam = captionFamily(125, 900);
  const clean = (w: string) => w.replace(/^[*"“]+|[*"”]+$/g, '');
  const sSize = 42;
  c.save();
  c.textBaseline = 'alphabetic';
  c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 16; c.shadowOffsetY = 3;
  const smallLine = (ws: Tok[], x: number, yy: number, align: 'left' | 'right' | 'center') => {
    const shown = ws.filter((k) => t >= k.start - 0.03).map((k) => clean(k.w));
    if (!shown.length) return;
    c.font = font(smallFam, sSize); c.textAlign = align; c.fillStyle = HEX.bone;
    c.fillText(shown.join(' '), x, yy);
  };
  if (ki < 0) { // no key word: one small line, centred
    smallLine(ch, W / 2, y + sSize * 0.35, 'center');
    c.restore(); return;
  }
  const key = ch[ki]!;
  const word = clean(key.w).replace(/[.,?!…:]+$/, '').toUpperCase();
  let size = 128;
  c.font = font(bigFam, size);
  let kw = c.measureText(word).width;
  if (kw > W - 110) { size = Math.floor((size * (W - 110)) / kw); c.font = font(bigFam, size); kw = c.measureText(word).width; }
  const left = (W - kw) / 2, right = left + kw;
  const leadW = (() => { c.font = font(smallFam, sSize); return c.measureText(ch.slice(0, ki).map((k) => clean(k.w)).join(' ')).width; })();
  const leadX = Math.max(60, Math.min(left + 6, W - 60 - leadW));
  smallLine(ch.slice(0, ki), leadX, y - size * 0.52, 'left');
  if (t >= key.start - 0.06) {
    const q = prog(t, key.start - 0.06, key.start + 0.22, ease.outCubic);
    c.save();
    c.globalAlpha = clamp(q * 1.4);
    c.filter = q < 1 ? `blur(${((1 - q) * 14).toFixed(1)}px)` : 'none';
    c.translate(W / 2, y); c.scale(1.12 - 0.12 * q, 1.12 - 0.12 * q); c.translate(-W / 2, -y);
    c.font = font(bigFam, size); c.textAlign = 'left';
    const g = c.createLinearGradient(0, y - size * 0.4, 0, y + size * 0.36);
    g.addColorStop(0, HEX.signal); g.addColorStop(1, shade(HEX.signal, 0.3));
    c.fillStyle = g;
    c.fillText(word, left, y + size * 0.36);
    c.restore();
  }
  smallLine(ch.slice(ki + 1), Math.min(right - 4, W - 60), y + size * 0.36 + sSize * 1.15, 'right');
  c.restore();
}

export function wordT(lyrics: Lyrics, q: string, nth = 0): number {
  const ws = lyrics.words.filter((w) => bare(w.w) === q.toLowerCase());
  const w = ws[nth];
  if (!w) throw new Error(`word not found: ${q} #${nth}`);
  return w.start;
}

export function chrome(c: CanvasRenderingContext2D, chapter: string) {
  mono(c, chapter, 60, Z.chrome, 20, rgba('bone', 0.85), 'left', 4);
  mono(c, REEL.brand, W - 60, Z.chrome, 20, rgba('signal', 0.95), 'right', 6);
}

/** Split text into lines that fit maxW with the context's current font. */
export function wrap(c: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (line && c.measureText(t).width > maxW) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

/**
 * Resolve the cue times of a list of items with `at` words, in order, searched from `from` (the scene start).
 * Items never appear before `minT` (a short delay after the cut); items without `at` are spread evenly.
 */
export function itemTimes(lyrics: Lyrics, items: { at?: string }[], from: number, fallbackEnd: number, minT = from): number[] {
  let f = from;
  return items.map((it, i) => {
    if (!it.at) return lerp(Math.max(from + 0.3, minT), fallbackEnd - 0.6, items.length > 1 ? i / (items.length - 1) : 0);
    const t = wordAt(lyrics, it.at, f); f = t + 0.01; return Math.max(t, minT);
  });
}
