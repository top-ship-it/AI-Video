import React from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { loadFont as loadPoppins } from "@remotion/google-fonts/Poppins";
import { loadFont as loadAnton } from "@remotion/google-fonts/Anton";
import alignment from "../../reels/top-grills-hinglish/alignment.json";

// Top Grills "Pinjra nahi, View chuniye" v2 - Hinglish, 9:16 30 fps.
// v2 feedback: renders looked fake and over-zoomed -> only the iron/SS 316 before-after pair stays, shown full width
// over a blurred copy; everything else is real warehouse footage with faster cuts. Smaller, lower captions,
// fewer labels, louder music, fewer SFX. Voice: Raju (ElevenLabs website), timings from forced alignment.

const { fontFamily: POP } = loadPoppins("normal", { weights: ["600", "700", "800", "900"], subsets: ["latin"] });
const { fontFamily: ANTON } = loadAnton("normal", { weights: ["400"], subsets: ["latin"] });

const SLUG = "top-grills-hinglish";
const FPS = 30;
const LEAD = 0.3; // seconds before the voice starts
const GOLD = "#E3B861";
const RED = "#E5484D";
const img = (f: string) => staticFile(`reels/${SLUG}/img/${f}`);
const clip = (id: string) => staticFile(`reels/top-grill-doc/clips/${id}.mp4`);

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);
const ramp = (v: number, a: number, b: number) => interpolate(v, [a, b], [0, 1], { ...clamp, easing: ease });
const lin = (v: number, a: number, b: number) => interpolate(v, [a, b], [0, 1], clamp);
const spr = (v: number, at: number, damping = 12) => (v < at ? 0 : spring({ frame: (v - at) * FPS, fps: FPS, config: { damping, mass: 0.6 } }));
const pulse = (v: number, at: number, len = 0.3) => (v < at ? 0 : Math.max(0, 1 - (v - at) / len));
const shake = (v: number, at: number, amp: number) => (v < at || v > at + 0.5 ? 0 : amp * Math.exp(-(v - at) * 9) * Math.sin((v - at) * 75));

// ---------- words / captions ----------
type W = { text: string; start: number; end: number; key?: boolean };
const RAW: W[] = (alignment as { words: W[] }).words.filter((w) => w.text.trim()).map((w) => ({ ...w, text: w.text.trim() }));
const MERGES: [string[], string][] = [
  [["do", "point", "paanch", "mm"], "2.5 mm"],
  [["chaar", "sau", "tees", "kilo"], "430+ kilo"],
  [["saat", "saal"], "7 saal"],
  [["topgrills", "dot", "in."], "topgrills.in"],
];
const KEYS = new Set(["jail", "pinjra.", "Top", "Grills", "invisible", "grill.", "open!", "SS", "316", "2.5 mm", "430+ kilo", "7 saal", "warranty.", "chuniye.", "Free", "site", "visit", "topgrills.in", "safe,", "safe..."]);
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
export const TOP_GRILLS_HINGLISH_FRAMES = Math.round((LEAD + VO_END + 3.2) * FPS);

type Group = { words: W[]; start: number; end: number };
const GROUPS: Group[] = (() => {
  const gs: W[][] = [];
  let cur: W[] = [];
  WORDS.forEach((w) => {
    const prev = cur[cur.length - 1];
    if (prev && (w.start - prev.end > 0.45 || cur.length >= 3)) {
      gs.push(cur);
      cur = [];
    }
    cur.push(w);
    if (/[.?!,]$/.test(w.text)) {
      gs.push(cur);
      cur = [];
    }
  });
  if (cur.length) gs.push(cur);
  return gs.map((ws, i) => {
    const next = gs[i + 1];
    const last = ws[ws.length - 1];
    const end = next && next[0].start - last.end < 0.8 ? next[0].start : last.end + 0.35;
    return { words: ws, start: ws[0].start - 0.04, end };
  });
})();

