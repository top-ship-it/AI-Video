import React from "react";
import {
  AbsoluteFill,
  OffthreadVideo,
  interpolate,
  random,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadFont as loadAnton } from "@remotion/google-fonts/Anton";
import { loadFont as loadPoppins } from "@remotion/google-fonts/Poppins";

// Building blocks for fast, trend-style BTS montages over real footage:
// punch-in clips, white flashes, REC viewfinder, grain, kinetic text, tags.

export const ANTON = loadAnton("normal", { weights: ["400"], subsets: ["latin"] }).fontFamily;
export const POPPINS = loadPoppins("normal", { weights: ["600", "800"], subsets: ["latin"] }).fontFamily;

export const HYPE = {
  yellow: "#FFE14D",
  red: "#FF3B3B",
  white: "#FFFFFF",
  black: "#0B0B0F",
} as const;

// One footage shot: covers the frame, punch-in zoom + slight drift, optional shake.
export const Shot: React.FC<{
  src: string;
  startFrom: number; // seconds into the proxy clip
  dur: number; // frames this shot is on screen
  zoom?: [number, number];
  drift?: [number, number]; // px x,y over the shot
  rate?: number;
  shake?: number;
  rotate?: boolean; // proxy was filmed sideways: not used, kept for completeness
}> = ({ src, startFrom, dur, zoom = [1.12, 1.0], drift = [0, 0], rate = 1, shake = 0 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // punch-in: fast ease from zoom[0] toward zoom[1] in the first 8 frames, then slow push
  const punch = spring({ frame, fps, config: { damping: 18, mass: 0.5 } });
  const z = interpolate(punch, [0, 1], [zoom[0] + 0.12, zoom[0]]) + ((zoom[1] - zoom[0]) * frame) / dur;
  const sx = shake ? (random(`x${frame}`) - 0.5) * shake : 0;
  const sy = shake ? (random(`y${frame}`) - 0.5) * shake : 0;
  const dx = (drift[0] * frame) / dur + sx;
  const dy = (drift[1] * frame) / dur + sy;
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: HYPE.black }}>
      <OffthreadVideo
        src={staticFile(src)}
        startFrom={Math.round(startFrom * fps)}
        playbackRate={rate}
        muted
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `translate(${dx}px, ${dy}px) scale(${z})`,
        }}
      />
    </AbsoluteFill>
  );
};

// White flash on a cut (first few frames)
export const Flash: React.FC<{ frames?: number; strength?: number }> = ({ frames = 4, strength = 0.55 }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, frames], [strength, 0], { extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ background: "#fff", opacity: o, pointerEvents: "none" }} />;
};

// Contrast/warmth grade + vignette + animated grain
export const Grade: React.FC = () => {
  const frame = useCurrentFrame();
  const seed = Math.floor(frame / 2);
  return (
    <>
      <AbsoluteFill
        style={{
          background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)",
        }}
      />
      <AbsoluteFill style={{ opacity: 0.09, mixBlendMode: "overlay" }}>
        <svg width="100%" height="100%">
          <filter id={`g${seed}`}>
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={seed} />
          </filter>
          <rect width="100%" height="100%" filter={`url(#g${seed})`} />
        </svg>
      </AbsoluteFill>
    </>
  );
};

