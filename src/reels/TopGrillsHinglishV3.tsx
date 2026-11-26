import React from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  Sequence,
  interpolate,
  random,
  spring,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { loadFont as loadPoppins } from "@remotion/google-fonts/Poppins";
import { loadFont as loadAnton } from "@remotion/google-fonts/Anton";
import alignment from "../../reels/top-grills-hinglish/alignment.json";
import envelope from "../../reels/top-grills-hinglish/envelope.json";

// Top Grills Hinglish v3 - built on the reference reel's format (user feedback on v2: black space under images,
// warehouse clips mismatched, captions running over images). Layout copied from the reference at 1080x1920:
//  - hook card: 2-line title with gold words, rounded image card, handle under it (no voice yet)
//  - main: full-bleed background image (slow pan, soft dissolves), handle ~y 780, sentence caption ~y 1000,
//    a "figure" in the bottom third (Top Grills lion), waveform bars at the bottom edges, sparkles.
// Only Top Grills website images, no warehouse clips.

const { fontFamily: POP } = loadPoppins("normal", { weights: ["500", "600", "700", "800", "900"], subsets: ["latin"] });
const { fontFamily: ANTON } = loadAnton("normal", { weights: ["400"], subsets: ["latin"] });

const SLUG = "top-grills-hinglish";
const FPS = 30;
const LEAD = 3.0; // hook card length; the voice starts after it
const GOLD = "#E3B861";
const RED = "#E5484D";
const ENV = envelope as number[];
const img = (f: string) => staticFile(`reels/${SLUG}/img/${f}`);

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);
const ramp = (v: number, a: number, b: number) => interpolate(v, [a, b], [0, 1], { ...clamp, easing: ease });
const lin = (v: number, a: number, b: number) => interpolate(v, [a, b], [0, 1], clamp);
const spr = (v: number, at: number, damping = 12) => (v < at ? 0 : spring({ frame: (v - at) * FPS, fps: FPS, config: { damping, mass: 0.6 } }));
const pulse = (v: number, at: number, len = 0.3) => (v < at ? 0 : Math.max(0, 1 - (v - at) / len));

// ---------- words / sentence captions ----------
type W = { text: string; start: number; end: number; key?: boolean };
const RAW: W[] = (alignment as { words: W[] }).words.filter((w) => w.text.trim()).map((w) => ({ ...w, text: w.text.trim() }));
const MERGES: [string[], string][] = [
  [["do", "point", "paanch", "mm"], "2.5 mm"],
  [["chaar", "sau", "tees", "kilo"], "430+ kilo"],
  [["saat", "saal"], "7 saal"],
  [["topgrills", "dot", "in."], "topgrills.in"],
];
const KEYS = new Set(["jail", "pinjra.", "Top", "Grills", "invisible", "grill.", "open!", "SS", "316", "2.5 mm", "430+ kilo", "7 saal", "warranty.", "chuniye.", "Free", "site", "visit", "topgrills.in"]);
const WORDS: W[] = (() => {
  const out: W[] = [];
  for (let i = 0; i < RAW.length; i++) {
    const m = MERGES.find(([seq]) => seq.every((s, k) => RAW[i + k]?.text === s));
    if (m) {
      out.push({ text: m[1], start: RAW[i].start, end: RAW[i + m[0].length - 1].end });
      i += m[0].length - 1;
    } else out.push(RAW[i]);
  }
  return out.map((w) => ({ ...w, key: KEYS.has(w.text) }));
})();
const VO_END = WORDS[WORDS.length - 1].end;
export const TOP_GRILLS_HINGLISH_V3_FRAMES = Math.round((LEAD + VO_END + 3.2) * FPS);