const Captions: React.FC<{ v: number }> = ({ v }) => {
  const g = GROUPS.find((x) => v >= x.start && v < x.end);
  if (!g || v >= 40.9) return null; // split screen + CTA card show these words themselves
  const pop = spr(v, g.start, 14);
  return (
    <div
      style={{
        position: "absolute",
        top: 1110,
        left: 60,
        right: 60,
        height: 140,
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        alignItems: "center",
        alignContent: "center",
        columnGap: 12,
        rowGap: 4,
        fontFamily: POP,
        fontWeight: 800,
        fontSize: 60,
        lineHeight: 1.1,
        transform: `scale(${0.9 + 0.1 * pop})`,
        opacity: Math.min(1, pop * 2),
      }}
    >
      {g.words.map((w, i) => {
        const active = v >= w.start - 0.03 && v < w.end + 0.06;
        return (
          <span
            key={i}
            style={{
              padding: "0 12px",
              borderRadius: 12,
              background: active ? GOLD : "transparent",
              color: active ? "#111" : w.key ? GOLD : "#fff",
              textShadow: active ? "none" : "0 3px 0 #000, 0 0 14px rgba(0,0,0,0.85), 2px 2px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000",
              transform: `scale(${active ? 1.05 : 1})`,
              boxShadow: active ? "0 5px 0 rgba(0,0,0,0.5)" : "none",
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

// ---------- visual building blocks ----------
const SIZES: Record<string, [number, number]> = {
  "iron.jpg": [1376, 768],
  "ss316.jpg": [2048, 1144],
};

// Full-width photo: the whole frame width is visible (no heavy 9:16 crop), on a blurred copy of itself.
// z zooms inside the card (1 = whole photo), px/py pick the zoom centre.
const PhotoCard: React.FC<{ f: string; z?: number; px?: number; py?: number; top?: number; filter?: string; bg?: boolean; height?: number }> = ({
  f,
  z = 1,
  px = 0.5,
  py = 0.5,
  top = 360,
  filter = "",
  bg = true,
  height,
}) => {
  const [iw, ih] = SIZES[f];
  const h = height ?? Math.round((1080 * ih) / iw);
  const w = 1080 * z;
  const ihh = (w * ih) / iw;
  return (
    <AbsoluteFill>
      {bg && <Img src={img(f)} style={{ position: "absolute", height: 1920, left: "50%", transform: "translateX(-50%) scale(1.15)", filter: `blur(28px) brightness(0.42) saturate(0.9) ${filter}` }} />}
      <div style={{ position: "absolute", top, left: 0, width: 1080, height: h, overflow: "hidden", boxShadow: "0 30px 80px rgba(0,0,0,0.6)" }}>
        <Img src={img(f)} style={{ position: "absolute", width: w, height: ihh, left: (1080 - w) * px, top: (h - ihh) * py, filter }} />
      </div>
    </AbsoluteFill>
  );
};

const Footage: React.FC<{ id: string; at: number; z?: number; dur: number; v: number; s: number }> = ({ id, at, z = 1.04, v, s, dur }) => (
  <AbsoluteFill style={{ transform: `scale(${z + 0.05 * lin(v, s, s + dur)})` }}>
    <OffthreadVideo src={clip(id)} startFrom={Math.round(at * FPS)} muted style={{ width: "100%", height: "100%", objectFit: "cover", filter: "contrast(1.08) saturate(1.1)" }} />
  </AbsoluteFill>
);

const LogoBug: React.FC<{ v: number; at: number }> = ({ v, at }) => {
  const s = spr(v, at, 11);
  if (s <= 0) return null;
  return (
    <div style={{ position: "absolute", top: 1000, left: 0, right: 0, display: "flex", justifyContent: "center", transform: `scale(${s})` }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          padding: "8px 28px 8px 12px",
          borderRadius: 60,
          background: "rgba(10,10,12,0.75)",
          border: `3px solid ${GOLD}`,
        }}
      >
        <Img src={staticFile("brand/logo.png")} style={{ width: 62, height: 68 }} />
        <div style={{ fontFamily: POP, fontWeight: 900, fontSize: 40, color: GOLD, letterSpacing: 5 }}>TOP GRILLS</div>
      </div>
    </div>
  );
};

const SpecChip: React.FC<{ v: number; at: number; text: string }> = ({ v, at, text }) => {
  const s = spr(v, at, 13);
  if (s <= 0) return null;
  return (
    <div style={{ position: "absolute", top: 330, left: 0, right: 0, display: "flex", justifyContent: "center", transform: `scale(${s})` }}>
      <div style={{ background: GOLD, color: "#111", fontFamily: POP, fontWeight: 900, fontSize: 52, padding: "10px 36px", borderRadius: 50, boxShadow: "0 10px 30px rgba(0,0,0,0.5)" }}>{text}</div>
    </div>
  );
};

// ---------- scenes (v = voice time) ----------
type SP = { v: number };

const HookIron: React.FC<SP> = ({ v }) => {
  const stamp = spr(v, 1.28, 9);
  const sx = shake(v, 1.3, 16);
  return (
    <AbsoluteFill style={{ transform: `translateX(${sx}px)` }}>
      <PhotoCard f="iron.jpg" z={1 + 0.08 * lin(v, -0.3, 2.5)} top={400} filter="saturate(0.75) contrast(1.06)" />
      {stamp > 0 && (
        <div
          style={{
            position: "absolute",
            top: 120 + 400,
            left: 0,
            right: 0,
            textAlign: "center",
            fontFamily: ANTON,
            fontSize: 200,
            color: RED,
            transform: `scale(${2.2 - 1.2 * stamp}) rotate(-8deg)`,
            opacity: Math.min(1, stamp * 2),
            textShadow: "0 8px 0 #000",
            WebkitTextStroke: "5px #fff",
          }}
        >
          JAIL?
        </div>
      )}
    </AbsoluteFill>
  );
};

// quick punch-ins on the iron photo (same card, different crops = fast cuts)
const IronCrop: React.FC<SP & { z: number; px: number; py: number; s: number; dark?: boolean }> = ({ v, z, px, py, s, dark }) => {
  const d = dark ? lin(v, s, s + 1.6) : 0;
  const sx = dark ? shake(v, 8.92, 20) : 0;
  return (
    <AbsoluteFill style={{ transform: `translateX(${sx}px)` }}>
      <PhotoCard f="iron.jpg" z={z + 0.08 * lin(v, s, s + 2)} px={px} py={py} top={400} filter={`saturate(${0.55 - 0.4 * d}) brightness(${1 - 0.3 * d}) contrast(1.12)`} />
    </AbsoluteFill>
  );
};

const Reveal: React.FC<SP> = ({ v }) => {
  const wipe = ramp(v, 10.55, 11.55);
  const z = 1.06 - 0.06 * lin(v, 10.5, 13.7);
  return (
    <AbsoluteFill>
      <PhotoCard f="ss316.jpg" z={z} top={400} filter="saturate(1.1)" />
      <AbsoluteFill style={{ clipPath: `inset(0 0 0 ${wipe * 100}%)` }}>
        <PhotoCard f="iron.jpg" z={z} top={400} filter="saturate(0.4) brightness(0.75)" />
      </AbsoluteFill>
      {wipe > 0 && wipe < 1 && (
        <div
          style={{
            position: "absolute",
            top: 380,
            height: 640,
            left: wipe * 1080 - 5,
            width: 10,
            background: `linear-gradient(180deg, transparent, ${GOLD}, #fff, ${GOLD}, transparent)`,
            boxShadow: `0 0 50px 16px ${GOLD}aa`,
          }}
        />
      )}
    </AbsoluteFill>
  );
};

const Counter: React.FC<SP> = ({ v }) => {
  const n = Math.round(interpolate(v, [26.1, 27.05], [0, 430], { ...clamp, easing: Easing.out(Easing.cubic) }));
  const done = v >= 27.05;
  const s = spr(v, 25.5, 12);
  const hit = pulse(v, 27.05, 0.4);
  return (
    <div style={{ position: "absolute", top: 330, left: 0, right: 0, textAlign: "center", transform: `scale(${(0.6 + 0.4 * s) * (1 + 0.1 * hit)})`, opacity: s }}>
      <div style={{ display: "inline-block", padding: "10px 40px 16px", borderRadius: 32, background: "rgba(10,10,12,0.75)", border: `3px solid ${done ? GOLD : "#ffffff55"}` }}>
        <div style={{ fontFamily: ANTON, fontSize: 150, lineHeight: 1, color: done ? GOLD : "#fff" }}>
          {n}
          {done ? "+" : ""}
          <span style={{ fontSize: 80, marginLeft: 10 }}>KG</span>
        </div>
        <div style={{ fontFamily: POP, fontWeight: 800, fontSize: 30, color: "#fff", letterSpacing: 3 }}>HAR EK LINE KI TAAKAT</div>
      </div>
    </div>
  );
};

const WarrantySeal: React.FC<SP> = ({ v }) => {
  const s = spr(v, 38.55, 9);
  if (s <= 0) return null;
  return (
    <div
      style={{
        position: "absolute",
        top: 330,
        left: 540 - 170,
        width: 340,
        height: 340,
        borderRadius: "50%",
        background: `radial-gradient(circle at 35% 30%, #FFE7B0, ${GOLD} 55%, #9A7432)`,
        border: "8px solid #fff",
        boxShadow: "0 20px 60px rgba(0,0,0,0.6)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        transform: `scale(${s}) rotate(${(1 - s) * -160 - 6}deg)`,
        color: "#1a1206",
      }}
    >
      <div style={{ fontFamily: ANTON, fontSize: 160, lineHeight: 0.95 }}>7</div>
      <div style={{ fontFamily: POP, fontWeight: 900, fontSize: 38, letterSpacing: 3 }}>SAAL KI</div>
      <div style={{ fontFamily: POP, fontWeight: 800, fontSize: 32, letterSpacing: 2 }}>WARRANTY</div>
    </div>
  );
};

// two full-width cards stacked: PINJRA (iron) on top, VIEW (SS 316) below
const Split: React.FC<SP> = ({ v }) => {
  const a = spr(v, 41.62, 10);
  const b = spr(v, 42.6, 10);
  const dim = ramp(v, 42.6, 42.9);
  const inA = spr(v, 40.9, 14);
  const inB = spr(v, 41.2, 14);
  const label = (txt: React.ReactNode, s: number, color: string, top: number, o = 1) => (
    <div style={{ position: "absolute", top, left: 0, right: 0, textAlign: "center", fontFamily: ANTON, fontSize: 120, color, transform: `scale(${s})`, opacity: o, textShadow: "0 6px 0 rgba(0,0,0,0.75), 0 0 30px rgba(0,0,0,0.6)" }}>
      {txt}
    </div>
  );
  return (
    <AbsoluteFill style={{ background: "#0b0b0d" }}>
      <div style={{ position: "absolute", inset: 0, transform: `translateY(${(1 - inA) * -300}px)`, opacity: 1 - 0.45 * dim }}>
        <PhotoCard f="iron.jpg" top={300} bg={false} filter="saturate(0.35) brightness(0.8)" />
        {label(<>PINJRA <span style={{ color: RED }}>✗</span></>, a, "#fff", 300 + 220, 1)}
      </div>
      <div style={{ position: "absolute", inset: 0, transform: `translateY(${(1 - inB) * 400}px) scale(${1 + 0.04 * dim})` }}>
        <PhotoCard f="ss316.jpg" top={960} bg={false} height={603} filter="saturate(1.15)" />
        {label(<>VIEW <span style={{ color: "#fff" }}>✓</span></>, b, GOLD, 960 + 220)}
      </div>
    </AbsoluteFill>
  );
};

const Cta: React.FC<SP> = ({ v }) => {
  const logo = spr(v, 44.15, 11);
  const chip = spr(v, 44.3, 12);
  const url = spr(v, 47.6, 10);
  const under = ramp(v, 48.0, 48.8);
  const phone = spr(v, 45.8, 12);
  return (
    <AbsoluteFill>
      <Img src={img("ss316.jpg")} style={{ position: "absolute", height: 1920, left: "50%", transform: "translateX(-50%) scale(1.1)", filter: "blur(10px) brightness(0.4)" }} />
      <AbsoluteFill style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 300, fontFamily: POP }}>
        <Img src={staticFile("brand/logo.png")} style={{ width: 230, height: 253, transform: `scale(${logo})`, filter: "drop-shadow(0 0 30px rgba(227,184,97,0.6))" }} />
        <div style={{ marginTop: 10, fontWeight: 900, fontSize: 70, letterSpacing: 10, color: GOLD, opacity: logo }}>TOP GRILLS</div>
        <div style={{ marginTop: 30, background: GOLD, color: "#111", fontWeight: 900, fontSize: 56, padding: "14px 44px", borderRadius: 60, transform: `scale(${chip})` }}>FREE SITE VISIT</div>
        <div style={{ marginTop: 40, display: "flex", alignItems: "center", gap: 20, opacity: phone, transform: `translateY(${(1 - phone) * 30}px)` }}>
          <svg width="64" height="64" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="12" fill="#25D366" />
            <path d="M8.1 10.9a8.6 8.6 0 0 0 5 5l1.6-1.6a.8.8 0 0 1 .8-.2 6.4 6.4 0 0 0 2 .3.8.8 0 0 1 .8.8v2.5a.8.8 0 0 1-.8.8A12.3 12.3 0 0 1 5.5 6.3a.8.8 0 0 1 .8-.8h2.6a.8.8 0 0 1 .8.8c0 .7.1 1.4.3 2a.8.8 0 0 1-.2.8z" fill="#fff" />
          </svg>
          <span style={{ color: "#fff", fontWeight: 800, fontSize: 64 }}>+91 74879 70605</span>
        </div>
        <div style={{ marginTop: 6, color: "#ddd", fontWeight: 700, fontSize: 32, letterSpacing: 5, opacity: phone }}>CALL / WHATSAPP</div>
        <div style={{ marginTop: 36, transform: `scale(${url})`, opacity: Math.min(1, url * 1.5), textAlign: "center" }}>
          <span style={{ color: "#fff", fontWeight: 900, fontSize: 104 }}>
            topgrills<span style={{ color: GOLD }}>.in</span>
          </span>
          <div style={{ margin: "0 auto", height: 9, width: 560 * under, background: GOLD, borderRadius: 5 }} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// Shot list. Real footage (no red-kurta presenter): 6614 checked-shirt team member explaining among cable rolls,
// 6596 cable-roll pyramid, 6620/6615 white-shirt team member with spec sheet / inspecting rolls, 6638 material,
// 6585 track profile, 6599 walking the warehouse, 6629 material boxes.
type Shot = { s: number; e: number; C: React.FC<SP>; video?: boolean };
const V = (id: string, at: number, s: number, e: number, z?: number): Shot => ({
  s,
  e,
  video: true,
  C: ({ v }) => <Footage id={id} at={at} s={s} dur={e - s} v={v} z={z} />,
});
const SHOTS: Shot[] = [
  { s: -1, e: 2.55, C: HookIron },
  { s: 2.55, e: 4.45, C: ({ v }) => <IronCrop v={v} z={1.5} px={0.15} py={0.5} s={2.55} /> },
  { s: 4.45, e: 5.7, C: ({ v }) => <IronCrop v={v} z={2.1} px={0.5} py={0.3} s={4.45} /> },
  { s: 5.7, e: 7.45, C: ({ v }) => <IronCrop v={v} z={1.7} px={0.6} py={0.45} s={5.7} /> },
  { s: 7.45, e: 10.5, C: ({ v }) => <IronCrop v={v} z={2.4} px={0.55} py={0.4} s={7.45} dark /> },
  { s: 10.5, e: 13.7, C: Reveal },
  V("6614", 0.3, 13.7, 15.8),
  { s: 15.8, e: 17.6, C: ({ v }) => <PhotoCard f="ss316.jpg" z={1.25 - 0.25 * ramp(v, 15.8, 17.3)} top={400} filter={`saturate(1.15) brightness(${1 + 0.25 * pulse(v, 16.92, 0.4)})`} /> },
  V("6596", 8.0, 17.6, 19.7),
  V("6620", 3.0, 19.7, 21.1, 1.08),
  V("6638", 3.6, 21.1, 22.8),
  V("6615", 0.5, 22.8, 24.4),
  V("6596", 17.0, 24.4, 25.4),
  V("6585", 5.0, 25.4, 28.9, 1.08),
  V("6614", 3.2, 28.9, 31.0),
  { s: 31.0, e: 33.0, C: ({ v }) => <PhotoCard f="ss316.jpg" z={1.0 + 0.12 * lin(v, 31, 33)} px={0.7} top={400} filter="saturate(1.15)" /> },
  V("6629", 0.5, 33.0, 34.9),
  V("6599", 3.8, 34.9, 37.4),
  V("6596", 12.0, 37.4, 39.2),
  V("6620", 8.5, 39.2, 40.9, 1.08),
  { s: 40.9, e: 44.1, C: Split },
  { s: 44.1, e: 999, C: Cta },
];

// ---------- sound: only the big moments ----------
type Sfx = { f: string; at: number; vol: number };
const SFX: Sfx[] = [
  ["impact", 1.28, 0.5],
  ["boom", 8.9, 0.4],
  ["riser", 8.9, 0.25],
  ["impact", 10.55, 0.5],
  ["sweep", 10.6, 0.35],
  ["impact", 27.05, 0.45],
  ["bell", 38.55, 0.35],
  ["boom", 41.62, 0.4],
  ["impact", 42.6, 0.4],
  ["bell", 47.6, 0.35],
].map(([f, v, vol]) => ({ f: f as string, at: (v as number) + LEAD, vol: vol as number }));

// motivating.mp3 drop is at 12.107 s: land it on the reveal (v 10.55)
const MUSIC_START = 12.107 - (10.55 + LEAD);

export const TopGrillsHinglish: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const v = t - LEAD;
  const total = TOP_GRILLS_HINGLISH_FRAMES / FPS;
  const flash = Math.max(pulse(v, 10.55, 0.35), pulse(v, 44.1, 0.3) * 0.5);
  const musicVol = (f: number) => {
    const s = f / FPS;
    const sv = s - LEAD;
    const bed = sv < 10.5 ? 0.2 : 0.26;
    const outro = interpolate(sv, [VO_END, VO_END + 0.6], [0, 0.3], clamp);
    const fade = interpolate(s, [total - 1.2, total], [1, 0], clamp);
    return (bed + outro) * fade;
  };

  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <Audio src={staticFile(`reels/${SLUG}/music.mp3`)} startFrom={Math.round(MUSIC_START * FPS)} volume={musicVol} />
      <Sequence from={Math.round(LEAD * FPS)}>
        <Audio src={staticFile(`reels/${SLUG}/voice.mp3`)} />
      </Sequence>
      {SFX.map((s, i) => (
        <Sequence key={i} from={Math.round(s.at * FPS)} durationInFrames={FPS * 4}>
          <Audio src={staticFile(`reels/${SLUG}/${s.f}.mp3`)} volume={s.vol} />
        </Sequence>
      ))}

      {SHOTS.map((sc, i) => {
        if (v < sc.s || v >= sc.e + 0.12) return null;
        // hard cut with a short zoom-settle (fast-reel feel); 0.12 s overlap hides decode gaps
        const p = i === 0 ? 1 : ramp(v, sc.s, sc.s + 0.15);
        const body = <sc.C v={v} />;
        return (
          <AbsoluteFill key={i} style={{ transform: `scale(${1.07 - 0.07 * p})` }}>
            {sc.video ? (
              <Sequence from={Math.round((sc.s + LEAD) * FPS)} layout="none">
                {body}
              </Sequence>
            ) : (
              body
            )}
          </AbsoluteFill>
        );
      })}

      {/* readability: light darkening behind the top labels and the caption band */}
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 20%, rgba(0,0,0,0) 52%, rgba(0,0,0,0.38) 62%, rgba(0,0,0,0) 72%)" }} />

      {v >= 11.35 && v < 13.7 && <LogoBug v={v} at={11.38} />}
      {v >= 18.6 && v < 22.8 && <SpecChip v={v} at={18.66} text="SS 316 • 2.5 mm" />}
      {v >= 25.4 && v < 28.9 && <Counter v={v} />}
      {v >= 37.4 && v < 40.9 && <WarrantySeal v={v} />}

      <Captions v={v} />
      <AbsoluteFill style={{ background: "#fff", opacity: flash * 0.8 }} />
    </AbsoluteFill>
  );
};
