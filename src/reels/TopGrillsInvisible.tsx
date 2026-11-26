import React, { useMemo } from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  Sequence,
  interpolate,
  interpolateColors,
  random,
  spring,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { loadFont as loadPoppins } from "@remotion/google-fonts/Poppins";
import { loadFont as loadPlayfair } from "@remotion/google-fonts/PlayfairDisplay";
import alignment from "../../reels/top-grills-invisible/alignment.json";
import envelope from "../../reels/top-grills-invisible/envelope.json";

// Top Grills "Cage or View?" - 9:16, 30 fps.
// Format adapted from a calm motivational-monologue reel: hook card, then a black-and-white city,
// sentence captions, voice waveform bars, sparkles. All art is original SVG, accent = Top Grills gold.

const { fontFamily: POP } = loadPoppins("normal", { weights: ["500", "600", "700", "800"], subsets: ["latin"] });
const { fontFamily: SERIF } = loadPlayfair("italic", { weights: ["700"], subsets: ["latin"] });

const SLUG = "top-grills-invisible";
const FPS = 30;
const INTRO = 2.5; // hook card before the voice starts
const ENV = envelope as number[];

const C = {
  gold: "#D9B26F",
  goldLight: "#F3D79E",
  goldDeep: "#A8823F",
  ink: "#0D0E11",
  white: "#FFFFFF",
  steel: "#C9CED6",
  rust: "#6E4A35",
};

// ---------- helpers ----------
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const easeOut = Easing.bezier(0.22, 1, 0.36, 1);
const ramp = (v: number, a: number, b: number) => interpolate(v, [a, b], [0, 1], { ...clamp, easing: easeOut });
const spr = (v: number, at: number, cfg: { damping?: number; mass?: number; stiffness?: number } = {}) =>
  v < at ? 0 : spring({ frame: (v - at) * FPS, fps: FPS, config: { damping: 12, mass: 0.6, ...cfg } });
const pulse = (v: number, at: number, len = 0.35) => (v < at ? 0 : Math.max(0, 1 - (v - at) / len));

// ---------- words & caption chunks ----------
type W = { text: string; start: number; end: number; key?: boolean };

function buildWords(): W[] {
  const a = alignment as { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] };
  const out: W[] = [];
  let cur = "";
  let s = 0;
  let e = 0;
  let inTag = false;
  a.characters.forEach((ch, i) => {
    if (ch === "[") inTag = true;
    if (inTag) {
      if (ch === "]") inTag = false;
      return;
    }
    if (/\s/.test(ch)) {
      if (cur) out.push({ text: cur, start: s, end: e });
      cur = "";
      return;
    }
    if (!cur) s = a.character_start_times_seconds[i];
    cur += ch;
    e = a.character_end_times_seconds[i];
  });
  if (cur) out.push({ text: cur, start: s, end: e });
  return out;
}

const MERGES: [string[], string][] = [
  [["Two", "point", "five", "millimetre"], "2.5 mm"],
  [["four", "hundred", "thirty", "kilos."], "430+ kilos."],
  [["seven", "year", "warranty."], "7-year warranty."],
  [["topgrills", "dot", "in."], "topgrills.in"],
];
const KEYS = new Set([
  "bars.", "accept", "invisible?", "SS", "316", "430+ kilos.", "horizon", "Cage...", "view?",
  "Top", "Grills.", "7-year warranty.", "topgrills.in",
]);

function mergeWords(ws: W[]): W[] {
  const out: W[] = [];
  for (let i = 0; i < ws.length; i++) {
    const m = MERGES.find(([seq]) => seq.every((s, k) => ws[i + k]?.text === s));
    if (m) {
      const n = m[0].length;
      out.push({ text: m[1], start: ws[i].start, end: ws[i + n - 1].end });
      i += n - 1;
    } else out.push({ ...ws[i] });
  }
  return out.map((w) => ({ ...w, key: KEYS.has(w.text) }));
}

const WORDS = mergeWords(buildWords());
const VO_END = WORDS[WORDS.length - 1].end;
export const TOP_GRILLS_INVISIBLE_FRAMES = Math.round((INTRO + VO_END + 2.6) * FPS);

type Chunk = { words: W[]; start: number; end: number };
const CHUNKS: Chunk[] = (() => {
  // sentences first (break on . ? , ...), then split long ones into balanced halves
  const sentences: W[][] = [];
  let cur: W[] = [];
  WORDS.forEach((w, i) => {
    const prev = cur[cur.length - 1];
    if (prev && w.start - prev.end > 0.75) {
      sentences.push(cur);
      cur = [];
    }
    cur.push(w);
    if (/[.?,]$/.test(w.text) || i === WORDS.length - 1) {
      sentences.push(cur);
      cur = [];
    }
  });
  if (cur.length) sentences.push(cur);
  const parts: W[][] = [];
  sentences.forEach((s) => {
    if (s.length <= 6) parts.push(s);
    else {
      const h = Math.ceil(s.length / 2);
      parts.push(s.slice(0, h), s.slice(h));
    }
  });
  return parts.map((ws, i) => {
    const next = parts[i + 1];
    const last = ws[ws.length - 1];
    const end = next && next[0].start - last.end < 1.2 ? next[0].start : last.end + 0.5;
    return { words: ws, start: ws[0].start - 0.05, end };
  });
})();

// ---------- shared SVG bits ----------
type Bld = { x: number; w: number; h: number; spire: boolean };
function genBuildings(seed: string, width: number, hmin: number, hmax: number, wmin: number, wmax: number): Bld[] {
  const out: Bld[] = [];
  let x = -30;
  let i = 0;
  while (x < width + 30) {
    const w = wmin + random(`${seed}-w${i}`) * (wmax - wmin);
    const h = hmin + random(`${seed}-h${i}`) * (hmax - hmin);
    out.push({ x, w, h, spire: random(`${seed}-s${i}`) > 0.8 });
    x += w + random(`${seed}-g${i}`) * 10;
    i++;
  }
  return out;
}

const Star4: React.FC<{ x: number; y: number; s: number; o: number; fill?: string }> = ({ x, y, s, o, fill = "#fff" }) => (
  <path
    d={`M${x},${y - s} Q${x},${y} ${x + s},${y} Q${x},${y} ${x},${y + s} Q${x},${y} ${x - s},${y} Q${x},${y} ${x},${y - s} Z`}
    fill={fill}
    opacity={o}
  />
);

