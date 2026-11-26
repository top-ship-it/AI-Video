import React from "react";
import {
  AbsoluteFill,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { COLORS, FONT_FAMILY, SAFE } from "./theme";
import { Captions } from "./components/Captions";
import { MascotTiles } from "./components/MascotTiles";
import { Word } from "./lib/alignment";

// A 7-second test reel to prove the system works: style kit, mascots,
// animated cards and word-synced captions. (No voice yet: timings are fake.)

const WORDS: Word[] = [
  { text: "Your", start: 0.2, end: 0.45 },
  { text: "AI", start: 0.45, end: 0.75, key: true },
  { text: "reel", start: 0.75, end: 1.05, key: true },
  { text: "studio", start: 1.05, end: 1.5 },
  { text: "is", start: 1.6, end: 1.8 },
  { text: "ready!", start: 1.8, end: 2.3, key: true },
  { text: "Nine", start: 2.6, end: 2.9 },
  { text: "by", start: 2.9, end: 3.05 },
  { text: "sixteen,", start: 3.05, end: 3.6, key: true },
  { text: "thirty", start: 3.7, end: 4.0 },
  { text: "frames", start: 4.0, end: 4.3 },
  { text: "a", start: 4.3, end: 4.4 },
  { text: "second.", start: 4.4, end: 4.9 },
  { text: "Follow", start: 5.2, end: 5.6, key: true },
  { text: "for", start: 5.6, end: 5.8 },
  { text: "more!", start: 5.8, end: 6.4 },
];

const Card: React.FC<{ children: React.ReactNode; delay?: number }> = ({ children, delay = 0 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - delay, fps, config: { damping: 13 } });
  return (
    <div
      style={{
        background: COLORS.white,
        border: `6px solid ${COLORS.ink}`,
        borderRadius: 40,
        boxShadow: `0 16px 0 ${COLORS.ink}`,
        padding: "40px 56px",
        transform: `translateY(${interpolate(s, [0, 1], [120, 0])}px) scale(${interpolate(s, [0, 1], [0.7, 1])})`,
        opacity: s,
        textAlign: "center",
      }}
    >
      {children}
    </div>
  );
};

const Stage: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div
    style={{
      position: "absolute",
      top: SAFE.top,
      left: SAFE.side,
      right: SAFE.side,
      height: 760,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: 36,
      fontFamily: FONT_FAMILY,
      color: COLORS.ink,
    }}
  >
    {children}
  </div>
);

const Sticker: React.FC<{ text: string; delay: number; rotate: number }> = ({ text, delay, rotate }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - delay, fps, config: { damping: 9 } });
  return (
    <div
      style={{
        background: COLORS.lavender,
        border: `5px solid ${COLORS.ink}`,
        borderRadius: 999,
        padding: "14px 34px",
        fontSize: 44,
        fontWeight: 800,
        transform: `rotate(${rotate}deg) scale(${s})`,
      }}
    >
      {text}
    </div>
  );
};

const Scene1 = () => (
  <Stage>
    <Card>
      <div style={{ fontSize: 54, fontWeight: 700, color: COLORS.indigo }}>SETUP COMPLETE</div>
      <div style={{ fontSize: 112, fontWeight: 900, lineHeight: 1 }}>AI Reels</div>
    </Card>
    <div style={{ display: "flex", gap: 24 }}>
      <Sticker text="Remotion ✓" delay={12} rotate={-5} />
      <Sticker text="Voice ✓" delay={20} rotate={4} />
    </div>
  </Stage>
);

const Scene2 = () => {
  const frame = useCurrentFrame();
  const n = Math.round(interpolate(frame, [0, 30], [0, 1920], { extrapolateRight: "clamp" }));
  return (
    <Stage>
      <Card>
        <div style={{ fontSize: 150, fontWeight: 900, lineHeight: 1 }}>1080×{n}</div>
        <div style={{ fontSize: 50, fontWeight: 700, color: COLORS.indigo, marginTop: 12 }}>9:16 · 30 fps</div>
      </Card>
      <Sticker text="16 Mbps h264" delay={18} rotate={-3} />
    </Stage>
  );
};

const Scene3 = () => (
  <Stage>
    <Card>
      <div style={{ fontSize: 120, fontWeight: 900, lineHeight: 1 }}>Follow</div>
      <div style={{ fontSize: 60, fontWeight: 700, color: COLORS.indigo }}>for more reels →</div>
    </Card>
  </Stage>
);

export const TestReel: React.FC = () => {
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const t = frame / fps;
  const host = t < 2.5 ? "toaster" : t < 5 ? "monitor" : "lightbulb";
  const expr = t < 2.5 ? "excited" : t < 5 ? "thinking" : "wink";

  return (
    <AbsoluteFill style={{ background: COLORS.bg }}>
      {/* soft background dots so it's never a plain background */}
      <AbsoluteFill
        style={{
          backgroundImage: `radial-gradient(${COLORS.pale} 4px, transparent 4px)`,
          backgroundSize: "60px 60px",
          backgroundPosition: `${frame}px ${frame / 2}px`,
          opacity: 0.8,
        }}
      />
      <Sequence durationInFrames={Math.round(2.5 * fps)}>
        <Scene1 />
      </Sequence>
      <Sequence from={Math.round(2.5 * fps)} durationInFrames={Math.round(2.5 * fps)}>
        <Scene2 />
      </Sequence>
      <Sequence from={Math.round(5 * fps)}>
        <Scene3 />
      </Sequence>
      <Captions words={WORDS} bottomOffset={720} />
      <MascotTiles top={1260} highlight={host} expressions={{ [host]: expr }} />
    </AbsoluteFill>
  );
};
