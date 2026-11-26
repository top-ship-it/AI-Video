import React from "react";
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  interpolate,
  random,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadFont as loadVT } from "@remotion/google-fonts/VT323";
import { ANTON, HYPE, POPPINS } from "./Hype";

// v2 effects for trend-style edits over real footage.
export const VT = loadVT("normal", { weights: ["400"], subsets: ["latin"] }).fontFamily;
export { ANTON, HYPE, POPPINS };

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export type Enter = "cut" | "whipL" | "whipR" | "zoom" | "glitch";

// ---------- footage shot with transition-in / out ----------
export const FxShot: React.FC<{
  src: string;
  startFrom: number; // seconds
  dur: number; // frames on screen
  rate?: number;
  zoom?: [number, number];
  enter?: Enter;
  exit?: "whipL" | "whipR" | "none";
  rgb?: number; // constant RGB split px (e.g. VHS look)
}> = ({ src, startFrom, dur, rate = 1, zoom = [1.06, 1.0], enter = "cut", exit = "none", rgb = 0 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const id = React.useMemo(() => `fx${Math.round(random(src + startFrom + dur) * 1e9)}`, [src, startFrom, dur]);
  const e = interpolate(frame, [0, 6], [1, 0], clamp); // 1 at cut, 0 after 6 frames
  const easeE = e * e;
  const x = interpolate(frame, [dur - 4, dur], [0, 1], clamp); // exit progress
  let tx = 0;
  let blurX = 0;
  let blurAll = 0;
  let scale = interpolate(frame, [0, dur], zoom);
  let split = rgb;
  if (enter === "whipL" || enter === "whipR") {
    tx += (enter === "whipL" ? 1 : -1) * easeE * 45; // %
    blurX += easeE * 60;
  }
  if (enter === "zoom") {
    scale *= 1 + easeE * 0.6;
    blurAll += easeE * 16;
  }
  if (enter === "glitch" && frame < 8) {
    split += 26 * (1 - frame / 8);
    tx += (random(`gx${frame}${id}`) - 0.5) * 6;
  }
  if (exit !== "none") {
    tx += (exit === "whipL" ? -1 : 1) * x * x * 45;
    blurX += x * x * 60;
  }
  const filterParts: string[] = [];
  if (blurX > 0.5 || split > 0.5) filterParts.push(`url(#${id})`);
  if (blurAll > 0.3) filterParts.push(`blur(${blurAll}px)`);
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: HYPE.black }}>
      <svg width={0} height={0} style={{ position: "absolute" }}>
        <filter id={id} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation={`${blurX} 0`} result="b" />
          <feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
          <feOffset in="r" dx={split} result="r2" />
          <feColorMatrix in="b" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g" />
          <feColorMatrix in="b" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="bl" />
          <feOffset in="bl" dx={-split} result="b2" />
          <feBlend in="r2" in2="g" mode="screen" result="rg" />
          <feBlend in="rg" in2="b2" mode="screen" />
        </filter>
      </svg>
      <div
        style={{
          width: "100%",
          height: "100%",
          transform: `translateX(${tx}%) scale(${scale})`,
          filter: filterParts.join(" ") || undefined,
        }}
      >
        <OffthreadVideo
          src={staticFile(src)}
          startFrom={Math.round(startFrom * fps)}
          playbackRate={rate}
          muted
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </div>
    </AbsoluteFill>
  );
};