type Group = { words: W[]; start: number; end: number };
const GROUPS: Group[] = (() => {
  const sentences: W[][] = [];
  let cur: W[] = [];
  WORDS.forEach((w) => {
    const prev = cur[cur.length - 1];
    if (prev && w.start - prev.end > 0.6) {
      sentences.push(cur);
      cur = [];
    }
    cur.push(w);
    if (/[.?!,]$/.test(w.text)) {
      sentences.push(cur);
      cur = [];
    }
  });
  if (cur.length) sentences.push(cur);
  const parts: W[][] = [];
  sentences.forEach((s) => {
    if (s.length <= 5) parts.push(s);
    else {
      const h = Math.ceil(s.length / 2);
      parts.push(s.slice(0, h), s.slice(h));
    }
  });
  return parts.map((ws, i) => {
    const next = parts[i + 1];
    const last = ws[ws.length - 1];
    const end = next && next[0].start - last.end < 0.9 ? next[0].start : last.end + 0.4;
    return { words: ws, start: ws[0].start - 0.05, end };
  });
})();

const OUTLINE = [
  "3px 0 0 #000", "-3px 0 0 #000", "0 3px 0 #000", "0 -3px 0 #000",
  "2px 2px 0 #000", "-2px 2px 0 #000", "2px -2px 0 #000", "-2px -2px 0 #000",
  "0 4px 16px rgba(0,0,0,0.6)",
].join(", ");

const Captions: React.FC<{ v: number }> = ({ v }) => {
  const g = GROUPS.find((x) => v >= x.start && v < x.end);
  if (!g || v >= 40.9) return null;
  const inP = ramp(v, g.start, g.start + 0.16);
  return (
    <div
      style={{
        position: "absolute",
        top: 900,
        left: 60,
        right: 60,
        height: 200,
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        alignItems: "center",
        alignContent: "center",
        columnGap: 16,
        fontFamily: POP,
        fontWeight: 700,
        fontSize: 64,
        lineHeight: 1.2,
        textAlign: "center",
        opacity: inP,
        transform: `translateY(${(1 - inP) * 10}px)`,
      }}
    >
      {g.words.map((w, i) => (
        <span key={i} style={{ color: w.key ? GOLD : "#fff", textShadow: OUTLINE, whiteSpace: "nowrap" }}>
          {w.text}
        </span>
      ))}
    </div>
  );
};

// ---------- building blocks ----------
const SIZES: Record<string, [number, number]> = {
  "iron.jpg": [1376, 768],
  "ss316.jpg": [2048, 1144],
  "villa.jpg": [2048, 1536],
  "dusk.jpg": [2048, 1152],
  "kids.jpg": [1920, 1080],
  "school.jpg": [2048, 1152],
  "commercial.jpg": [2048, 1152],
  "cantilever.jpg": [2048, 1152],
};

// full-bleed cover image (no empty space), pan px across the width, zoom z
const Cover: React.FC<{ f: string; px: number; z?: number; py?: number; w?: number; h?: number; filter?: string }> = ({ f, px, z = 1, py = 0.5, w: W0 = 1080, h: H0 = 1920, filter }) => {
  const [iw, ih] = SIZES[f];
  const k = Math.max(W0 / iw, H0 / ih) * z;
  const w = iw * k;
  const h = ih * k;
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <Img src={img(f)} style={{ position: "absolute", width: w, height: h, left: (W0 - w) * px, top: (H0 - h) * py, filter }} />
    </div>
  );
};

const Handle: React.FC<{ y: number; o?: number; size?: number }> = ({ y, o = 1, size = 44 }) => (
  <div
    style={{
      position: "absolute",
      top: y,
      left: 0,
      right: 0,
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      gap: 12,
      fontFamily: POP,
      fontWeight: 600,
      fontSize: size,
      color: "#fff",
      opacity: o,
      textShadow: "0 2px 12px rgba(0,0,0,0.55)",
    }}
  >
    topgrills.in
    <svg width={size * 0.85} height={size * 0.85} viewBox="0 0 24 24">
      <path d="M12 1l2.6 2.1 3.3-.4 1 3.2 3 1.5-.9 3.2 1.4 3-2.7 2-.3 3.4-3.3.5L13.6 23 12 21.5 10.4 23l-2.5-2.5-3.3-.5-.3-3.4-2.7-2 1.4-3-.9-3.2 3-1.5 1-3.2 3.3.4z" fill={GOLD} />
      <path d="M7.5 12.3l3 3 6-6.3" fill="none" stroke="#111" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </div>
);

