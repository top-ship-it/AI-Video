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
import { loadFont as loadUnbounded } from "@remotion/google-fonts/Unbounded";
import alignment from "../../reels/top-grills-install/alignment.json";
import envelope from "../../reels/top-grills-install/envelope.json";

// Top Grills "Naye ghar ki balcony" - NEW invisible grill installation (no iron / no replacement story).
// Base layer in the approved v3 format (full-bleed website images, handle + sentence captions, lion figure,
// waveform, sparkles, hook card). The /video-effects pack is layered on top afterwards
// (reels/top-grills-install/effects.json): dot-reveal, iMessage pop-ups, iPhone toggles, checklist, Follow tap.
// The lion / captions step aside in those windows (FX_* below) so nothing overlaps.

const { fontFamily: POP } = loadPoppins("normal", { weights: ["500", "600", "700", "800", "900"], subsets: ["latin"] });
const { fontFamily: ANTON } = loadAnton("normal", { weights: ["400"], subsets: ["latin"] });
const { fontFamily: UNB } = loadUnbounded("normal", { weights: ["500", "700", "900"], subsets: ["latin"] });

const SLUG = "top-grills-install";
const FPS = 30;
export const INSTALL_LEAD = 3.0; // hook card; the voice starts after it
const LEAD = INSTALL_LEAD;
const GOLD = "#E3B861";
const ENV = envelope as number[];
const img = (f: string) => staticFile(`reels/${SLUG}/img/${f}`);

// effect windows in voice time (must match effects.json, which uses video time = v + LEAD)
const FX_MESSAGES: [number, number] = [1.4, 4.6];
const FX_TOGGLES: [number, number] = [18.3, 28.0];
const FX_CHECKLIST: [number, number] = [33.3, 39.1];
const inWin = (v: number, w: [number, number], pad = 0.25) => v >= w[0] - pad && v < w[1] + pad;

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
const KEYS = new Set(["safety", "Top", "Grills", "invisible", "grill.", "safety...", "open.", "SS", "316", "2.5 mm", "430+ kilo", "free", "site", "visit,", "7 saal", "warranty.", "topgrills.in"]);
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
const CTA_AT = 46.9;
export const TOP_GRILLS_INSTALL_FRAMES = Math.round((LEAD + VO_END + 3.4) * FPS);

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
    if (/[.?!,:]$/.test(w.text)) {
      sentences.push(cur);
      cur = [];
    }
  });
  if (cur.length) sentences.push(cur);
  const parts: W[][] = [];
  sentences.forEach((s) => {
    // short punchy groups (max 3 words) for the bottom word-by-word captions
    const n = Math.ceil(s.length / 3);
    const size = Math.ceil(s.length / n);
    for (let k = 0; k < s.length; k += size) parts.push(s.slice(k, k + size));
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
  // the checklist card shows these words itself; the CTA card too
  if (!g || inWin(v, FX_CHECKLIST, 0.1) || v >= CTA_AT) return null;
  const out = lin(v, g.end - 0.12, g.end);
  return (
    <div
      style={{
        position: "absolute",
        top: 1370,
        left: 50,
        right: 50,
        height: 280,
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        alignItems: "center",
        alignContent: "center",
        columnGap: 18,
        rowGap: 8,
        fontFamily: UNB,
        fontWeight: 900,
        fontSize: 66,
        lineHeight: 1.12,
        letterSpacing: -1,
        textTransform: "uppercase",
        textAlign: "center",
        opacity: 1 - out,
        transform: `scale(${1 - 0.08 * out})`,
      }}
    >
      {g.words.map((w, i) => {
        // each word springs up as it is spoken (scale + rise + un-blur); the live word gets a gold tile
        const at = Math.max(g.start, w.start - 0.06);
        const s = spr(v, at, 11);
        const vis = lin(v, at, at + 0.08);
        const live = v >= w.start - 0.04 && v < (g.words[i + 1]?.start ?? w.end + 0.15);
        const tile = live ? ramp(v, w.start - 0.04, w.start + 0.1) : 0;
        const tilt = (i % 2 ? 1 : -1) * 2.5;
        return (
          <span
            key={i}
            style={{
              position: "relative",
              display: "inline-block",
              whiteSpace: "nowrap",
              padding: "4px 18px 10px",
              opacity: vis,
              filter: `blur(${(1 - vis) * 8}px)`,
              transform: `translateY(${(1 - s) * 50}px) scale(${0.55 + 0.45 * s + 0.08 * tile}) rotate(${tile * tilt}deg)`,
            }}
          >
            <span
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: 18,
                background: "linear-gradient(135deg, #FFE7A8 0%, #E3B861 45%, #B8862F 100%)",
                boxShadow: "0 10px 30px rgba(0,0,0,0.45), 0 0 30px rgba(227,184,97,0.45)",
                opacity: tile,
                transform: `scale(${0.7 + 0.3 * tile})`,
              }}
            />
            <span
              style={{
                position: "relative",
                ...(tile > 0.5
                  ? { color: "#14100A" }
                  : w.key
                  ? {
                      background: "linear-gradient(180deg, #FFF1C9 0%, #E3B861 55%, #C99543 100%)",
                      WebkitBackgroundClip: "text",
                      backgroundClip: "text",
                      color: "transparent",
                      filter: "drop-shadow(0 3px 0 #000) drop-shadow(0 0 2px #000) drop-shadow(0 6px 14px rgba(0,0,0,0.7))",
                    }
                  : { color: "#fff", textShadow: OUTLINE }),
              }}
            >
              {w.text}
            </span>
          </span>
        );
      })}
    </div>
  );
};