// ---------- global camera feel ----------
// Wraps footage: beat pulse on every beat after `fromFrame`, decaying shake on impacts.
export const Pulse: React.FC<{
  beatFrames: number;
  fromFrame: number;
  toFrame: number;
  impacts: number[]; // frames
  children: React.ReactNode;
}> = ({ beatFrames, fromFrame, toFrame, impacts, children }) => {
  const frame = useCurrentFrame();
  let s = 1;
  if (frame >= fromFrame && frame < toFrame) {
    const since = (frame - fromFrame) % beatFrames;
    s += 0.028 * Math.exp(-since / 3.5);
  }
  let sx = 0;
  let sy = 0;
  for (const f of impacts) {
    const d = frame - f;
    if (d >= 0 && d < 14) {
      const a = 22 * Math.exp(-d / 4);
      sx += (random(`sx${frame}`) - 0.5) * a;
      sy += (random(`sy${frame}`) - 0.5) * a;
    }
  }
  return (
    <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px) scale(${s})` }}>{children}</AbsoluteFill>
  );
};

// Teal/orange grade over footage
export const GradeV2: React.FC = () => (
  <>
    <AbsoluteFill
      style={{
        background: "linear-gradient(180deg, rgba(0,90,110,0.20) 0%, rgba(0,0,0,0) 45%, rgba(255,120,40,0.16) 100%)",
        mixBlendMode: "soft-light",
      }}
    />
    <AbsoluteFill
      style={{ background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 60%, rgba(0,0,0,0.25) 100%)" }}
    />
  </>
);

export const FlashAt: React.FC<{ frames: number[]; len?: number; strength?: number }> = ({
  frames,
  len = 5,
  strength = 0.7,
}) => {
  const frame = useCurrentFrame();
  let o = 0;
  for (const f of frames) {
    const d = frame - f;
    if (d >= 0 && d < len) o = Math.max(o, strength * (1 - d / len));
  }
  return <AbsoluteFill style={{ background: "#fff", opacity: o }} />;
};

// Warm light leak sweeping across on chosen frames
export const LightLeaks: React.FC<{ frames: number[]; len?: number }> = ({ frames, len = 18 }) => {
  const frame = useCurrentFrame();
  return (
    <>
      {frames.map((f, i) => {
        const d = frame - f;
        if (d < 0 || d >= len) return null;
        const p = d / len;
        const o = Math.sin(p * Math.PI) * 0.85;
        const x = interpolate(p, [0, 1], [-30, 110]);
        return (
          <AbsoluteFill
            key={i}
            style={{
              mixBlendMode: "screen",
              opacity: o,
              background: `radial-gradient(circle at ${x}% ${30 + i * 13 % 50}%, rgba(255,170,60,0.95) 0%, rgba(255,60,90,0.55) 22%, rgba(0,0,0,0) 55%)`,
            }}
          />
        );
      })}
    </>
  );
};

// ---------- VHS rewind look ----------
export const VHSOverlay: React.FC<{ label?: string; stamp?: string }> = ({ label = "◀◀ REWIND", stamp = "SHOOT DAY" }) => {
  const frame = useCurrentFrame();
  const barY = (frame * 53) % 1920;
  const on = Math.floor(frame / 6) % 2 === 0;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill
        style={{
          backgroundImage: "repeating-linear-gradient(0deg, rgba(0,0,0,0.28) 0px, rgba(0,0,0,0.28) 2px, rgba(0,0,0,0) 2px, rgba(0,0,0,0) 5px)",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: barY,
          height: 90,
          background: "linear-gradient(180deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.35) 50%, rgba(255,255,255,0) 100%)",
          mixBlendMode: "overlay",
        }}
      />
      <AbsoluteFill style={{ background: "rgba(40,0,80,0.18)", mixBlendMode: "color" }} />
      <div
        style={{
          position: "absolute",
          top: 300,
          left: 80,
          fontFamily: VT,
          fontSize: 110,
          color: "#fff",
          textShadow: "4px 0 0 rgba(255,0,60,0.8), -4px 0 0 rgba(0,200,255,0.8)",
          opacity: on ? 1 : 0.35,
        }}
      >
        {label}
      </div>
      <div
        style={{
          position: "absolute",
          bottom: 700,
          left: 80,
          fontFamily: VT,
          fontSize: 64,
          color: "#fff",
          textShadow: "3px 0 0 rgba(255,0,60,0.8), -3px 0 0 rgba(0,200,255,0.8)",
        }}
      >
        {stamp}
      </div>
    </AbsoluteFill>
  );
};

// Rapid backwards snapshots across clips (each 2 frames)
export const RewindMontage: React.FC<{ snaps: { src: string; t: number }[]; step?: number }> = ({ snaps, step = 2 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const i = Math.min(snaps.length - 1, Math.floor(frame / step));
  const s = snaps[i];
  const local = frame - i * step;
  const jitterY = (random(`rw${i}`) - 0.5) * 40;
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: HYPE.black }}>
      <div style={{ width: "100%", height: "100%", transform: `translateY(${jitterY}px) scale(1.08)`, filter: "saturate(0.6) contrast(1.2)" }}>
        <OffthreadVideo
          key={i}
          src={staticFile(s.src)}
          startFrom={Math.max(0, Math.round(s.t * fps) - local)}
          muted
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </div>
    </AbsoluteFill>
  );
};

// ---------- freeze-frame crew intro (polaroid) ----------
export const FreezeIntro: React.FC<{ img: string; label: string; sub: string; tilt?: number }> = ({
  img,
  label,
  sub,
  tilt = -4,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const shrink = spring({ frame: frame - 2, fps, config: { damping: 13, mass: 0.6 } });
  const lab = spring({ frame: frame - 5, fps, config: { damping: 10, mass: 0.5 } });
  const scale = interpolate(shrink, [0, 1], [1, 0.74]);
  const rot = interpolate(shrink, [0, 1], [0, tilt]);
  return (
    <AbsoluteFill style={{ background: HYPE.black }}>
      <Img
        src={staticFile(img)}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: "blur(22px) brightness(0.45) saturate(0.6)", transform: "scale(1.15)" }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: `translateY(${interpolate(shrink, [0, 1], [0, -40])}px) scale(${scale}) rotate(${rot}deg)`,
          transformOrigin: "50% 45%",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "#fff",
            padding: `${interpolate(shrink, [0, 1], [0, 22])}px`,
            boxShadow: `0 30px 60px rgba(0,0,0,${0.6 * shrink})`,
            boxSizing: "border-box",
          }}
        >
          <Img src={staticFile(img)} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 1180,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 10,
          transform: `scale(${interpolate(lab, [0, 1], [1.8, 1])}) rotate(${-tilt / 2}deg)`,
          opacity: Math.min(1, lab * 2),
        }}
      >
        <div
          style={{
            fontFamily: ANTON,
            fontSize: 118,
            lineHeight: 1,
            color: HYPE.black,
            background: HYPE.yellow,
            padding: "6px 34px",
            borderRadius: 14,
            boxShadow: `0 12px 0 ${HYPE.black}`,
            whiteSpace: "nowrap",
          }}
        >
          {label}
        </div>
        <div style={{ fontFamily: POPPINS, fontWeight: 700, fontSize: 40, color: "#fff", background: "rgba(11,11,15,0.85)", padding: "6px 22px", borderRadius: 12, marginTop: 8 }}>
          {sub}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// Freeze frame for the hook: desaturated, slow zoom, red record-scratch tint
export const HookFreeze: React.FC<{ img: string }> = ({ img }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Img
        src={staticFile(img)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${1.08 + frame * 0.004})`,
          filter: "grayscale(0.85) contrast(1.25)",
        }}
      />
    </AbsoluteFill>
  );
};