const Star4: React.FC<{ x: number; y: number; s: number; o: number }> = ({ x, y, s, o }) => (
  <path d={`M${x},${y - s} Q${x},${y} ${x + s},${y} Q${x},${y} ${x},${y + s} Q${x},${y} ${x - s},${y} Q${x},${y} ${x},${y - s} Z`} fill="#fff" opacity={o} />
);

const Sparkles: React.FC<{ t: number }> = ({ t }) => (
  <AbsoluteFill>
    <svg viewBox="0 0 1080 1920" width="1080" height="1920">
      {Array.from({ length: 9 }, (_, i) => {
        const period = 2.4 + random(`p${i}`) * 2.2;
        const ph = ((t + random(`q${i}`) * period) % period) / period;
        const s = Math.sin(ph * Math.PI);
        return <Star4 key={i} x={80 + random(`x${i}`) * 920} y={300 + random(`y${i}`) * 1300} s={8 + 26 * s * random(`s${i}`)} o={s * 0.8} />;
      })}
    </svg>
  </AbsoluteFill>
);

const Waveform: React.FC<{ frame: number; o: number }> = ({ frame, o }) => {
  const vf = frame - Math.round(LEAD * FPS);
  const e = vf < 0 ? 0 : Math.max(ENV[vf] ?? 0, (ENV[vf - 1] ?? 0) * 0.8, (ENV[vf - 2] ?? 0) * 0.55);
  const N = 76;
  return (
    <AbsoluteFill style={{ opacity: o }}>
      <svg viewBox="0 0 1080 1920" width="1080" height="1920">
        {Array.from({ length: N }, (_, i) => {
          const x = 8 + i * (1064 / (N - 1));
          const u = Math.abs(i / (N - 1) - 0.5) * 2;
          const prof = 0.06 + 0.94 * Math.pow(u, 1.8);
          const jit = 0.5 + 0.5 * Math.abs(Math.sin(i * 12.9898 + vf * 0.37 + Math.sin(i * 1.7) * 3));
          const h = 4 + 300 * e * prof * jit;
          return <rect key={i} x={x - 2.5} y={1920 - h} width={5} height={h} rx={2.5} fill="#fff" opacity={0.9} />;
        })}
      </svg>
    </AbsoluteFill>
  );
};

// the "speaker" figure of the reference, here the Top Grills lion
const Lion: React.FC<{ t: number; v: number }> = ({ t, v }) => {
  const s = spr(v, 0, 14);
  const bob = Math.sin(t * 1.6) * 6;
  const roar = pulse(v, 10.55, 0.6);
  return (
    <div style={{ position: "absolute", left: 540 - 240, top: 1340 + bob + (1 - s) * 200, width: 480, height: 528, opacity: s }}>
      <div style={{ position: "absolute", inset: -70, background: "radial-gradient(circle at 50% 55%, rgba(0,0,0,0.55), rgba(0,0,0,0) 65%)" }} />
      <Img
        src={staticFile("brand/logo.png")}
        style={{ position: "absolute", width: 480, height: 528, transform: `scale(${1 + 0.06 * roar})`, filter: `drop-shadow(0 0 ${20 + 40 * roar}px rgba(227,184,97,${0.35 + 0.4 * roar}))` }}
      />
    </div>
  );
};