// small brand badge in the top-left corner (replaces the big lion at the bottom)
const CornerLogo: React.FC<{ v: number; t: number }> = ({ v, t }) => {
  const s = spr(t, 0.3, 13) * (1 - lin(v, CTA_AT - 0.2, CTA_AT + 0.1));
  const roar = pulse(v, 12.38, 0.7);
  if (s <= 0.01) return null;
  return (
    <div
      style={{
        position: "absolute",
        top: 96,
        left: 40,
        display: "flex",
        alignItems: "center",
        gap: 16,
        padding: "12px 30px 12px 14px",
        borderRadius: 80,
        background: "rgba(10,10,12,0.42)",
        border: "1.5px solid rgba(227,184,97,0.55)",
        backdropFilter: "blur(14px)",
        boxShadow: "0 8px 26px rgba(0,0,0,0.35)",
        opacity: s,
        transform: `translateX(${(1 - s) * -60}px)`,
      }}
    >
      <Img
        src={staticFile("brand/logo.png")}
        style={{ width: 92, height: 101, transform: `scale(${1 + 0.1 * roar})`, filter: `drop-shadow(0 0 ${8 + 24 * roar}px rgba(227,184,97,${0.5 + 0.4 * roar}))` }}
      />
      <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.05 }}>
        <span style={{ fontFamily: UNB, fontWeight: 900, fontSize: 34, letterSpacing: 2, color: GOLD }}>TOP GRILLS</span>
        <span style={{ fontFamily: UNB, fontWeight: 500, fontSize: 22, letterSpacing: 1.5, color: "#fff", marginTop: 6 }}>topgrills.in</span>
      </div>
    </div>
  );
};

// ---------- building blocks ----------
const SIZES: Record<string, [number, number]> = {
  "ss316.jpg": [2048, 1144],
  "villa.jpg": [2048, 1536],
  "dusk.jpg": [2048, 1152],
  "kids.jpg": [1920, 1080],
  "school.jpg": [2048, 1152],
  "commercial.jpg": [2048, 1152],
  "cantilever.jpg": [2048, 1152],
};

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
          const h = 4 + 170 * e * prof * jit;
          return <rect key={i} x={x - 2.5} y={1920 - h} width={5} height={h} rx={2.5} fill="#fff" opacity={0.9} />;
        })}
      </svg>
    </AbsoluteFill>
  );
};