// ---------- text ----------
// Letters drop in one by one; highlighted words get a yellow bar that wipes in behind them.
export const LetterSlam: React.FC<{
  lines: { text: string; hl?: boolean; red?: boolean }[];
  size?: number;
  top: number;
  rotate?: number;
  stagger?: number; // frames per letter
}> = ({ lines, size = 160, top, rotate = -3, stagger = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  let k = 0;
  return (
    <div
      style={{
        position: "absolute",
        left: 50,
        right: 50,
        top,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
        transform: `rotate(${rotate}deg)`,
        fontFamily: ANTON,
        fontSize: size,
        lineHeight: 1.04,
        textTransform: "uppercase",
      }}
    >
      {lines.map((ln, li) => {
        const start = k * stagger;
        const chars = [...ln.text];
        const node = (
          <div key={li} style={{ position: "relative", padding: ln.hl ? "0 22px" : 0, whiteSpace: "nowrap" }}>
            {ln.hl && (
              <div
                style={{
                  position: "absolute",
                  inset: "6% 0 2% 0",
                  background: HYPE.yellow,
                  borderRadius: 12,
                  boxShadow: `0 12px 0 ${HYPE.black}`,
                  transformOrigin: "left center",
                  transform: `scaleX(${interpolate(frame, [start, start + 7], [0, 1], clamp)})`,
                }}
              />
            )}
            {chars.map((c, ci) => {
              const f = frame - (start + ci * stagger);
              const s = spring({ frame: f, fps, config: { damping: 9, mass: 0.45, stiffness: 220 } });
              if (f < 0) return <span key={ci} style={{ opacity: 0 }}>{c}</span>;
              const r = (random(`r${li}${ci}`) - 0.5) * 40;
              return (
                <span
                  key={ci}
                  style={{
                    position: "relative",
                    display: "inline-block",
                    transform: `translateY(${interpolate(s, [0, 1], [-120, 0])}px) rotate(${interpolate(s, [0, 1], [r, 0])}deg)`,
                    opacity: Math.min(1, s * 2),
                    color: ln.hl ? HYPE.black : ln.red ? HYPE.red : HYPE.white,
                    WebkitTextStroke: ln.hl ? "0px" : `6px ${HYPE.black}`,
                    paintOrder: "stroke fill",
                    textShadow: ln.hl ? "none" : "0 10px 0 rgba(0,0,0,0.5)",
                  }}
                >
                  {c === " " ? " " : c}
                </span>
              );
            })}
          </div>
        );
        k += chars.length + 2;
        return node;
      })}
    </div>
  );
};

// Typewriter subtitle in a dark pill with blinking cursor
export const TypeSub: React.FC<{ text: string; top: number; cps?: number; delay?: number }> = ({
  text,
  top,
  cps = 38,
  delay = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = frame - delay;
  if (f < 0) return null;
  const chars = [...text];
  const n = Math.min(chars.length, Math.floor((f / fps) * cps));
  const cursor = Math.floor(f / 8) % 2 === 0;
  return (
    <div style={{ position: "absolute", top, left: 60, right: 60, display: "flex", justifyContent: "center" }}>
      <div
        style={{
          background: "rgba(11,11,15,0.85)",
          color: "#fff",
          fontFamily: POPPINS,
          fontWeight: 700,
          fontSize: 46,
          padding: "14px 30px",
          borderRadius: 18,
          border: `3px solid ${HYPE.yellow}`,
          whiteSpace: "nowrap",
        }}
      >
        {chars.slice(0, n).join("")}
        <span style={{ opacity: cursor ? 1 : 0, color: HYPE.yellow }}>|</span>
      </div>
    </div>
  );
};

// Small rotated tag that pops
export const PopTag: React.FC<{ text: string; top: number; bg?: string; color?: string; rotate?: number }> = ({
  text,
  top,
  bg = HYPE.red,
  color = "#fff",
  rotate = -3,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 9, mass: 0.5 } });
  return (
    <div style={{ position: "absolute", top, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
      <div
        style={{
          transform: `scale(${s}) rotate(${rotate}deg)`,
          background: bg,
          color,
          fontFamily: POPPINS,
          fontWeight: 800,
          fontSize: 48,
          letterSpacing: 3,
          padding: "10px 30px",
          borderRadius: 14,
          boxShadow: `0 8px 0 ${HYPE.black}`,
          whiteSpace: "nowrap",
        }}
      >
        {text}
      </div>
    </div>
  );
};

// Emoji sticker that bounces in and keeps wobbling
export const Sticker: React.FC<{ emoji: string; x: number; y: number; size?: number; delay?: number }> = ({
  emoji,
  x,
  y,
  size = 150,
  delay = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - delay, fps, config: { damping: 7, mass: 0.6 } });
  if (frame < delay) return null;
  const wob = Math.sin((frame - delay) / 4) * 10;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        fontSize: size,
        lineHeight: 1,
        transform: `scale(${s}) rotate(${wob}deg)`,
        filter: "drop-shadow(0 10px 0 rgba(0,0,0,0.45))",
      }}
    >
      {emoji}
    </div>
  );
};

