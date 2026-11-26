import React from "react";
import {
  AbsoluteFill,
  Audio,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { ANTON, Flash, Grade, HYPE, POPPINS, Shot, Slam, Sub, Tag, Viewfinder } from "../components/Hype";
import edit from "../../reels/top-grill-bts/edit.json";

// Top Grills: Shoot Day BTS. Hype montage, cuts locked to the music's beat grid
// (Trap Electro Vibes, 92.7 BPM, music starts at its 11.129 s beat).

const SLUG = "top-grill-bts";
const FPS = 30;
const BEAT = edit.beatSeconds; // 0.6472 s
const b2f = (beats: number) => Math.round(beats * BEAT * FPS);

type ShotDef = {
  clip: string;
  in: number; // seconds into the proxy
  beats: number;
  zoom?: [number, number];
  drift?: [number, number];
  rate?: number;
  shake?: number;
  flash?: boolean;
};
type TextDef =
  | { kind: "slam"; at: number; beats: number; words: string[]; hl?: number[]; red?: number[]; size?: number; top: number; rotate?: number }
  | { kind: "tag"; at: number; beats: number; text: string; top: number; bg?: string; color?: string }
  | { kind: "sub"; at: number; beats: number; text: string; top: number };

const SHOTS = edit.shots as ShotDef[];
const TEXTS = edit.texts as TextDef[];

// cumulative start frames for the shots (each starts on a beat)
const starts: number[] = [];
SHOTS.reduce((acc, s) => {
  starts.push(b2f(acc));
  return acc + s.beats;
}, 0);
const TOTAL_BEATS = SHOTS.reduce((a, s) => a + s.beats, 0);
export const TOP_GRILLS_FRAMES = b2f(TOTAL_BEATS) + b2f(edit.endCardBeats);

// "TAKE 07" counter that flips on each beat of the takes montage
const TakeCounter: React.FC<{ list: number[] }> = ({ list }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const beatF = BEAT * fps;
  const i = Math.min(list.length - 1, Math.floor(frame / beatF));
  const local = frame - i * beatF;
  const s = spring({ frame: local, fps, config: { damping: 10, mass: 0.5 } });
  return (
    <div style={{ position: "absolute", top: 330, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
      <div
        style={{
          fontFamily: ANTON,
          fontSize: 120,
          color: HYPE.black,
          background: HYPE.yellow,
          padding: "0 34px",
          borderRadius: 16,
          boxShadow: `0 12px 0 ${HYPE.black}`,
          transform: `rotate(-4deg) scale(${interpolate(s, [0, 1], [1.5, 1])})`,
        }}
      >
        TAKE {String(list[i]).padStart(2, "0")}
      </div>
    </div>
  );
};

// End card: blurred last shot + logo-style lockup + follow button
const EndCard: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s1 = spring({ frame, fps, config: { damping: 12 } });
  const s2 = spring({ frame: frame - 10, fps, config: { damping: 10 } });
  const s3 = spring({ frame: frame - 26, fps, config: { damping: 9 } });
  const tap = frame > 52 && frame < 58;
  const following = frame >= 56;
  const bell = Math.sin(frame / 2.2) * (frame > 60 ? 16 * Math.exp(-(frame - 60) / 20) : 0);
  return (
    <AbsoluteFill style={{ fontFamily: POPPINS }}>
      <AbsoluteFill style={{ background: "rgba(11,11,15,0.62)" }} />
      <div
        style={{
          position: "absolute",
          top: 300,
          left: 0,
          right: 0,
          textAlign: "center",
          transform: `scale(${interpolate(s1, [0, 1], [0.6, 1])})`,
          opacity: s1,
        }}
      >
        <div style={{ fontFamily: POPPINS, fontWeight: 800, fontSize: 44, color: HYPE.yellow, letterSpacing: 6 }}>
          FINAL VIDEO
        </div>
        <div style={{ fontFamily: ANTON, fontSize: 132, color: HYPE.white, lineHeight: 1.0, marginTop: 6 }}>
          JALD AA RAHA HAI
        </div>
        <div style={{ fontSize: 110, marginTop: 6 }}>{"\u{1F440}"}</div>
      </div>
      <div
        style={{
          position: "absolute",
          top: 820,
          left: 0,
          right: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 26,
          transform: `translateY(${interpolate(s2, [0, 1], [120, 0])}px)`,
          opacity: s2,
        }}
      >
        <div style={{ fontFamily: ANTON, fontSize: 150, color: HYPE.white, letterSpacing: 2, lineHeight: 1 }}>
          TOP <span style={{ color: HYPE.red }}>GRILLS</span>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 22,
            transform: `scale(${interpolate(s3, [0, 1], [0.4, 1]) * (tap ? 0.92 : 1)})`,
            opacity: s3,
          }}
        >
          <div
            style={{
              background: following ? HYPE.white : HYPE.red,
              color: following ? HYPE.black : HYPE.white,
              fontWeight: 800,
              fontSize: 64,
              padding: "16px 56px",
              borderRadius: 999,
              boxShadow: `0 10px 0 ${HYPE.black}`,
              whiteSpace: "nowrap",
            }}
          >
            {following ? "FOLLOWING ✓" : "+ FOLLOW"}
          </div>
          <div style={{ fontSize: 84, transform: `rotate(${bell}deg)`, transformOrigin: "50% 10%" }}>{"\u{1F514}"}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Sound: React.FC = () => {
  const { durationInFrames, fps } = useVideoConfig();
  const sfx: { f: number; kind: string; v: number }[] = [];
  SHOTS.forEach((s, i) => {
    if (i === 0) return;
    const prevBeats = SHOTS[i - 1].beats;
    // whoosh on section changes (shots >= 2 beats), soft pop on fast single-beat cuts
    if (s.beats >= 2 || prevBeats >= 2) sfx.push({ f: starts[i] - 4, kind: "whoosh", v: 0.35 });
  });
  TEXTS.filter((t) => t.kind === "slam").forEach((t) => sfx.push({ f: b2f(t.at), kind: "hit", v: 0.35 }));
  sfx.push({ f: b2f(TOTAL_BEATS) + 52, kind: "pop", v: 0.55 });
  return (
    <>
      <Audio
        src={staticFile(`reels/${SLUG}/music.mp3`)}
        startFrom={Math.round(edit.musicStart * fps)}
        volume={(f) =>
          interpolate(f, [0, 3, durationInFrames - fps * 1.5, durationInFrames], [0, 0.9, 0.9, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })
        }
      />
      {sfx.map((s, i) => (
        <Sequence key={i} from={Math.max(0, s.f)} durationInFrames={45}>
          <Audio src={staticFile(`reels/${SLUG}/${s.kind}.mp3`)} volume={s.v} />
        </Sequence>
      ))}
    </>
  );
};

export const TopGrillsBts: React.FC = () => {
  const endStart = b2f(TOTAL_BEATS);
  const last = SHOTS[SHOTS.length - 1];
  return (
    <AbsoluteFill style={{ background: HYPE.black }}>
      {SHOTS.map((s, i) => {
        const dur = (i < SHOTS.length - 1 ? starts[i + 1] : endStart) - starts[i];
        return (
          <Sequence key={i} from={starts[i]} durationInFrames={dur}>
            <Shot src={`reels/${SLUG}/clips/${s.clip}.mp4`} startFrom={s.in} dur={dur} zoom={s.zoom} drift={s.drift} rate={s.rate} shake={s.shake} />
            {s.flash !== false && i > 0 && <Flash />}
          </Sequence>
        );
      })}
      {/* end card over a blurred continuation of the last clip */}
      <Sequence from={endStart}>
        <AbsoluteFill style={{ filter: "blur(18px)", transform: "scale(1.1)" }}>
          <Shot src={`reels/${SLUG}/clips/${edit.endCardClip}.mp4`} startFrom={edit.endCardIn} dur={b2f(edit.endCardBeats)} zoom={[1.05, 1.15]} />
        </AbsoluteFill>
        <Flash frames={6} />
      </Sequence>
      <Grade />
      <Sequence durationInFrames={endStart}>
        <Viewfinder />
      </Sequence>
      {TEXTS.map((t, i) => (
        <Sequence key={i} from={b2f(t.at)} durationInFrames={b2f(t.beats)}>
          {t.kind === "slam" && <Slam words={t.words} hl={t.hl} red={t.red} size={t.size} top={t.top} rotate={t.rotate} />}
          {t.kind === "tag" && <Tag text={t.text} top={t.top} bg={t.bg} color={t.color} />}
          {t.kind === "sub" && <Sub text={t.text} top={t.top} />}
        </Sequence>
      ))}
      <Sequence from={b2f(edit.takes.atBeat)} durationInFrames={b2f(edit.takes.list.length)}>
        <TakeCounter list={edit.takes.list} />
      </Sequence>
      <Sequence from={endStart}>
        <EndCard />
      </Sequence>
      <Sound />
    </AbsoluteFill>
  );
};