// Top Grills lion as the reference's "speaker" figure; slides away while an effect needs the space
const Lion: React.FC<{ t: number; v: number }> = ({ t, v }) => {
  const away = Math.max(
    ...[FX_MESSAGES, FX_TOGGLES, FX_CHECKLIST].map((w) => lin(v, w[0] - 0.35, w[0]) * (1 - lin(v, w[1], w[1] + 0.35)))
  );
  const s = spr(v, 1.3, 14) * (1 - away);
  const bob = Math.sin(t * 1.6) * 6;
  const roar = pulse(v, 12.38, 0.7);
  if (s <= 0.01) return null;
  return (
    <div style={{ position: "absolute", left: 540 - 240, top: 1340 + bob + (1 - s) * 260, width: 480, height: 528, opacity: s }}>
      <div style={{ position: "absolute", inset: -70, background: "radial-gradient(circle at 50% 55%, rgba(0,0,0,0.55), rgba(0,0,0,0) 65%)" }} />
      <Img
        src={staticFile("brand/logo.png")}
        style={{ position: "absolute", width: 480, height: 528, transform: `scale(${1 + 0.07 * roar})`, filter: `drop-shadow(0 0 ${20 + 45 * roar}px rgba(227,184,97,${0.35 + 0.45 * roar}))` }}
      />
    </div>
  );
};

// ---------- backgrounds: only the client's own images, full-bleed with slow pans ----------
type Bg = { s: number; e: number; f: string; p0: number; p1: number; z0?: number; z1?: number };
const BGS: Bg[] = [
  { s: -9, e: 4.6, f: "cantilever.jpg", p0: 0.3, p1: 0.6 },
  { s: 4.6, e: 11.5, f: "kids.jpg", p0: 0.3, p1: 0.62, z0: 1.0, z1: 1.1 },
  { s: 11.5, e: 14.6, f: "ss316.jpg", p0: 0.85, p1: 0.45, z0: 1.12, z1: 1.02 },
  { s: 14.6, e: 18.3, f: "villa.jpg", p0: 0.2, p1: 0.75, z0: 1.12, z1: 1.0 },
  { s: 18.3, e: 24.4, f: "dusk.jpg", p0: 0.15, p1: 0.8 },
  { s: 24.4, e: 28.0, f: "ss316.jpg", p0: 0.2, p1: 0.65 },
  { s: 28.0, e: 30.9, f: "school.jpg", p0: 0.3, p1: 0.6 },
  { s: 30.9, e: 33.3, f: "commercial.jpg", p0: 0.15, p1: 0.5 },
  { s: 33.3, e: 39.2, f: "cantilever.jpg", p0: 0.75, p1: 0.35, z0: 1.0, z1: 1.12 },
  { s: 39.2, e: 42.9, f: "villa.jpg", p0: 0.8, p1: 0.45, z0: 1.0, z1: 1.1 },
  { s: 42.9, e: 47.4, f: "kids.jpg", p0: 0.7, p1: 0.45, z0: 1.08, z1: 1.0 },
];
const FADE = 0.45;

const Backgrounds: React.FC<{ v: number }> = ({ v }) => (
  <>
    {BGS.map((b, i) => {
      if (v < b.s - 0.01 || v >= b.e + FADE) return null;
      const o = i === 0 ? 1 : ramp(v, b.s, b.s + FADE);
      const p = lin(v, Math.max(b.s, -LEAD), b.e + FADE);
      const z = interpolate(p, [0, 1], [b.z0 ?? 1.04, b.z1 ?? 1.1]);
      const glow = b.f === "ss316.jpg" && i === 2 ? pulse(v, 12.38, 0.5) : 0;
      return (
        <AbsoluteFill key={i} style={{ opacity: o }}>
          <Cover f={b.f} px={interpolate(p, [0, 1], [b.p0, b.p1])} z={z} filter={`saturate(1.1) contrast(1.05) brightness(${1 + 0.3 * glow})`} />
        </AbsoluteFill>
      );
    })}
  </>
);