// Cinematic letterbox bars sliding in/out between frames a..b (absolute frames)
export const Letterbox: React.FC<{ from: number; to: number; h?: number }> = ({ from, to, h = 210 }) => {
  const frame = useCurrentFrame();
  const p = Math.min(interpolate(frame, [from, from + 8], [0, 1], clamp), interpolate(frame, [to - 8, to], [1, 0], clamp));
  if (p <= 0) return null;
  return (
    <>
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: h * p, background: "#000" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: h * p, background: "#000" }} />
    </>
  );
};

// Story progress bar (steps light up as they're reached)
export const Progress: React.FC<{ steps: string[]; marks: number[]; top?: number }> = ({ steps, marks, top = 236 }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ position: "absolute", top, left: 70, right: 70, display: "flex", gap: 10 }}>
      {steps.map((s, i) => {
        const a = marks[i];
        const b = marks[i + 1] ?? marks[i] + 60;
        const fill = interpolate(frame, [a, b], [0, 1], clamp);
        const active = frame >= a;
        return (
          <div key={s} style={{ flex: 1 }}>
            <div style={{ height: 10, borderRadius: 5, background: "rgba(255,255,255,0.3)", overflow: "hidden" }}>
              <div style={{ width: `${fill * 100}%`, height: "100%", background: HYPE.yellow }} />
            </div>
            <div
              style={{
                marginTop: 8,
                fontFamily: POPPINS,
                fontWeight: 800,
                fontSize: 24,
                letterSpacing: 2,
                textAlign: "center",
                color: active ? HYPE.yellow : "rgba(255,255,255,0.55)",
                textShadow: "0 2px 6px rgba(0,0,0,0.7)",
              }}
            >
              {s}
            </div>
          </div>
        );
      })}
    </div>
  );
};

// Big OSD label like a camera/VCR screen (e.g. "▶▶ 2X")
export const OSD: React.FC<{ text: string; top?: number }> = ({ text, top = 1080 }) => {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        position: "absolute",
        right: 80,
        top,
        fontFamily: VT,
        fontSize: 90,
        color: "#fff",
        opacity: Math.floor(frame / 8) % 2 === 0 ? 1 : 0.5,
        textShadow: "3px 0 0 rgba(255,0,60,0.8), -3px 0 0 rgba(0,200,255,0.8)",
      }}
    >
      {text}
    </div>
  );
};