// ---------- backgrounds (v = voice time) ----------
type Bg = { s: number; e: number; f: string; p0: number; p1: number; z0?: number; z1?: number; bw?: boolean };
const BGS: Bg[] = [
  { s: -9, e: 10.55, f: "iron.jpg", p0: 0.1, p1: 0.9, z0: 1.0, z1: 1.12, bw: true },
  // 10.55 - 13.7: wipe reveal, handled separately
  { s: 13.7, e: 17.6, f: "villa.jpg", p0: 0.2, p1: 0.75, z0: 1.12, z1: 1.0 },
  { s: 17.6, e: 22.8, f: "dusk.jpg", p0: 0.15, p1: 0.8 },
  { s: 22.8, e: 25.4, f: "cantilever.jpg", p0: 0.65, p1: 0.35 },
  { s: 25.4, e: 28.9, f: "ss316.jpg", p0: 0.85, p1: 0.4 },
  { s: 28.9, e: 33.0, f: "kids.jpg", p0: 0.3, p1: 0.62, z0: 1.0, z1: 1.06, py: 0.35 } as Bg,
  { s: 33.0, e: 35.0, f: "school.jpg", p0: 0.3, p1: 0.6 },
  { s: 35.0, e: 37.4, f: "commercial.jpg", p0: 0.15, p1: 0.5 },
  { s: 37.4, e: 40.9, f: "villa.jpg", p0: 0.8, p1: 0.45, z0: 1.0, z1: 1.1 },
];
const FADE = 0.45;

const Backgrounds: React.FC<{ v: number }> = ({ v }) => (
  <>
    {BGS.map((b, i) => {
      if (v < b.s - 0.01 || v >= b.e + FADE) return null;
      const o = i === 0 ? 1 : ramp(v, b.s, b.s + FADE);
      const p = lin(v, Math.max(b.s, -LEAD), b.e + FADE);
      const z = interpolate(p, [0, 1], [b.z0 ?? 1.04, b.z1 ?? 1.1]);
      const bw = b.bw ? 0.25 + 0.35 * (1 - lin(v, 2, 10)) : 1.1;
      return (
        <AbsoluteFill key={i} style={{ opacity: o }}>
          <Cover f={b.f} px={interpolate(p, [0, 1], [b.p0, b.p1])} z={z} filter={`saturate(${bw}) contrast(1.06) brightness(${b.bw ? 0.95 - 0.15 * lin(v, 6, 10.4) : 1})`} />
        </AbsoluteFill>
      );
    })}
    {v >= 10.5 && v < 13.7 + FADE && <Reveal v={v} />}
  </>
);

// iron -> SS 316: same balcony, same crop, gold wipe line
const Reveal: React.FC<{ v: number }> = ({ v }) => {
  const wipe = ramp(v, 10.55, 11.6);
  const px = 0.9 - 0.5 * lin(v, 10.55, 14);
  return (
    <AbsoluteFill>
      <Cover f="ss316.jpg" px={px} z={1.12} filter="saturate(1.12) contrast(1.05)" />
      <AbsoluteFill style={{ clipPath: `inset(0 0 0 ${wipe * 100}%)` }}>
        <Cover f="iron.jpg" px={px} z={1.12} filter="saturate(0.25) brightness(0.8)" />
      </AbsoluteFill>
      {wipe > 0 && wipe < 1 && (
        <div style={{ position: "absolute", top: 0, bottom: 0, left: wipe * 1080 - 5, width: 10, background: `linear-gradient(180deg, transparent, ${GOLD}, #fff, ${GOLD}, transparent)`, boxShadow: `0 0 60px 18px ${GOLD}aa` }} />
      )}
    </AbsoluteFill>
  );
};

// ---------- overlays in the upper zone (above the handle) ----------
const Counter: React.FC<{ v: number }> = ({ v }) => {
  const n = Math.round(interpolate(v, [26.1, 27.05], [0, 430], { ...clamp, easing: Easing.out(Easing.cubic) }));
  const done = v >= 27.05;
  const s = spr(v, 25.6, 12);
  const hit = pulse(v, 27.05, 0.4);
  return (
    <div style={{ position: "absolute", top: 380, left: 0, right: 0, textAlign: "center", opacity: s, transform: `scale(${(0.7 + 0.3 * s) * (1 + 0.1 * hit)})` }}>
      <div style={{ fontFamily: ANTON, fontSize: 190, lineHeight: 1, color: done ? GOLD : "#fff", textShadow: "0 6px 0 rgba(0,0,0,0.6), 0 0 30px rgba(0,0,0,0.5)" }}>
        {n}
        {done ? "+" : ""}
        <span style={{ fontSize: 100, marginLeft: 12 }}>KG</span>
      </div>
      <div style={{ fontFamily: POP, fontWeight: 700, fontSize: 36, color: "#fff", letterSpacing: 4, textShadow: OUTLINE }}>HAR EK LINE KI TAAKAT</div>
    </div>
  );
};