const WarrantySeal: React.FC<{ v: number }> = ({ v }) => {
  const s = spr(v, 40.6, 9);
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

const Cta: React.FC<{ v: number }> = ({ v }) => {
  const logo = spr(v, CTA_AT + 0.05, 11);
  const chip = spr(v, CTA_AT + 0.25, 12);
  const phone = spr(v, 47.3, 12);
  const url = spr(v, 49.2, 10);
  const under = ramp(v, 49.6, 50.4);
  const inP = ramp(v, CTA_AT, CTA_AT + 0.4);
  return (
    <AbsoluteFill style={{ opacity: inP }}>
      <Cover f="ss316.jpg" px={0.5 + 0.2 * lin(v, CTA_AT, 55)} z={1.05} filter="brightness(0.5) saturate(1.1)" />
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
  { w: "Har" }, { w: "naye" }, { w: "ghar", gold: true }, { w: "ki" }, { w: "balcony", gold: true, br: true },
  { w: "ek" }, { w: "safety", gold: true }, { w: "maangti" }, { w: "hai..." },
];

const Hook: React.FC<{ t: number }> = ({ t }) => {
  const card = spr(t, 0.05, 16);
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <div style={{ position: "absolute", top: 440, left: 40, right: 40, textAlign: "center", fontFamily: UNB, fontWeight: 700, fontSize: 52, lineHeight: 1.3, letterSpacing: -0.5, color: "#fff" }}>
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
          <Cover f="cantilever.jpg" px={0.4 + 0.15 * (t / LEAD)} w={1020} h={780} />
        </div>
      </div>
      <Handle y={1425} size={58} o={card} />
    </AbsoluteFill>
  );
};

// ---------- sound (video-effects adds no sound, so the big moments get one here) ----------
type Sfx = { f: string; at: number; vol: number };
const SFX: Sfx[] = [
  { f: "riser", at: 0.2, vol: 0.25 },
  { f: "whoosh", at: LEAD - 0.15, vol: 0.4 },
  ...([
    ["pop", 1.55, 0.3],
    ["pop", 1.95, 0.3],
    ["pop", 2.35, 0.3],
    ["impact", 12.38, 0.5],
    ["sweep", 12.45, 0.3],
    ["pop", 18.6, 0.25],
    ["pop", 20.8, 0.25],
    ["pop", 22.7, 0.25],
    ["pop", 25.5, 0.25],
    ["pop", 35.35, 0.25],
    ["pop", 37.1, 0.25],
    ["pop", 38.85, 0.25],
    ["bell", 40.6, 0.35],
    ["whoosh", CTA_AT - 0.1, 0.3],
    ["bell", 49.2, 0.35],
    ["pop", 52.0, 0.3],
  ] as [string, number, number][]).map(([f, v, vol]) => ({ f, at: v + LEAD, vol })),
];
// motivating.mp3 drop (12.107 s) lands on "Top Grills"
const MUSIC_FROM = 12.38 + LEAD - 12.107;

export const TopGrillsInstall: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const v = t - LEAD;
  const total = TOP_GRILLS_INSTALL_FRAMES / FPS;
  const flash = Math.max(pulse(v, 12.38, 0.3) * 0.5, pulse(v, CTA_AT, 0.3) * 0.4);
  const musicVol = (f: number) => {
    const s = f / FPS + MUSIC_FROM;
    const sv = s - LEAD;
    const bed = sv < 12.3 ? 0.2 : 0.26;
    const outro = interpolate(sv, [VO_END, VO_END + 0.6], [0, 0.3], clamp);
    const fade = interpolate(s, [total - 1.2, total], [1, 0], clamp);
    return (bed + outro) * fade;
  };
  const main = v >= -0.05;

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
          <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.38) 0%, rgba(0,0,0,0) 18%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.35) 70%, rgba(0,0,0,0.62) 100%)" }} />
          <Sparkles t={t} />
          {v >= 39.2 && v < 42.9 && <WarrantySeal v={v} />}
          {v >= CTA_AT && <Cta v={v} />}
          <Waveform frame={frame} o={v < CTA_AT ? 0.55 : 0.35} />
          <Captions v={v} />
        </>
      )}
      <CornerLogo v={v} t={t} />
      <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 62%, rgba(0,0,0,0.3) 100%)" }} />
      <AbsoluteFill style={{ background: "#fff", opacity: flash * 0.75 }} />
    </AbsoluteFill>
  );
};