// small city view used inside the cards (window views, balcony views)
const MiniCity: React.FC<{
  w: number;
  h: number;
  seed: string;
  night?: number;
  warm?: number;
  bright?: number;
  sun?: number; // 0..1 sun rise
  t: number;
}> = ({ w, h, seed, night = 0, warm = 0, bright = 0, sun = 0, t }) => {
  const far = useMemo(() => genBuildings(`${seed}f`, w, h * 0.25, h * 0.5, 40, 90), [seed, w, h]);
  const near = useMemo(() => genBuildings(`${seed}n`, w, h * 0.12, h * 0.36, 60, 130), [seed, w, h]);
  const mix = (day: string, nt: string, wm: string) =>
    interpolateColors(warm, [0, 1], [interpolateColors(night, [0, 1], [day, nt]), wm]);
  const skyTop = mix("#aeb4ba", "#05070b", "#c7a477");
  const skyBot = mix("#eceeee", "#161b24", "#f6dcae");
  const farC = mix("#9aa0a6", "#1b1f27", "#9a8a75");
  const nearC = mix("#5d6268", "#0e1116", "#5e5244");
  const id = `mc-${seed}`;
  const sunY = interpolate(sun, [0, 1], [h * 0.95, h * 0.5]);
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={skyTop} />
          <stop offset="1" stopColor={skyBot} />
        </linearGradient>
        <radialGradient id={`${id}-sun`}>
          <stop offset="0" stopColor="#FFF4D6" />
          <stop offset="0.35" stopColor={C.goldLight} stopOpacity="0.9" />
          <stop offset="1" stopColor={C.gold} stopOpacity="0" />
        </radialGradient>
        <pattern id={`${id}-win`} width="16" height="22" patternUnits="userSpaceOnUse">
          <rect x="4" y="5" width="7" height="10" fill={night > 0.5 ? "#F2C26B" : "#ffffff"} opacity={night > 0.5 ? 0.55 : 0.16} />
        </pattern>
        <filter id={`${id}-blur`}>
          <feGaussianBlur stdDeviation="18" />
        </filter>
      </defs>
      <rect width={w} height={h} fill={`url(#${id}-sky)`} />
      {sun > 0 && <circle cx={w * 0.66} cy={sunY} r={h * 0.42} fill={`url(#${id}-sun)`} opacity={sun} />}
      {[0, 1, 2, 3].map((i) => (
        <ellipse
          key={i}
          cx={((i * 260 + t * 9) % (w + 300)) - 150}
          cy={h * (0.12 + 0.1 * (i % 2))}
          rx={140}
          ry={36}
          fill="#fff"
          opacity={(1 - night) * 0.45}
          filter={`url(#${id}-blur)`}
        />
      ))}
      {far.map((b, i) => (
        <rect key={`f${i}`} x={b.x} y={h - b.h} width={b.w} height={b.h} fill={farC} />
      ))}
      {near.map((b, i) => (
        <g key={`n${i}`}>
          <rect x={b.x} y={h - b.h} width={b.w} height={b.h} fill={nearC} />
          <rect x={b.x} y={h - b.h} width={b.w} height={b.h} fill={`url(#${id}-win)`} />
          {b.spire && <rect x={b.x + b.w / 2 - 2} y={h - b.h - 40} width={4} height={40} fill={nearC} />}
        </g>
      ))}
      {bright > 0 && <rect width={w} height={h} fill="#fff" opacity={bright * 0.25} />}
    </g>
  );
};