const WarrantySeal: React.FC<{ v: number }> = ({ v }) => {
  const s = spr(v, 38.55, 9);
  if (s <= 0) return null;
  return (
    <div
      style={{
        position: "absolute",
        top: 360,
        left: 540 - 160,
        width: 320,
        height: 320,
        borderRadius: "50%",
        background: `radial-gradient(circle at 35% 30%, #FFE7B0, ${GOLD} 55%, #9A7432)`,
        border: "8px solid #fff",
        boxShadow: "0 20px 60px rgba(0,0,0,0.55)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        transform: `scale(${s}) rotate(${(1 - s) * -160 - 6}deg)`,
        color: "#1a1206",
      }}
    >
      <div style={{ fontFamily: ANTON, fontSize: 150, lineHeight: 0.95 }}>7</div>
      <div style={{ fontFamily: POP, fontWeight: 900, fontSize: 36, letterSpacing: 3 }}>SAAL KI</div>
      <div style={{ fontFamily: POP, fontWeight: 800, fontSize: 30, letterSpacing: 2 }}>WARRANTY</div>
    </div>
  );
};

// two full-bleed halves: PINJRA (iron) top, VIEW (SS 316) bottom
const Split: React.FC<{ v: number }> = ({ v }) => {
  const a = spr(v, 41.62, 10);
  const b = spr(v, 42.6, 10);
  const dim = ramp(v, 42.6, 42.9);
  const inP = ramp(v, 40.9, 41.35);
  const label = (txt: React.ReactNode, s: number, color: string, top: number) => (
    <div style={{ position: "absolute", top, left: 0, right: 0, textAlign: "center", fontFamily: ANTON, fontSize: 150, color, transform: `scale(${s})`, textShadow: "0 8px 0 rgba(0,0,0,0.7), 0 0 30px rgba(0,0,0,0.6)" }}>{txt}</div>
  );
  return (
    <AbsoluteFill style={{ opacity: inP }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: 1080, height: 960, overflow: "hidden" }}>
        <Cover f="iron.jpg" px={0.5} z={1.05 + 0.05 * lin(v, 40.9, 44.1)} w={1080} h={960} filter={`saturate(0.3) brightness(${0.85 - 0.35 * dim})`} />
        {label(<>PINJRA <span style={{ color: RED }}>✗</span></>, a, "#fff", 420)}
      </div>
      <div style={{ position: "absolute", left: 0, top: 960, width: 1080, height: 960, overflow: "hidden" }}>
        <Cover f="ss316.jpg" px={0.5} z={1.05 + 0.05 * lin(v, 40.9, 44.1)} w={1080} h={960} filter="saturate(1.15)" />
        {label(<>VIEW <span style={{ color: "#fff" }}>✓</span></>, b, GOLD, 120)}
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 955, height: 10, background: GOLD }} />
    </AbsoluteFill>
  );
};