// Camera viewfinder: corner brackets, blinking REC + running timecode, battery
export const Viewfinder: React.FC<{ startTc?: number }> = ({ startTc = 4 * 3600 + 12 * 60 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const total = startTc + frame / fps;
  const hh = String(Math.floor(total / 3600)).padStart(2, "0");
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const ss = String(Math.floor(total % 60)).padStart(2, "0");
  const ff = String(frame % fps).padStart(2, "0");
  const on = Math.floor(frame / 15) % 2 === 0;
  const c = 70;
  const br = (s: React.CSSProperties) => (
    <div style={{ position: "absolute", width: c, height: c, borderColor: "rgba(255,255,255,0.9)", borderStyle: "solid", borderWidth: 0, ...s }} />
  );
  return (
    <AbsoluteFill style={{ pointerEvents: "none", fontFamily: POPPINS }}>
      {br({ left: 48, top: 230, borderLeftWidth: 6, borderTopWidth: 6 })}
      {br({ right: 48, top: 230, borderRightWidth: 6, borderTopWidth: 6 })}
      {br({ left: 48, bottom: 560, borderLeftWidth: 6, borderBottomWidth: 6 })}
      {br({ right: 48, bottom: 560, borderRightWidth: 6, borderBottomWidth: 6 })}
      <div
        style={{
          position: "absolute",
          top: 150,
          left: 60,
          display: "flex",
          alignItems: "center",
          gap: 14,
          color: "#fff",
          fontSize: 38,
          fontWeight: 800,
          textShadow: "0 2px 8px rgba(0,0,0,0.6)",
        }}
      >
        <div style={{ width: 30, height: 30, borderRadius: 15, background: HYPE.red, opacity: on ? 1 : 0.15 }} />
        REC
      </div>
      <div
        style={{
          position: "absolute",
          top: 152,
          right: 60,
          color: "#fff",
          fontSize: 36,
          fontWeight: 600,
          letterSpacing: 2,
          fontVariantNumeric: "tabular-nums",
          textShadow: "0 2px 8px rgba(0,0,0,0.6)",
        }}
      >
        {hh}:{mm}:{ss}:{ff}
      </div>
    </AbsoluteFill>
  );
};

// Big kinetic headline: words slam in one by one; `hl` words get a yellow box.
export const Slam: React.FC<{
  words: string[];
  hl?: number[]; // indexes highlighted
  red?: number[];
  size?: number;
  top: number;
  stagger?: number; // frames between words
  rotate?: number;
}> = ({ words, hl = [], red = [], size = 150, top, stagger = 4, rotate = -3 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div
      style={{
        position: "absolute",
        left: 60,
        right: 60,
        top,
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        alignItems: "center",
        gap: "4px 26px",
        transform: `rotate(${rotate}deg)`,
        fontFamily: ANTON,
        fontSize: size,
        lineHeight: 1.02,
        textTransform: "uppercase",
      }}
    >
      {words.map((w, i) => {
        const s = spring({ frame: frame - i * stagger, fps, config: { damping: 11, mass: 0.6, stiffness: 180 } });
        if (frame < i * stagger) return null;
        const isHl = hl.includes(i);
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              transform: `scale(${interpolate(s, [0, 1], [2.2, 1])})`,
              opacity: Math.min(1, s * 2),
              color: isHl ? HYPE.black : red.includes(i) ? HYPE.red : HYPE.white,
              background: isHl ? HYPE.yellow : "transparent",
              padding: isHl ? "0 18px" : 0,
              borderRadius: 10,
              WebkitTextStroke: isHl ? "0px" : `5px ${HYPE.black}`,
              paintOrder: "stroke fill",
              textShadow: isHl ? "none" : "0 10px 0 rgba(0,0,0,0.55)",
              boxShadow: isHl ? `0 10px 0 ${HYPE.black}` : "none",
            }}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
};

// Small pill tag (e.g. "STEP 1", "BTS") sliding in from the left
export const Tag: React.FC<{ text: string; top: number; bg?: string; color?: string; delay?: number }> = ({
  text,
  top,
  bg = HYPE.red,
  color = HYPE.white,
  delay = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - delay, fps, config: { damping: 14 } });
  if (frame < delay) return null;
  return (
    <div
      style={{
        position: "absolute",
        top,
        left: 0,
        right: 0,
        display: "flex",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          transform: `translateX(${interpolate(s, [0, 1], [-700, 0])}px) rotate(-2deg)`,
          background: bg,
          color,
          fontFamily: POPPINS,
          fontWeight: 800,
          fontSize: 46,
          letterSpacing: 3,
          padding: "10px 30px",
          borderRadius: 14,
          boxShadow: `0 8px 0 ${HYPE.black}`,
        }}
      >
        {text}
      </div>
    </div>
  );
};

// Sub caption in a dark box (secondary line under a headline)
export const Sub: React.FC<{ text: string; top: number; delay?: number }> = ({ text, top, delay = 6 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - delay, fps, config: { damping: 15 } });
  if (frame < delay) return null;
  return (
    <div style={{ position: "absolute", top, left: 70, right: 70, display: "flex", justifyContent: "center" }}>
      <div
        style={{
          transform: `translateY(${interpolate(s, [0, 1], [40, 0])}px)`,
          opacity: s,
          background: "rgba(11,11,15,0.82)",
          color: HYPE.white,
          fontFamily: POPPINS,
          fontWeight: 600,
          fontSize: 44,
          lineHeight: 1.25,
          textAlign: "center",
          padding: "14px 30px",
          borderRadius: 18,
        }}
      >
        {text}
      </div>
    </div>
  );
};