const IronDefs: React.FC<{ id: string }> = ({ id }) => (
  <>
    <linearGradient id={`${id}-iron`} x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor="#0b0c0e" />
      <stop offset="0.42" stopColor="#4b4e54" />
      <stop offset="1" stopColor="#121316" />
    </linearGradient>
    <linearGradient id={`${id}-ironV`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#0b0c0e" />
      <stop offset="0.42" stopColor="#4b4e54" />
      <stop offset="1" stopColor="#121316" />
    </linearGradient>
    <filter id={`${id}-glow`} x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="7" result="b" />
      <feMerge>
        <feMergeNode in="b" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
  </>
);

// ---------- scenes (inside the 900x640 card) ----------
type SceneProps = { v: number; t: number };

const OPEN = { x: 140, y: 70, w: 620, h: 500 };
const VX = Array.from({ length: 9 }, (_, i) => OPEN.x + ((i + 1) * OPEN.w) / 10);
const HY = [1, 2, 3].map((k) => OPEN.y + (k * OPEN.h) / 4);
const HY2 = [1, 3, 5, 7].map((k) => OPEN.y + (k * OPEN.h) / 8);
const RUST = Array.from({ length: 26 }, (_, i) => ({
  x: VX[Math.floor(random(`rx${i}`) * 9)] + (random(`rdx${i}`) - 0.5) * 14,
  y: OPEN.y + random(`ry${i}`) * OPEN.h,
  r: 5 + random(`rr${i}`) * 11,
}));

const shake = (v: number, at: number, amp: number) =>
  v < at || v > at + 0.5 ? 0 : amp * Math.exp(-(v - at) * 9) * Math.sin((v - at) * 80);

// S1-S3 and S6: a window behind heavy iron bars; in "dissolve" the bars become invisible cables
const CageWindow: React.FC<SceneProps & { dissolve?: boolean }> = ({ v, t, dissolve }) => {
  const id = dissolve ? "cw2" : "cw";
  const d = dissolve ? ramp(v, 19.7, 21.2) : 0;
  const thick = interpolate(ramp(v, 3.8, 4.3), [0, 1], [20, 30]);
  const bw = interpolate(d, [0, 1], [thick, 3]);
  const sx = dissolve ? 0 : shake(v, 1.87, 12) + shake(v, 3.95, 16);
  const zoom = dissolve ? 1 + 0.05 * ramp(v, 19.5, 22.1) : 1 + 0.3 * ramp(v, 6.1, 8.8);
  const extra = dissolve ? 1 : ramp(v, 7.2, 7.7);
  return (
    <svg viewBox="0 0 900 640" width="100%" height="100%">
      <defs>
        <IronDefs id={id} />
        <clipPath id={`${id}-open`}>
          <rect x={OPEN.x} y={OPEN.y} width={OPEN.w} height={OPEN.h} />
        </clipPath>
        <linearGradient id={`${id}-glint`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g transform={`translate(${sx},0) translate(450,320) scale(${zoom}) translate(-450,-320)`}>
        <rect width="900" height="640" fill="#24262a" />
        {Array.from({ length: 16 }, (_, i) => (
          <rect key={i} x="0" y={i * 40} width="900" height="1.5" fill="#000" opacity="0.25" />
        ))}
        <g clipPath={`url(#${id}-open)`}>
          <g transform={`translate(${OPEN.x},${OPEN.y})`}>
            <MiniCity w={OPEN.w} h={OPEN.h} seed="win" t={t} bright={d} />
          </g>
        </g>
        <rect x={OPEN.x - 8} y={OPEN.y - 8} width={OPEN.w + 16} height={OPEN.h + 16} fill="none" stroke="#3b3e44" strokeWidth="16" />
        <rect x={OPEN.x - 30} y={OPEN.y + OPEN.h + 8} width={OPEN.w + 60} height="26" fill="#8d9298" />
        {/* horizontal bars */}
        {HY.map((y, k) => {
          const s = spr(v, 3.9 + k * 0.12, { damping: 10 });
          return (
            <rect key={`h${k}`} x={OPEN.x + (1 - s) * -800} y={y - bw / 2} width={OPEN.w} height={bw} fill={`url(#${id}-ironV)`} opacity={1 - d} />
          );
        })}
        {HY2.map((y, k) => (
          <rect key={`h2${k}`} x={OPEN.x + OPEN.w * (1 - extra) * 0.5} y={y - bw / 2.4} width={OPEN.w * extra} height={bw / 1.2} fill={`url(#${id}-ironV)`} opacity={extra * (1 - d)} />
        ))}
        {/* vertical bars */}
        {VX.map((x, i) => {
          const s = dissolve ? 1 : spr(v, 0.85 + i * 0.11, { damping: 9 });
          const dy = (1 - s) * -620;
          return (
            <g key={`v${i}`}>
              <rect x={x - bw / 2} y={OPEN.y + dy} width={bw} height={OPEN.h} fill={`url(#${id}-iron)`} opacity={1 - d * 0.9} />
              {d > 0 && <rect x={x - 1.5} y={OPEN.y} width={3} height={OPEN.h} fill={C.steel} opacity={d * 0.6} />}
              {d > 0.6 && (
                <rect x={x - 3} y={OPEN.y + (((v - 20.8 - i * 0.05) * 520) % 700) - 80} width={6} height={90} fill={`url(#${id}-glint)`} opacity={0.9} />
              )}
            </g>
          );
        })}
        {/* rust */}
        {RUST.map((r, i) => {
          const g = ramp(v, 4.6 + i * 0.03, 5.5 + i * 0.03);
          return (
            <g key={`r${i}`} opacity={(1 - d) * 0.9}>
              <circle cx={r.x} cy={r.y} r={r.r * g} fill={C.rust} />
              <circle cx={r.x + 2} cy={r.y + 1} r={r.r * g * 0.45} fill="#3c281c" />
            </g>
          );
        })}
        {/* "cut into squares": every cell flashes once */}
        {!dissolve &&
          v > 7.6 &&
          v < 9.2 &&
          Array.from({ length: 80 }, (_, k) => {
            const col = k % 10;
            const row = Math.floor(k / 10);
            const o = pulse(v, 7.6 + (col + row) * 0.045, 0.5);
            return (
              <rect key={`c${k}`} x={OPEN.x + col * 62 + 4} y={OPEN.y + row * 62.5 + 4} width={54} height={54} fill="none" stroke={C.gold} strokeWidth="3" opacity={o * 0.8} />
            );
          })}
        {dissolve &&
          v > 21.2 &&
          Array.from({ length: 14 }, (_, i) => (
            <Star4
              key={`s${i}`}
              x={VX[i % 9]}
              y={OPEN.y + 40 + random(`isy${i}`) * 420}
              s={18 * pulse(v, 21.25 + i * 0.04, 0.8)}
              o={1}
            />
          ))}
      </g>
    </svg>
  );
};

// S4: the family behind a caged balcony, and the sky locked out
const FamilyCage: React.FC<SceneProps> = ({ v, t }) => {
  const id = "fam";
  const cageIn = spr(v, 9.1, { damping: 11 });
  const ppl = spr(v, 10.2);
  const lock = spr(v, 13.35, { damping: 9 });
  const shackle = ramp(v, 13.5, 13.65);
  const skyOut = ramp(v, 13.9, 15.0);
  const sx = shake(v, 13.55, 8);
  return (
    <svg viewBox="0 0 900 640" width="100%" height="100%">
      <defs>
        <IronDefs id={id} />
        <linearGradient id={`${id}-shut`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#08090b" />
          <stop offset="0.85" stopColor="#1a1c20" />
          <stop offset="1" stopColor="#1a1c20" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g transform={`translate(${sx},0)`}>
        <MiniCity w={900} h={640} seed="fam" t={t} />
        <rect x="0" y="0" width="900" height={700 * skyOut} fill={`url(#${id}-shut)`} opacity={0.92} />
        <rect x="230" y="150" width="440" height="390" fill="#4b4f56" />
        <rect x="330" y="210" width="240" height="330" fill="#9aa0a7" />
        <g transform={`translate(0,${(1 - ppl) * 260})`} fill="#18191c">
          <circle cx="410" cy="300" r="30" />
          <rect x="374" y="336" width="72" height="210" rx="30" />
          <circle cx="500" cy="384" r="22" />
          <rect x="474" y="410" width="52" height="136" rx="22" />
        </g>
        <rect x="40" y="540" width="820" height="36" fill="#6d7278" />
        <rect x="40" y="576" width="820" height="10" fill="#3b3e43" />
        <g transform={`translate(0,${(1 - cageIn) * -560})`}>
          <rect x="40" y="108" width="820" height="16" fill={`url(#${id}-ironV)`} />
          {Array.from({ length: 20 }, (_, i) => (
            <rect key={i} x={58 + i * 41} y="124" width="11" height="416" fill={`url(#${id}-iron)`} />
          ))}
          {[230, 330, 430].map((y) => (
            <rect key={y} x="40" y={y} width="820" height="9" fill={`url(#${id}-ironV)`} />
          ))}
        </g>
        {/* padlock */}
        <g transform={`translate(700,${interpolate(lock, [0, 1], [-200, 360])})`}>
          <path d={`M-22,${-2 - (1 - shackle) * 16} v-26 a22,22 0 0 1 44,0 v${26 + (1 - shackle) * 16}`} fill="none" stroke="#c4c9cf" strokeWidth="10" />
          <rect x="-38" y="-6" width="76" height="62" rx="10" fill="#b9bec5" stroke="#5d6268" strokeWidth="3" />
          <circle cx="0" cy="20" r="8" fill="#2a2c30" />
          <rect x="-3" y="22" width="6" height="16" fill="#2a2c30" />
        </g>
      </g>
    </svg>
  );
};

// S5: the smart ones asked a different question
const SmartQuestion: React.FC<SceneProps> = ({ v }) => {
  const id = "sq";
  const rim = ramp(v, 16.1, 16.8);
  const q = ramp(v, 17.6, 18.7);
  const dot = spr(v, 18.6);
  return (
    <svg viewBox="0 0 900 640" width="100%" height="100%">
      <defs>
        <IronDefs id={id} />
        <radialGradient id={`${id}-bg`} cx="0.5" cy="0.45" r="0.8">
          <stop offset="0" stopColor="#2b2d32" />
          <stop offset="1" stopColor="#0b0c0e" />
        </radialGradient>
      </defs>
      <rect width="900" height="640" fill={`url(#${id}-bg)`} />
      {Array.from({ length: 20 }, (_, i) => (
        <rect key={i} x={20 + i * 45} y="0" width="10" height="640" fill={`url(#${id}-iron)`} opacity={0.35 * (1 - q * 0.6)} />
      ))}
      {/* person, head + shoulders */}
      <g transform="translate(290,0)">
        <circle cx="0" cy="300" r={86 + rim * 6} fill="none" stroke={C.gold} strokeWidth="5" opacity={rim} filter={`url(#${id}-glow)`} />
        <circle cx="0" cy="300" r="76" fill="#15161a" />
        <path d="M-170,640 C-170,470 -110,410 0,410 C110,410 170,470 170,640 Z" fill="#15161a" />
      </g>
      <g transform="translate(640,300)" filter={`url(#${id}-glow)`}>
        <path
          d="M-62,-70 C-62,-150 62,-150 62,-70 C62,-20 0,-15 0,40 L0,62"
          fill="none"
          stroke={C.gold}
          strokeWidth="26"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray="1"
          strokeDashoffset={1 - q}
        />
        <circle cx="0" cy="118" r={17 * dot} fill={C.gold} />
      </g>
    </svg>
  );
};

// S7: 2.5 mm SS 316 7x7 cable cross-section
const CableSection: React.FC<SceneProps> = ({ v }) => {
  const id = "cs";
  const inS = spr(v, 22.15, { damping: 14 });
  const rot = (v - 22) * 7;
  const dim = ramp(v, 23.2, 23.8);
  const ss = spr(v, 24.75);
  const marine = spr(v, 26.8);
  const rust = spr(v, 28.85);
  const strandR = 74;
  const wireR = strandR / 3;
  const strands = [[0, 0], ...Array.from({ length: 6 }, (_, k) => [Math.cos((k * Math.PI) / 3) * strandR * 2, Math.sin((k * Math.PI) / 3) * strandR * 2])];
  const wires = [[0, 0], ...Array.from({ length: 6 }, (_, k) => [Math.cos((k * Math.PI) / 3 + 0.3) * wireR * 2, Math.sin((k * Math.PI) / 3 + 0.3) * wireR * 2])];
  return (
    <svg viewBox="0 0 900 640" width="100%" height="100%">
      <defs>
        <radialGradient id={`${id}-bg`} cx="0.35" cy="0.55" r="0.9">
          <stop offset="0" stopColor="#3a3d42" />
          <stop offset="1" stopColor="#0c0d0f" />
        </radialGradient>
        <radialGradient id={`${id}-wire`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.45" stopColor="#c9ced6" />
          <stop offset="1" stopColor="#6f757d" />
        </radialGradient>
        <filter id={`${id}-glow`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <rect width="900" height="640" fill={`url(#${id}-bg)`} />
      <g transform={`translate(270,370) scale(${inS})`}>
        <circle r="236" fill="#1c1e22" opacity="0.6" />
        <g transform={`rotate(${rot})`}>
          {strands.map(([sx, sy], i) => (
            <g key={i} transform={`translate(${sx},${sy})`}>
              <circle r={strandR} fill="#555b63" stroke="#8d939b" strokeWidth="2" />
              {wires.map(([wx, wy], j) => (
                <circle key={j} cx={wx} cy={wy} r={wireR - 1.5} fill={`url(#${id}-wire)`} stroke="#4d535b" strokeWidth="1.5" />
              ))}
            </g>
          ))}
        </g>
      </g>
      {/* dimension line */}
      <g opacity={dim}>
        <line x1={270 - 222 * dim} y1="112" x2={270 + 222 * dim} y2="112" stroke={C.gold} strokeWidth="4" />
        <line x1="48" y1="96" x2="48" y2="128" stroke={C.gold} strokeWidth="4" />
        <line x1="492" y1="96" x2="492" y2="128" stroke={C.gold} strokeWidth="4" />
        <text x="270" y="82" textAnchor="middle" fill={C.gold} fontFamily={POP} fontWeight={800} fontSize="50">
          2.5 mm
        </text>
      </g>
      {/* water drops bounce off */}
      {v > 27.7 &&
        Array.from({ length: 7 }, (_, i) => {
          const lt = v - 27.75 - i * 0.22;
          if (lt < 0 || lt > 0.9) return null;
          const x0 = 130 + i * 45;
          const fall = Math.min(lt / 0.35, 1);
          const y = fall < 1 ? -20 + fall * 175 : 155 - Math.sin(((lt - 0.35) / 0.55) * Math.PI) * 60;
          const x = fall < 1 ? x0 : x0 + (lt - 0.35) * (x0 < 270 ? -260 : 260);
          return <path key={i} d={`M${x},${y - 18} C${x + 10},${y - 2} ${x + 9},${y + 8} ${x},${y + 8} C${x - 9},${y + 8} ${x - 10},${y - 2} ${x},${y - 18} Z`} fill="#bfe3ff" opacity={1 - Math.max(0, lt - 0.6) / 0.3} />;
        })}
      {/* callouts */}
      <g transform={`translate(560,230) scale(${ss})`}>
        <rect x="0" y="-62" width="290" height="96" rx="22" fill={C.gold} />
        <text x="145" y="8" textAnchor="middle" fontFamily={POP} fontWeight={800} fontSize="58" fill={C.ink}>
          SS 316
        </text>
      </g>
      <g transform={`translate(${560 + (1 - marine) * 60},340)`} opacity={marine}>
        <path d="M0,0 q18,-16 36,0 t36,0" fill="none" stroke={C.steel} strokeWidth="5" />
        <text x="0" y="52" fontFamily={POP} fontWeight={700} fontSize="36" fill="#fff">
          MARINE-GRADE
        </text>
      </g>
      <g transform={`translate(${560 + (1 - rust) * 60},450)`} opacity={rust}>
        <circle cx="22" cy="22" r="22" fill={C.gold} />
        <path d="M11,22 l8,8 l15,-17" fill="none" stroke={C.ink} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <text x="58" y="36" fontFamily={POP} fontWeight={700} fontSize="36" fill="#fff">
          NO RUST
        </text>
      </g>
    </svg>
  );
};

// S8: one line, 430+ kgf
const LoadTest: React.FC<SceneProps> = ({ v }) => {
  const id = "lt";
  const n = Math.round(interpolate(v, [31.4, 32.85], [0, 430], { ...clamp, easing: Easing.out(Easing.cubic) }));
  const done = v >= 32.85;
  const drop = spr(v, 29.85, { damping: 10 });
  const sag = (n / 430) * 8;
  const flash = pulse(v, 32.85, 0.6);
  const by = 250 + sag + (1 - drop) * -500;
  return (
    <svg viewBox="0 0 900 640" width="100%" height="100%">
      <defs>
        <radialGradient id={`${id}-bg`} cx="0.5" cy="0.5" r="0.8">
          <stop offset="0" stopColor="#33363b" />
          <stop offset="1" stopColor="#0b0c0e" />
        </radialGradient>
        <linearGradient id={`${id}-alu`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9ecef" />
          <stop offset="0.5" stopColor="#9aa1a9" />
          <stop offset="1" stopColor="#5e646b" />
        </linearGradient>
        <linearGradient id={`${id}-blk`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b3e44" />
          <stop offset="1" stopColor="#17181b" />
        </linearGradient>
      </defs>
      <rect width="900" height="640" fill={`url(#${id}-bg)`} />
      <rect x="120" y="36" width="660" height="40" rx="6" fill={`url(#${id}-alu)`} />
      <line x1="450" y1="76" x2="450" y2={by} stroke={C.steel} strokeWidth="4" />
      <rect x="447" y={76 + ((v * 260) % 200)} width="6" height="40" fill="#fff" opacity="0.8" />
      <g transform={`translate(450,${by})`}>
        <path d="M-14,0 a14,14 0 1 0 28,0" fill="none" stroke={C.steel} strokeWidth="6" />
        <path d="M-170,30 L170,30 L200,300 L-200,300 Z" fill={`url(#${id}-blk)`} stroke={done ? C.gold : "#5d6268"} strokeWidth="5" />
        <text x="0" y="190" textAnchor="middle" fontFamily={POP} fontWeight={800} fontSize="120" fill={done ? C.gold : "#fff"}>
          {n}
          {done ? "+" : ""}
        </text>
        <text x="0" y="250" textAnchor="middle" fontFamily={POP} fontWeight={700} fontSize="32" fill="#c9ced6" letterSpacing="6">
          KGF PER LINE
        </text>
      </g>
      <rect width="900" height="640" fill={C.gold} opacity={flash * 0.25} />
    </svg>
  );
};

// S9-S10: the open balcony view, family, breeze and horizon
const OpenView: React.FC<SceneProps> = ({ v, t }) => {
  const id = "ov";
  const warm = ramp(v, 39.8, 42.0);
  const sun = ramp(v, 38.0, 42.5);
  const fam = spr(v, 36.9, { damping: 14 });
  const push = 1 + 0.08 * ramp(v, 34.4, 43.8);
  const chips: { at: number; label: string; icon: "shield" | "wind" | "sun"; x: number }[] = [
    { at: 37.4, label: "SAFE", icon: "shield", x: 40 },
    { at: 38.8, label: "BREEZE", icon: "wind", x: 300 },
    { at: 40.7, label: "HORIZON", icon: "sun", x: 600 },
  ];
  return (
    <svg viewBox="0 0 900 640" width="100%" height="100%">
      <defs>
        <linearGradient id={`${id}-glint`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g transform={`translate(450,320) scale(${push}) translate(-450,-320)`}>
        <MiniCity w={900} h={560} seed="open" t={t} warm={warm} sun={sun} />
        <rect x="0" y="540" width="900" height="100" fill={interpolateColors(warm, [0, 1], ["#55595f", "#5a4d3e"])} />
        <rect x="0" y="530" width="900" height="16" fill={interpolateColors(warm, [0, 1], ["#8d9298", "#9d8c74"])} />
        {/* invisible grill cables */}
        {Array.from({ length: 13 }, (_, i) => {
          const x = 30 + i * 70;
          return (
            <g key={i}>
              <rect x={x - 1} y="0" width="2" height="530" fill="#fff" opacity="0.38" />
              <rect x={x - 2.5} y={((v * 300 + i * 90) % 760) - 120} width="5" height="80" fill={`url(#${id}-glint)`} opacity="0.85" />
            </g>
          );
        })}
        {/* breeze */}
        {v > 38.7 &&
          [0, 1, 2].map((k) => {
            const p = ((v - 38.7) * 0.6 + k * 0.33) % 1;
            return (
              <path
                key={k}
                d={`M${-200 + p * 1300},${220 + k * 70} q60,-30 120,0 t120,0`}
                fill="none"
                stroke="#fff"
                strokeWidth="5"
                strokeLinecap="round"
                opacity={Math.sin(p * Math.PI) * 0.8}
              />
            );
          })}
        {/* family from behind */}
        <g transform={`translate(0,${(1 - fam) * 300})`} fill="#141518">
          <circle cx="170" cy="440" r="30" />
          <path d="M120,640 C120,520 140,476 170,476 C200,476 220,520 220,640 Z" />
          <circle cx="250" cy="482" r="22" />
          <path d="M215,640 C215,550 230,508 250,508 C270,508 285,550 285,640 Z" />
        </g>
      </g>
      {chips.map((c) => {
        const s = spr(v, c.at);
        if (s <= 0) return null;
        return (
          <g key={c.label} transform={`translate(${c.x},${36 + (1 - s) * 30})`} opacity={s}>
            <rect width={c.label.length * 21 + 92} height="64" rx="32" fill="#0d0e11" opacity="0.62" />
            <g transform="translate(36,32)" fill="none" stroke={C.gold} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
              {c.icon === "shield" && <path d="M0,-18 L15,-11 L15,2 C15,11 8,16 0,19 C-8,16 -15,11 -15,2 L-15,-11 Z" />}
              {c.icon === "wind" && <path d="M-16,-7 h20 a6,6 0 1 0 -6,-6 M-16,3 h26 a7,7 0 1 1 -7,7 M-16,-2 h12" />}
              {c.icon === "sun" && (
                <>
                  <circle r="8" fill={C.gold} />
                  {Array.from({ length: 8 }, (_, k) => (
                    <line key={k} x1={Math.cos((k * Math.PI) / 4) * 13} y1={Math.sin((k * Math.PI) / 4) * 13} x2={Math.cos((k * Math.PI) / 4) * 18} y2={Math.sin((k * Math.PI) / 4) * 18} />
                  ))}
                </>
              )}
            </g>
            <text x="66" y="43" fontFamily={POP} fontWeight={700} fontSize="30" fill="#fff" letterSpacing="2">
              {c.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

// S11: tonight, look at your balcony
const NightFacade: React.FC<SceneProps> = ({ v }) => {
  const id = "nf";
  const zoom = 1 + 0.75 * ramp(v, 45.0, 47.6);
  const flick = v > 47.2 ? 0.75 + 0.25 * Math.sin((v - 47.2) * 30) * Math.exp(-(v - 47.2) * 3) : 1;
  const target = { c: 1, r: 2 };
  const bx = (c: number) => 180 + c * 200;
  const by = (r: number) => 110 + r * 135;
  const tx = bx(target.c) + 70;
  const ty = by(target.r) + 45;
  return (
    <svg viewBox="0 0 900 640" width="100%" height="100%">
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#030407" />
          <stop offset="1" stopColor="#151a24" />
        </linearGradient>
        <radialGradient id={`${id}-moon`}>
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.3" stopColor="#e9edf3" stopOpacity="0.9" />
          <stop offset="1" stopColor="#e9edf3" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-warm`}>
          <stop offset="0" stopColor={C.goldLight} stopOpacity="0.9" />
          <stop offset="1" stopColor={C.gold} stopOpacity="0" />
        </radialGradient>
      </defs>
      <g transform={`translate(${tx},${ty}) scale(${zoom}) translate(${-tx},${-ty})`}>
        <rect width="900" height="640" fill={`url(#${id}-sky)`} />
        {Array.from({ length: 40 }, (_, i) => (
          <circle key={i} cx={random(`nx${i}`) * 900} cy={random(`ny${i}`) * 200} r={1 + random(`nr${i}`) * 1.6} fill="#fff" opacity={0.3 + 0.5 * Math.abs(Math.sin(v * 2 + i))} />
        ))}
        <circle cx="790" cy="70" r="90" fill={`url(#${id}-moon)`} />
        <circle cx="790" cy="70" r="26" fill="#f4f6f9" />
        <rect x="140" y="80" width="620" height="600" fill="#1b1e24" />
        {Array.from({ length: 3 }, (_, c) =>
          Array.from({ length: 4 }, (_, r) => {
            const isT = c === target.c && r === target.r;
            return (
              <g key={`${c}-${r}`}>
                <rect x={bx(c)} y={by(r)} width="140" height="90" fill={isT ? "#f0cf8c" : "#2c3038"} opacity={isT ? flick : 1} />
                {!isT &&
                  Array.from({ length: 8 }, (_, k) => <rect key={k} x={bx(c) + 6 + k * 17} y={by(r)} width="5" height="90" fill="#0b0c0f" />)}
                {!isT && [30, 60].map((y) => <rect key={y} x={bx(c)} y={by(r) + y} width="140" height="4" fill="#0b0c0f" />)}
                {isT && Array.from({ length: 6 }, (_, k) => <rect key={k} x={bx(c) + 12 + k * 23} y={by(r)} width="1" height="90" fill="#fff" opacity="0.5" />)}
                <rect x={bx(c) - 10} y={by(r) + 90} width="160" height="10" fill="#3a3e46" />
              </g>
            );
          })
        )}
        <circle cx={tx} cy={ty} r={120} fill={`url(#${id}-warm)`} opacity={0.6 * flick} />
      </g>
    </svg>
  );
};

// S12: cage or view?
const CageOrView: React.FC<SceneProps> = ({ v, t }) => {
  const id = "cv";
  const l = spr(v, 48.15);
  const r = spr(v, 50.05);
  const dim = ramp(v, 50.05, 50.5);
  return (
    <svg viewBox="0 0 900 640" width="100%" height="100%">
      <defs>
        <IronDefs id={id} />
        <clipPath id={`${id}-l`}>
          <rect width="450" height="640" />
        </clipPath>
        <clipPath id={`${id}-r`}>
          <rect x="450" width="450" height="640" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-l)`}>
        <MiniCity w={900} h={640} seed="cvl" t={t} />
        {Array.from({ length: 12 }, (_, i) => (
          <rect key={i} x={14 + i * 38} y="0" width="13" height="640" fill={`url(#${id}-iron)`} />
        ))}
        {[150, 300, 450].map((y) => (
          <rect key={y} x="0" y={y} width="450" height="12" fill={`url(#${id}-ironV)`} />
        ))}
        <rect width="450" height="640" fill="#000" opacity={dim * 0.55} />
      </g>
      <g clipPath={`url(#${id}-r)`}>
        <MiniCity w={900} h={640} seed="cvr" t={t} warm={0.4 + 0.6 * r} sun={0.4 + 0.6 * r} />
        {Array.from({ length: 7 }, (_, i) => (
          <rect key={i} x={480 + i * 62} y="0" width="2" height="640" fill="#fff" opacity="0.4" />
        ))}
        {r > 0 &&
          Array.from({ length: 8 }, (_, i) => (
            <Star4 key={i} x={480 + random(`cvs${i}`) * 400} y={140 + random(`cvy${i}`) * 400} s={16 * Math.abs(Math.sin(v * 3 + i))} o={r} />
          ))}
      </g>
      <rect x="447" y="0" width="6" height="640" fill="#fff" />
      <g transform={`translate(225,120) scale(${0.6 + 0.4 * l})`} opacity={l}>
        <text textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontWeight={700} fontSize="96" fill="#fff" stroke="#000" strokeWidth="10" paintOrder="stroke" strokeLinejoin="round">
          Cage
        </text>
        <rect x="-120" y="-34" width={240 * dim} height="8" fill="#fff" />
      </g>
      <g transform={`translate(675,120) scale(${0.6 + 0.4 * r})`} opacity={r}>
        <text textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontWeight={700} fontSize="96" fill={C.gold} stroke="#2a1d0b" strokeWidth="10" paintOrder="stroke" strokeLinejoin="round">
          View
        </text>
      </g>
    </svg>
  );
};

// S13: brand + warranty
const Brand: React.FC<SceneProps> = ({ v }) => {
  const logo = spr(v, 51.0, { damping: 11 });
  const name = spr(v, 51.9);
  const sub = ramp(v, 52.6, 53.2);
  const seal = spr(v, 54.35, { damping: 10 });
  return (
    <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 40%, #2c2d31 0%, #0b0c0e 75%)" }}>
      <svg viewBox="0 0 900 640" width="900" height="640" style={{ position: "absolute", inset: 0 }}>
        <g transform={`translate(450,230) rotate(${(v - 51) * 10})`} opacity={0.35 * logo}>
          {Array.from({ length: 16 }, (_, k) => (
            <path key={k} d="M0,0 L-24,-420 L24,-420 Z" fill={C.gold} opacity="0.35" transform={`rotate(${k * 22.5})`} />
          ))}
        </g>
      </svg>
      <Img
        src={staticFile("brand/logo.png")}
        style={{
          position: "absolute",
          left: 450 - 135,
          top: 40,
          width: 270,
          height: 297,
          transform: `scale(${0.3 + 0.7 * logo})`,
          opacity: Math.min(1, logo * 1.5),
          filter: "drop-shadow(0 0 30px rgba(217,178,111,0.55))",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 360,
          width: "100%",
          textAlign: "center",
          fontFamily: POP,
          fontWeight: 800,
          fontSize: 78,
          letterSpacing: 12,
          color: C.gold,
          opacity: name,
          transform: `translateY(${(1 - name) * 30}px)`,
        }}
      >
        TOP GRILLS
      </div>
      <div
        style={{
          position: "absolute",
          top: 470,
          width: "100%",
          textAlign: "center",
          fontFamily: SERIF,
          fontStyle: "italic",
          fontWeight: 700,
          fontSize: 46,
          color: "#fff",
          opacity: sub,
        }}
      >
        Invisible Grills, SS 316
      </div>
      <div
        style={{
          position: "absolute",
          right: 46,
          top: 50,
          width: 170,
          height: 170,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${C.goldLight}, ${C.gold} 60%, ${C.goldDeep})`,
          border: "5px dashed #3a2a12",
          boxShadow: "0 10px 30px rgba(0,0,0,0.5)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: POP,
          color: C.ink,
          transform: `scale(${seal}) rotate(${(1 - seal) * -120 + 10}deg)`,
        }}
      >
        <div style={{ fontWeight: 800, fontSize: 70, lineHeight: 1 }}>7</div>
        <div style={{ fontWeight: 800, fontSize: 19, letterSpacing: 2 }}>YEAR</div>
        <div style={{ fontWeight: 700, fontSize: 17, letterSpacing: 1 }}>WARRANTY</div>
      </div>
    </AbsoluteFill>
  );
};

// S14: call to action
const Cta: React.FC<SceneProps> = ({ v }) => {
  const head = spr(v, 55.85);
  const chip = spr(v, 56.6);
  const url = spr(v, 58.1, { damping: 10 });
  const under = ramp(v, 58.5, 59.2);
  const phone = spr(v, 59.2);
  return (
    <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 45%, #2a2b2f 0%, #0b0c0e 80%)", fontFamily: POP }}>
      <div style={{ position: "absolute", left: 40, top: 34, display: "flex", alignItems: "center", gap: 16, opacity: head }}>
        <Img src={staticFile("brand/logo.png")} style={{ width: 84, height: 92 }} />
        <div style={{ color: C.gold, fontWeight: 800, fontSize: 34, letterSpacing: 6 }}>TOP GRILLS</div>
      </div>
      <div
        style={{
          position: "absolute",
          top: 170,
          left: "50%",
          transform: `translateX(-50%) scale(${chip})`,
          background: C.gold,
          color: C.ink,
          fontWeight: 800,
          fontSize: 40,
          letterSpacing: 3,
          padding: "12px 34px",
          borderRadius: 40,
          whiteSpace: "nowrap",
        }}
      >
        FREE SITE VISIT
      </div>
      <div style={{ position: "absolute", top: 270, width: "100%", textAlign: "center", transform: `scale(${url})`, opacity: Math.min(1, url * 1.5) }}>
        <span style={{ color: "#fff", fontWeight: 800, fontSize: 112, letterSpacing: -2 }}>
          topgrills<span style={{ color: C.gold }}>.in</span>
        </span>
        <div style={{ margin: "4px auto 0", height: 8, width: 600 * under, background: C.gold, borderRadius: 4 }} />
      </div>
      <div
        style={{
          position: "absolute",
          top: 470,
          width: "100%",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: 18,
          opacity: phone,
          transform: `translateY(${(1 - phone) * 30}px)`,
        }}
      >
        <svg width="46" height="46" viewBox="0 0 24 24">
          <path
            d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"
            fill={C.gold}
          />
        </svg>
        <span style={{ color: "#fff", fontWeight: 700, fontSize: 48 }}>+91 74879 70605</span>
      </div>
      <div style={{ position: "absolute", top: 548, width: "100%", textAlign: "center", color: "#aeb3ba", fontWeight: 600, fontSize: 26, letterSpacing: 4, opacity: phone }}>
        CALL / WHATSAPP
      </div>
    </AbsoluteFill>
  );
};

const SCENES: { start: number; end: number; C: React.FC<SceneProps> }[] = [
  { start: 0, end: 9.1, C: CageWindow },
  { start: 9.1, end: 15.2, C: FamilyCage },
  { start: 15.2, end: 19.5, C: SmartQuestion },
  { start: 19.5, end: 22.1, C: (p) => <CageWindow {...p} dissolve /> },
  { start: 22.1, end: 29.8, C: CableSection },
  { start: 29.8, end: 34.4, C: LoadTest },
  { start: 34.4, end: 43.8, C: OpenView },
  { start: 43.8, end: 48.0, C: NightFacade },
  { start: 48.0, end: 51.0, C: CageOrView },
  { start: 51.0, end: 55.8, C: Brand },
  { start: 55.8, end: 999, C: Cta },
];

// ---------- full-frame layers ----------
const CARD = { x: 90, y: 1060, w: 900, h: 640 };

const BigCity: React.FC<{ t: number; v: number }> = ({ t, v }) => {
  const night = ramp(v, 43.4, 44.4) * (1 - ramp(v, 47.9, 48.6));
  const warm = Math.max(ramp(v, 39.8, 42.0) * (1 - ramp(v, 43.4, 44.4)) * 0.7, ramp(v, 50.0, 51.5) * 0.55);
  const layers = useMemo(
    () => [
      { b: genBuildings("bc0", 1080, 820, 1300, 70, 150), day: "#a9aeb3", nt: "#1c2028", wm: "#a8957c", par: 0.3 },
      { b: genBuildings("bc1", 1080, 640, 1060, 110, 200), day: "#7c8187", nt: "#13161c", wm: "#7d6d58", par: 0.6 },
      { b: genBuildings("bc2", 1080, 420, 860, 150, 260), day: "#4a4e54", nt: "#0b0d11", wm: "#4d4236", par: 1 },
    ],
    []
  );
  const mix = (d: string, n: string, w: string) => interpolateColors(warm, [0, 1], [interpolateColors(night, [0, 1], [d, n]), w]);
  const z = 1.06 + t * 0.0016;
  return (
    <AbsoluteFill>
      <svg viewBox="0 0 1080 1920" width="1080" height="1920">
        <defs>
          <linearGradient id="bc-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={mix("#9fa5ab", "#020306", "#b8946a")} />
            <stop offset="0.55" stopColor={mix("#e3e5e6", "#0f141d", "#f1d3a1")} />
            <stop offset="1" stopColor={mix("#f2f2f0", "#1a202b", "#f8e2bb")} />
          </linearGradient>
          <filter id="bc-blur">
            <feGaussianBlur stdDeviation="40" />
          </filter>
          {layers.map((l, k) => (
            <pattern key={k} id={`bc-win${k}`} width="22" height="30" patternUnits="userSpaceOnUse">
              <rect x="6" y="7" width="10" height="15" fill={night > 0.5 ? "#F2C26B" : "#ffffff"} opacity={night > 0.5 ? 0.5 : 0.13} />
            </pattern>
          ))}
        </defs>
        <g transform={`translate(540,960) scale(${z}) translate(-540,-960)`}>
          <rect width="1080" height="1920" fill="url(#bc-sky)" />
          {Array.from({ length: 6 }, (_, i) => (
            <ellipse
              key={i}
              cx={((i * 330 + t * 14) % 1500) - 200}
              cy={300 + (i % 3) * 140}
              rx={260}
              ry={70}
              fill="#fff"
              opacity={(1 - night) * 0.55}
              filter="url(#bc-blur)"
            />
          ))}
          {night > 0 && <circle cx="860" cy="420" r="38" fill="#f4f6f9" opacity={night} />}
          {layers.map((l, k) => (
            <g key={k} transform={`translate(${-t * 1.2 * l.par},0)`}>
              {l.b.map((b, i) => (
                <g key={i}>
                  <rect x={b.x} y={1920 - b.h} width={b.w} height={b.h} fill={mix(l.day, l.nt, l.wm)} />
                  {k > 0 && <rect x={b.x} y={1920 - b.h} width={b.w} height={b.h} fill={`url(#bc-win${k})`} />}
                  {b.spire && <rect x={b.x + b.w / 2 - 3} y={1920 - b.h - 70} width={6} height={70} fill={mix(l.day, l.nt, l.wm)} />}
                </g>
              ))}
            </g>
          ))}
        </g>
      </svg>
      {/* monochrome look: desaturate except warm/gold moments */}
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.18), rgba(0,0,0,0) 30%, rgba(0,0,0,0.25))" }} />
    </AbsoluteFill>
  );
};

const Sparkles: React.FC<{ t: number }> = ({ t }) => (
  <AbsoluteFill>
    <svg viewBox="0 0 1080 1920" width="1080" height="1920">
      {Array.from({ length: 12 }, (_, i) => {
        const period = 2.2 + random(`sp${i}`) * 2.5;
        const ph = ((t + random(`spp${i}`) * period) % period) / period;
        const s = Math.sin(ph * Math.PI);
        return <Star4 key={i} x={60 + random(`spx${i}`) * 960} y={290 + random(`spy${i}`) * 370} s={10 + 30 * s * random(`sps${i}`)} o={s * 0.85} />;
      })}
    </svg>
  </AbsoluteFill>
);

const Waveform: React.FC<{ frame: number; strength: number }> = ({ frame, strength }) => {
  const vf = frame - INTRO * FPS;
  const e = vf < 0 ? 0 : Math.max(ENV[vf] ?? 0, (ENV[vf - 1] ?? 0) * 0.8, (ENV[vf - 2] ?? 0) * 0.55);
  const N = 72;
  return (
    <AbsoluteFill>
      <svg viewBox="0 0 1080 1920" width="1080" height="1920">
        {Array.from({ length: N }, (_, i) => {
          const x = 14 + i * (1052 / (N - 1));
          const u = Math.abs(i / (N - 1) - 0.5) * 2;
          const prof = 0.1 + 0.9 * Math.pow(u, 1.7);
          const jit = 0.5 + 0.5 * Math.abs(Math.sin(i * 12.9898 + vf * 0.37 + Math.sin(i * 1.7) * 3));
          const h = 6 + 440 * e * prof * jit * strength;
          return <rect key={i} x={x - 3} y={1920 - h} width={6} height={h} rx={3} fill="#fff" opacity={0.88} />;
        })}
      </svg>
    </AbsoluteFill>
  );
};

const Handle: React.FC<{ y: number; opacity: number }> = ({ y, opacity }) => (
  <div
    style={{
      position: "absolute",
      top: y,
      width: "100%",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      gap: 10,
      fontFamily: POP,
      fontWeight: 700,
      fontSize: 34,
      color: "#fff",
      opacity,
      textShadow: "0 2px 10px rgba(0,0,0,0.45)",
    }}
  >
    topgrills.in
    <svg width="32" height="32" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="11" fill={C.gold} />
      <path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke={C.ink} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </div>
);

const OUTLINE = [
  "3px 0 0 #000", "-3px 0 0 #000", "0 3px 0 #000", "0 -3px 0 #000",
  "2px 2px 0 #000", "-2px 2px 0 #000", "2px -2px 0 #000", "-2px -2px 0 #000",
  "0 6px 18px rgba(0,0,0,0.55)",
].join(", ");

const Captions: React.FC<{ v: number }> = ({ v }) => {
  const ch = CHUNKS.find((c) => v >= c.start && v < c.end);
  if (!ch) return null;
  const inP = ramp(v, ch.start, ch.start + 0.18);
  return (
    <div
      style={{
        position: "absolute",
        top: 800,
        left: 70,
        right: 70,
        height: 220,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        flexWrap: "wrap",
        alignContent: "center",
        columnGap: 18,
        rowGap: 0,
        fontFamily: POP,
        fontWeight: 700,
        fontSize: 66,
        lineHeight: 1.18,
        opacity: inP,
        transform: `translateY(${(1 - inP) * 14}px)`,
        filter: `blur(${(1 - inP) * 6}px)`,
      }}
    >
      {ch.words.map((w, i) => {
        const spoken = v >= w.start - 0.03;
        return (
          <span
            key={i}
            style={{
              color: w.key ? C.gold : "#fff",
              opacity: spoken ? 1 : 0.5,
              textShadow: OUTLINE,
              display: "inline-block",
              transform: `scale(${spoken && v < w.start + 0.15 ? 1.06 : 1})`,
              whiteSpace: "nowrap",
            }}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
};

const Grain: React.FC<{ frame: number }> = ({ frame }) => (
  <AbsoluteFill style={{ opacity: 0.09, mixBlendMode: "overlay", pointerEvents: "none" }}>
    <svg width="1080" height="1920">
      <filter id="grain">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={frame % 12} />
      </filter>
      <rect width="1080" height="1920" filter="url(#grain)" />
    </svg>
  </AbsoluteFill>
);

// ---------- hook card (before the voice) ----------
const HOOK: { w: string; gold?: boolean; br?: boolean }[] = [
  { w: "Every" }, { w: "night" }, { w: "you" }, { w: "lock", gold: true }, { w: "the", gold: true }, { w: "door...", gold: true, br: true },
  { w: "but" }, { w: "what" }, { w: "about" }, { w: "the" }, { w: "balcony?", gold: true },
];

const HookArt: React.FC<{ t: number }> = ({ t }) => {
  const lockGlow = 0.5 + 0.5 * Math.sin(t * 6);
  const bal = ramp(t, 1.2, 1.7);
  const flutter = Math.sin(t * 3.4) * 14;
  return (
    <svg viewBox="0 0 900 600" width="100%" height="100%">
      <defs>
        <linearGradient id="hk-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#04060a" />
          <stop offset="1" stopColor="#1a2130" />
        </linearGradient>
        <radialGradient id="hk-glow">
          <stop offset="0" stopColor={C.goldLight} />
          <stop offset="1" stopColor={C.gold} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="900" height="600" fill="#17191d" />
      {/* door */}
      <rect x="70" y="110" width="260" height="490" fill="#2b2e33" />
      <rect x="92" y="130" width="216" height="470" fill="#3a3e45" stroke="#22252a" strokeWidth="4" />
      <circle cx="280" cy="380" r={44} fill="url(#hk-glow)" opacity={0.6 + 0.4 * lockGlow} />
      <rect x="262" y="360" width="36" height="44" rx="6" fill={C.gold} />
      <path d="M270,362 v-12 a10,10 0 0 1 20,0 v12" fill="none" stroke={C.gold} strokeWidth="5" />
      {/* open balcony */}
      <rect x="420" y="120" width="440" height="400" fill="url(#hk-sky)" />
      {Array.from({ length: 22 }, (_, i) => (
        <circle key={i} cx={430 + random(`hs${i}`) * 420} cy={130 + random(`hsy${i}`) * 180} r={1.4} fill="#fff" opacity={0.3 + 0.5 * Math.abs(Math.sin(t * 2 + i))} />
      ))}
      <circle cx="790" cy="190" r="24" fill="#eef1f5" />
      {genBuildings("hkc", 440, 60, 190, 30, 70).map((b, i) => (
        <g key={i}>
          <rect x={420 + b.x} y={520 - b.h} width={b.w} height={b.h} fill="#0c0e12" />
          <rect x={420 + b.x + 6} y={520 - b.h + 10} width={6} height={8} fill={C.goldLight} opacity={0.6} />
        </g>
      ))}
      <path d={`M420,120 C${470 + flutter},250 ${450 - flutter},400 ${470 + flutter},520 L420,520 Z`} fill="#c9ced6" opacity="0.55" />
      <path d={`M860,120 C${815 - flutter},250 ${835 + flutter},400 ${815 - flutter},520 L860,520 Z`} fill="#c9ced6" opacity="0.55" />
      <rect x="400" y="520" width="480" height="24" fill="#8d9298" />
      <rect x="400" y="470" width="480" height="8" fill="#5d6268" />
      <rect x="412" y="112" width="456" height="416" fill="none" stroke={C.gold} strokeWidth="6" strokeDasharray="22 14" strokeDashoffset={-t * 60} opacity={bal} rx="10" />
    </svg>
  );
};

const Hook: React.FC<{ t: number }> = ({ t }) => {
  const card = spr(t, 0.05, { damping: 16 });
  const zoom = 1 + t * 0.02;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <div
        style={{
          position: "absolute",
          top: 395,
          left: 60,
          right: 60,
          textAlign: "center",
          fontFamily: POP,
          fontWeight: 600,
          fontSize: 52,
          lineHeight: 1.3,
          color: "#fff",
        }}
      >
        {HOOK.map((h, i) => {
          const o = ramp(t, 0.1 + i * 0.06, 0.35 + i * 0.06);
          return (
            <React.Fragment key={i}>
              <span style={{ color: h.gold ? C.gold : "#fff", opacity: o, display: "inline-block", transform: `translateY(${(1 - o) * 16}px)`, marginRight: 14 }}>
                {h.w}
              </span>
              {h.br && <br />}
            </React.Fragment>
          );
        })}
      </div>
      <div
        style={{
          position: "absolute",
          left: 90,
          top: 590,
          width: 900,
          height: 600,
          borderRadius: 44,
          overflow: "hidden",
          transform: `scale(${0.9 + 0.1 * card})`,
          opacity: card,
          boxShadow: "0 30px 80px rgba(0,0,0,0.6)",
        }}
      >
        <div style={{ width: "100%", height: "100%", transform: `scale(${zoom})` }}>
          <HookArt t={t} />
        </div>
      </div>
      <Handle y={1225} opacity={0.9 * card} />
    </AbsoluteFill>
  );
};

// ---------- sound ----------
type Sfx = { f: string; at: number; vol: number };
const SFX: Sfx[] = (() => {
  const g = (f: string, v: number, vol: number): Sfx => ({ f, at: v + INTRO, vol });
  const list: Sfx[] = [
    { f: "riser", at: 0.2, vol: 0.3 },
    { f: "whoosh", at: 2.3, vol: 0.55 },
    g("impact", 1.85, 0.45),
    g("boom", 3.9, 0.45),
    g("shutter", 7.2, 0.35),
    g("swoosh", 9.05, 0.4),
    g("impact", 13.5, 0.5),
    g("sweep", 13.95, 0.3),
    g("swoosh", 15.15, 0.35),
    g("pop", 17.6, 0.35),
    g("sweep", 19.6, 0.4),
    g("bell", 21.25, 0.3),
    g("swoosh", 22.05, 0.35),
    g("pop", 23.25, 0.4),
    g("pop", 24.75, 0.45),
    g("pop", 26.8, 0.4),
    g("pop", 28.85, 0.4),
    g("swoosh", 29.75, 0.35),
    g("impact", 32.85, 0.5),
    g("whoosh", 34.35, 0.3),
    g("pop", 37.4, 0.35),
    g("pop", 38.8, 0.35),
    g("pop", 40.7, 0.35),
    g("swoosh", 43.75, 0.35),
    g("boom", 48.15, 0.45),
    g("impact", 50.05, 0.45),
    g("boom", 51.0, 0.5),
    g("bell", 54.35, 0.35),
    g("swoosh", 55.75, 0.3),
    g("pop", 56.6, 0.35),
    g("bell", 58.1, 0.4),
    g("pop", 59.2, 0.35),
  ];
  for (let k = 0; k < 12; k++) list.push(g("tick", 31.4 + k * 0.12, 0.2));
  return list;
})();

// ---------- composition ----------
export const TopGrillsInvisible: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const v = t - INTRO;
  const totalS = TOP_GRILLS_INVISIBLE_FRAMES / FPS;
  const flashes = [INTRO, INTRO + 19.5, INTRO + 51.0];
  const flash = Math.max(...flashes.map((f) => pulse(t, f, 0.35)));
  const cardIn = spr(v, 0, { damping: 15 });
  const ctaFade = 1 - 0.6 * ramp(v, 55.6, 56.3);
  const musicVol = (f: number) => {
    const s = f / FPS;
    const base = s < INTRO ? 0.32 : interpolate(s, [INTRO, INTRO + 0.6], [0.32, 0.1], clamp);
    const outro = interpolate(s, [INTRO + VO_END, INTRO + VO_END + 0.8], [0, 0.25], clamp);
    const fade = interpolate(s, [totalS - 0.9, totalS], [1, 0], clamp);
    return (base + outro) * fade;
  };

  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <Audio src={staticFile(`reels/${SLUG}/music.mp3`)} volume={musicVol} />
      <Sequence from={Math.round(INTRO * FPS)}>
        <Audio src={staticFile(`reels/${SLUG}/voice.mp3`)} />
      </Sequence>
      {SFX.map((s, i) => (
        <Sequence key={i} from={Math.round(s.at * FPS)} durationInFrames={FPS * 4}>
          <Audio src={staticFile(`reels/${SLUG}/${s.f}.mp3`)} volume={s.vol} />
        </Sequence>
      ))}

      {t < INTRO ? (
        <Hook t={t} />
      ) : (
        <>
          <BigCity t={t} v={v} />
          <Sparkles t={t} />
          <Handle y={712} opacity={0.85} />
          <div
            style={{
              position: "absolute",
              left: CARD.x,
              top: CARD.y,
              width: CARD.w,
              height: CARD.h,
              borderRadius: 40,
              overflow: "hidden",
              border: "3px solid rgba(255,255,255,0.85)",
              boxShadow: "0 30px 80px rgba(0,0,0,0.5)",
              transform: `translateY(${(1 - cardIn) * 80}px) scale(${0.94 + 0.06 * cardIn})`,
              background: "#111",
            }}
          >
            {SCENES.map((s, i) => {
              if (v < s.start || v >= s.end + 0.35) return null;
              const p = i === 0 ? 1 : ramp(v, s.start, s.start + 0.3);
              const Comp = s.C;
              return (
                <AbsoluteFill
                  key={i}
                  style={{
                    opacity: p,
                    transform: `scale(${interpolate(p, [0, 1], [1.08, 1])})`,
                    filter: p < 1 ? `blur(${(1 - p) * 10}px)` : undefined,
                  }}
                >
                  <Comp v={v} t={t} />
                </AbsoluteFill>
              );
            })}
          </div>
          <Waveform frame={frame} strength={ctaFade} />
          <Captions v={v} />
        </>
      )}
      <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.45) 100%)" }} />
      <Grain frame={frame} />
      <AbsoluteFill style={{ background: "#fff", opacity: flash * 0.75 }} />
    </AbsoluteFill>
  );
};