const Cta: React.FC<{ v: number }> = ({ v }) => {
  const logo = spr(v, 44.15, 11);
  const chip = spr(v, 44.3, 12);
  const url = spr(v, 47.6, 10);
  const under = ramp(v, 48.0, 48.8);
  const phone = spr(v, 45.8, 12);
  const inP = ramp(v, 44.1, 44.5);
  return (
    <AbsoluteFill style={{ opacity: inP }}>
      <Cover f="ss316.jpg" px={0.5 + 0.2 * lin(v, 44, 52)} z={1.05} filter="brightness(0.5) saturate(1.1)" />
      <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 45%, rgba(0,0,0,0.25), rgba(0,0,0,0.65) 85%)" }} />
      <AbsoluteFill style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 330, fontFamily: POP }}>
        <Img src={staticFile("brand/logo.png")} style={{ width: 240, height: 264, transform: `scale(${logo})`, filter: "drop-shadow(0 0 30px rgba(227,184,97,0.6))" }} />
        <div style={{ marginTop: 10, fontWeight: 900, fontSize: 72, letterSpacing: 10, color: GOLD, opacity: logo, textShadow: "0 4px 14px rgba(0,0,0,0.6)" }}>TOP GRILLS</div>
        <div style={{ marginTop: 30, background: GOLD, color: "#111", fontWeight: 900, fontSize: 56, padding: "14px 44px", borderRadius: 60, transform: `scale(${chip})` }}>FREE SITE VISIT</div>
        <div style={{ marginTop: 40, display: "flex", alignItems: "center", gap: 20, opacity: phone, transform: `translateY(${(1 - phone) * 30}px)` }}>
          <svg width="64" height="64" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="12" fill="#25D366" />
            <path d="M8.1 10.9a8.6 8.6 0 0 0 5 5l1.6-1.6a.8.8 0 0 1 .8-.2 6.4 6.4 0 0 0 2 .3.8.8 0 0 1 .8.8v2.5a.8.8 0 0 1-.8.8A12.3 12.3 0 0 1 5.5 6.3a.8.8 0 0 1 .8-.8h2.6a.8.8 0 0 1 .8.8c0 .7.1 1.4.3 2a.8.8 0 0 1-.2.8z" fill="#fff" />
          </svg>
          <span style={{ color: "#fff", fontWeight: 800, fontSize: 64, textShadow: "0 3px 12px rgba(0,0,0,0.6)" }}>+91 74879 70605</span>
        </div>
        <div style={{ marginTop: 6, color: "#eee", fontWeight: 700, fontSize: 32, letterSpacing: 5, opacity: phone }}>CALL / WHATSAPP</div>
        <div style={{ marginTop: 36, transform: `scale(${url})`, opacity: Math.min(1, url * 1.5), textAlign: "center" }}>
          <span style={{ color: "#fff", fontWeight: 900, fontSize: 104, textShadow: "0 4px 16px rgba(0,0,0,0.6)" }}>
            topgrills<span style={{ color: GOLD }}>.in</span>
          </span>
          <div style={{ margin: "0 auto", height: 9, width: 560 * under, background: GOLD, borderRadius: 5 }} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------- hook card (before the voice, like the reference) ----------
const HOOK: { w: string; gold?: boolean; br?: boolean }[] = [
  { w: "Har" }, { w: "raat" }, { w: "darwaza" }, { w: "lock", gold: true }, { w: "karte", gold: true }, { w: "ho,", gold: true, br: true },
  { w: "par" }, { w: "balcony", gold: true }, { w: "ka" }, { w: "kya?..." },
];

const Hook: React.FC<{ t: number }> = ({ t }) => {
  const card = spr(t, 0.05, 16);
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <div style={{ position: "absolute", top: 440, left: 40, right: 40, textAlign: "center", fontFamily: POP, fontWeight: 600, fontSize: 60, lineHeight: 1.25, color: "#fff" }}>
        {HOOK.map((h, i) => {
          const o = ramp(t, 0.1 + i * 0.07, 0.4 + i * 0.07);
          return (
            <React.Fragment key={i}>
              <span style={{ color: h.gold ? GOLD : "#fff", opacity: o, display: "inline-block", marginRight: 16, transform: `translateY(${(1 - o) * 14}px)` }}>{h.w}</span>
              {h.br && <br />}
            </React.Fragment>
          );
        })}
      </div>
      <div style={{ position: "absolute", left: 30, top: 610, width: 1020, height: 780, borderRadius: 60, overflow: "hidden", transform: `scale(${0.94 + 0.06 * card})`, opacity: card }}>
        <div style={{ position: "absolute", inset: 0, transform: `scale(${1.02 + 0.05 * (t / LEAD)})` }}>
          <Cover f="iron.jpg" px={0.35 + 0.15 * (t / LEAD)} w={1020} h={780} filter="saturate(0.85)" />
        </div>
      </div>
      <Handle y={1425} size={58} o={card} />
    </AbsoluteFill>
  );
};

// ---------- sound ----------
type Sfx = { f: string; at: number; vol: number };
const SFX: Sfx[] = [
  { f: "riser", at: 0.2, vol: 0.25 },
  { f: "whoosh", at: LEAD - 0.15, vol: 0.4 },
  ...([
    ["impact", 10.55, 0.5],
    ["sweep", 10.6, 0.35],
    ["impact", 27.05, 0.4],
    ["bell", 38.55, 0.35],
    ["boom", 41.62, 0.4],
    ["impact", 42.6, 0.4],
    ["bell", 47.6, 0.35],
  ] as [string, number, number][]).map(([f, v, vol]) => ({ f, at: v + LEAD, vol })),
];
// motivating.mp3 drop (12.107 s) lands on the reveal
const MUSIC_FROM = 10.55 + LEAD - 12.107;

export const TopGrillsHinglishV3: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const v = t - LEAD;
  const total = TOP_GRILLS_HINGLISH_V3_FRAMES / FPS;
  const flash = Math.max(pulse(v, 0, 0.3) * 0.6, pulse(v, 10.55, 0.35));
  const musicVol = (f: number) => {
    const s = f / FPS + MUSIC_FROM;
    const sv = s - LEAD;
    const bed = sv < 0 ? 0.3 : sv < 10.5 ? 0.2 : 0.26;
    const outro = interpolate(sv, [VO_END, VO_END + 0.6], [0, 0.3], clamp);
    const fade = interpolate(s, [total - 1.2, total], [1, 0], clamp);
    return (bed + outro) * fade;
  };
  const main = v >= -0.05;
  const showFigure = v < 40.9;

  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <Sequence from={Math.round(MUSIC_FROM * FPS)}>
        <Audio src={staticFile(`reels/${SLUG}/music.mp3`)} volume={musicVol} />
      </Sequence>
      <Sequence from={Math.round(LEAD * FPS)}>
        <Audio src={staticFile(`reels/${SLUG}/voice.mp3`)} />
      </Sequence>
      {SFX.map((s, i) => (
        <Sequence key={i} from={Math.round(s.at * FPS)} durationInFrames={FPS * 4}>
          <Audio src={staticFile(`reels/${SLUG}/${s.f}.mp3`)} volume={s.vol} />
        </Sequence>
      ))}

      {!main ? (
        <Hook t={t} />
      ) : (
        <>
          <Backgrounds v={v} />
          {/* soft top + bottom shade so the handle, captions and lion read on any photo */}
          <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.3) 0%, rgba(0,0,0,0) 25%, rgba(0,0,0,0) 38%, rgba(0,0,0,0.28) 52%, rgba(0,0,0,0.05) 64%, rgba(0,0,0,0.45) 100%)" }} />
          <Sparkles t={t} />
          {v >= 25.4 && v < 28.9 && <Counter v={v} />}
          {v >= 37.4 && v < 40.9 && <WarrantySeal v={v} />}
          {showFigure && <Handle y={780} o={0.92} />}
          {showFigure && <Lion t={t} v={v} />}
          {v >= 40.9 && v < 44.1 + 0.5 && <Split v={v} />}
          {v >= 44.1 && <Cta v={v} />}
          <Waveform frame={frame} o={v < 44.1 ? 1 : 0.5} />
          <Captions v={v} />
        </>
      )}
      <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 62%, rgba(0,0,0,0.3) 100%)" }} />
      <AbsoluteFill style={{ background: "#fff", opacity: flash * 0.75 }} />
    </AbsoluteFill>
  );
};
