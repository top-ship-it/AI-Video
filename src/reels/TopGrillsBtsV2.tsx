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
import { Grade, Viewfinder } from "../components/Hype";
import {
  ANTON,
  Enter,
  FlashAt,
  FreezeIntro,
  FxShot,
  GradeV2,
  HYPE,
  HookFreeze,
  LetterSlam,
  Letterbox,
  LightLeaks,
  OSD,
  POPPINS,
  PopTag,
  Progress,
  Pulse,
  RewindMontage,
  Sticker,
  TypeSub,
  VHSOverlay,
} from "../components/HypeV2";

// Top Grills: Shoot Day BTS, v2.
// Music: "Need for Speed" (Arulo, Mixkit), 93.4 BPM. The track's drop (12.611 s) lands on beat 4
// (end of the hook) and its breakdown lands on the ACTION! clap (beat 28), back in at beat 30.4.

const V2 = "reels/top-grill-bts/v2";
const C30 = "reels/top-grill-bts/clips";
const C60 = "reels/top-grill-bts/clips60";
const FPS = 30;
const BEAT = 0.6427;
const MUSIC_START = 12.611 - 4 * BEAT; // 10.04 s
const f = (beat: number) => Math.round(beat * BEAT * FPS);
const FB = BEAT * FPS;

type Seg =
  | { b: number; e: number; kind: "video"; src: string; at: number; rate?: number; zoom?: [number, number]; enter?: Enter }
  | { b: number; e: number; kind: "freeze"; img: string; label: string; sub: string; tilt?: number }
  | { b: number; e: number; kind: "hookFreeze"; img: string }
  | { b: number; e: number; kind: "rewind" };

const SEGS: Seg[] = [
  { b: 0, e: 1.5, kind: "video", src: `${C60}/6556.mp4`, at: 1.0, zoom: [1.12, 1.05] },
  { b: 1.5, e: 2.5, kind: "hookFreeze", img: `${V2}/freeze/hook.jpg` },
  { b: 2.5, e: 4, kind: "rewind" },
  { b: 4, e: 8, kind: "video", src: `${C30}/6504.mp4`, at: 2.5, zoom: [1.0, 1.18], enter: "zoom" },
  { b: 8, e: 9, kind: "freeze", img: `${V2}/freeze/star.jpg`, label: "THE STAR \u{1F31F}", sub: "aaj ka hero", tilt: -4 },
  { b: 9, e: 10, kind: "freeze", img: `${V2}/freeze/script.jpg`, label: "SCRIPT WALA \u{1F4C4}", sub: "har line yaad hai?", tilt: 4 },
  { b: 10, e: 11, kind: "freeze", img: `${V2}/freeze/camera.jpg`, label: "CAMERA WALA \u{1F3A5}", sub: "focus 100%", tilt: -3 },
  { b: 11, e: 12, kind: "freeze", img: `${V2}/freeze/light.jpg`, label: "LIGHT WALA \u{1F4A1}", sub: "glow up expert", tilt: 3 },
  { b: 12, e: 14, kind: "video", src: `${C30}/6498.mp4`, at: 0.6, zoom: [1.08, 1.0], enter: "whipL" },
  { b: 14, e: 16, kind: "video", src: `${C30}/6500.mp4`, at: 1.4, zoom: [1.0, 1.1], enter: "whipR" },
  { b: 16, e: 18, kind: "video", src: `${C30}/6502.mp4`, at: 0.6, zoom: [1.1, 1.0], enter: "zoom" },
  { b: 18, e: 20, kind: "video", src: `${C30}/6526.mp4`, at: 3.0, zoom: [1.0, 1.1], enter: "whipL" },
  { b: 20, e: 22, kind: "video", src: `${C30}/6591.mp4`, at: 2.0, rate: 2, zoom: [1.0, 1.12], enter: "glitch" },
  { b: 22, e: 24, kind: "video", src: `${C30}/6590.mp4`, at: 1.3, rate: 2, zoom: [1.1, 1.0], enter: "whipR" },
  { b: 24, e: 25, kind: "video", src: `${C30}/6513.mp4`, at: 1.4, zoom: [1.15, 1.05], enter: "zoom" },
  { b: 25, e: 26, kind: "video", src: `${C30}/6622.mp4`, at: 1.0, zoom: [1.05, 1.15], enter: "whipL" },
  { b: 26, e: 28, kind: "video", src: `${C30}/6518.mp4`, at: 0.4, zoom: [1.0, 1.12], enter: "glitch" },
  { b: 28, e: 30.4, kind: "video", src: `${C60}/6521.mp4`, at: 0.8, zoom: [1.2, 1.05] },
  { b: 30.4, e: 31.4, kind: "video", src: `${C60}/6531.mp4`, at: 2.0, rate: 0.5, zoom: [1.12, 1.02], enter: "zoom" },
  { b: 31.4, e: 32.4, kind: "video", src: `${C60}/6564.mp4`, at: 1.0, rate: 0.5, zoom: [1.0, 1.1], enter: "whipL" },
  { b: 32.4, e: 33.4, kind: "video", src: `${C60}/6552.mp4`, at: 2.0, rate: 0.5, zoom: [1.1, 1.0], enter: "whipR" },
  { b: 33.4, e: 34.4, kind: "video", src: `${C60}/6556.mp4`, at: 4.0, rate: 0.5, zoom: [1.0, 1.1], enter: "whipL" },
  { b: 34.4, e: 37.4, kind: "video", src: `${C30}/6553.mp4`, at: 2.0, zoom: [1.0, 1.14], enter: "glitch" },
  { b: 37.4, e: 40.4, kind: "video", src: `${C60}/6588.mp4`, at: 1.3, rate: 0.5, zoom: [1.0, 1.12], enter: "zoom" },
  { b: 40.4, e: 42.4, kind: "video", src: `${C30}/6618.mp4`, at: 5.0, zoom: [1.1, 1.0], enter: "whipR" },
  { b: 42.4, e: 45.4, kind: "video", src: `${C60}/6593.mp4`, at: 10.0, rate: 0.5, zoom: [1.0, 1.16], enter: "whipL" },
];
const END_B = 45.4;
const END_BEATS = 8;
export const TOP_GRILLS_V2_FRAMES = f(END_B + END_BEATS);

const REWIND_SNAPS = [
  ["6593", 12], ["6588", 6], ["6553", 5], ["6556", 5], ["6531", 6], ["6521", 6], ["6518", 3], ["6622", 8],
  ["6513", 10], ["6590", 10], ["6591", 20], ["6526", 8], ["6502", 5], ["6500", 4], ["6498", 6],
].map(([c, t]) => ({ src: `${C30}/${c}.mp4`, t: Number(t) }));

// ---- overlays (text etc.), keyed by beat ranges ----
type Ov = { b: number; e: number; node: React.ReactNode };
const OVS: Ov[] = [
  { b: 0, e: 1.5, node: <TypeSub text={"Ye 30 sec ka video..."} top={1050} cps={30} /> },
  {
    b: 1.5,
    e: 2.5,
    node: <LetterSlam lines={[{ text: "BANANE MEIN" }, { text: "PURA DIN", hl: true }, { text: "LAGA \u{1F62D}" }]} size={128} top={360} />,
  },
  { b: 2.5, e: 4, node: <VHSOverlay /> },
  { b: 4, e: 8, node: <LetterSlam lines={[{ text: "AAJ HAI" }, { text: "SHOOT DAY", hl: true }]} size={176} top={380} stagger={1} /> },
  { b: 5, e: 8, node: <PopTag text={"TOP GRILLS · BTS \u{1F3AC}"} top={800} /> },
  { b: 5.5, e: 8, node: <Sticker emoji={"\u{1F3AC}"} x={760} y={980} size={160} /> },

  { b: 12, e: 16, node: <PopTag text="STEP 1" top={330} bg={HYPE.yellow} color={HYPE.black} /> },
  { b: 12, e: 16, node: <LetterSlam lines={[{ text: "LOCATION" }, { text: "HUNT", hl: true }]} size={160} top={420} /> },
  { b: 13, e: 16, node: <Sticker emoji={"\u{1F4CD}"} x={780} y={820} size={150} /> },
  { b: 16, e: 18, node: <PopTag text="STEP 2" top={330} bg={HYPE.yellow} color={HYPE.black} /> },
  { b: 16, e: 18, node: <LetterSlam lines={[{ text: "SCRIPT" }, { text: "PADHO", hl: true }]} size={160} top={420} /> },
  { b: 18, e: 20, node: <LetterSlam lines={[{ text: "PHIR SE", red: true }, { text: "PADHO" }]} size={160} top={420} rotate={3} /> },
  { b: 18.5, e: 20, node: <Sticker emoji={"\u{1F605}"} x={790} y={760} size={150} /> },
  { b: 20, e: 24, node: <PopTag text="STEP 3" top={330} bg={HYPE.yellow} color={HYPE.black} /> },
  { b: 20, e: 24, node: <LetterSlam lines={[{ text: "SET" }, { text: "TAIYAAR", hl: true }]} size={160} top={420} /> },
  { b: 20.5, e: 24, node: <OSD text={"▶▶ 2X"} top={1040} /> },
  { b: 24, e: 25, node: <LetterSlam lines={[{ text: "LIGHTS" }]} size={210} top={520} rotate={-5} /> },
  { b: 24.2, e: 25, node: <Sticker emoji={"\u{1F4A1}"} x={440} y={790} size={170} /> },
  { b: 25, e: 26, node: <LetterSlam lines={[{ text: "CAMERA" }]} size={210} top={520} rotate={4} /> },
  { b: 25.2, e: 26, node: <Sticker emoji={"\u{1F3A5}"} x={440} y={790} size={170} /> },
  { b: 26, e: 28, node: <LetterSlam lines={[{ text: "ROLLING..." , red: true }]} size={190} top={520} rotate={-3} /> },
  { b: 28, e: 30.4, node: <LetterSlam lines={[{ text: "ACTION!", red: true }]} size={250} top={470} rotate={-6} stagger={0} /> },

  { b: 30.4, e: 34.4, node: <TakeCounter list={[1, 4, 9, 17]} /> },
  { b: 30.6, e: 34.4, node: <TypeSub text={"Ek take... do take... chalo ek aur \u{1F602}"} top={1060} /> },
  { b: 34.4, e: 37.4, node: <LetterSlam lines={[{ text: "RETAKE", hl: true }, { text: "PLEASE" }]} size={160} top={400} /> },
  { b: 34.8, e: 37.4, node: <Stamp text="TAKE 27" /> },
  { b: 35.2, e: 37.4, node: <TypeSub text={"Director: bas ek aakhri baar \u{1F602}"} top={1080} /> },
  { b: 37.4, e: 40.4, node: <LetterSlam lines={[{ text: "ASLI" }, { text: "HEROES", hl: true }]} size={170} top={400} /> },
  { b: 38.2, e: 40.4, node: <TypeSub text={"camera ke peeche ❤️"} top={820} /> },
  { b: 40.4, e: 42.4, node: <PopTag text={"TEAM TOP GRILLS"} top={420} /> },
  { b: 40.6, e: 42.4, node: <Sticker emoji={"\u{1F4AA}"} x={170} y={560} size={150} /> },
  { b: 40.9, e: 42.4, node: <Sticker emoji={"\u{1F525}"} x={760} y={560} size={150} delay={0} /> },
  { b: 42.4, e: 45.4, node: <LetterSlam lines={[{ text: "PURA DIN." }, { text: "EK VIDEO.", hl: true }]} size={170} top={400} /> },
];

// ---- small pieces ----
function TakeCounter({ list }: { list: number[] }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const i = Math.min(list.length - 1, Math.floor(frame / FB));
  const s = spring({ frame: frame - i * FB, fps, config: { damping: 9, mass: 0.45 } });
  return (
    <div style={{ position: "absolute", top: 380, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
      <div
        style={{
          fontFamily: ANTON,
          fontSize: 150,
          lineHeight: 1.05,
          color: HYPE.black,
          background: HYPE.yellow,
          padding: "0 40px",
          borderRadius: 18,
          boxShadow: `0 14px 0 ${HYPE.black}`,
          transform: `rotate(${i % 2 ? 4 : -4}deg) scale(${interpolate(s, [0, 1], [1.6, 1])})`,
        }}
      >
        TAKE {String(list[i]).padStart(2, "0")}
      </div>
    </div>
  );
}

function Stamp({ text }: { text: string }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 12, mass: 0.5 } });
  return (
    <div style={{ position: "absolute", top: 830, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
      <div
        style={{
          fontFamily: ANTON,
          fontSize: 110,
          color: HYPE.red,
          border: `10px solid ${HYPE.red}`,
          borderRadius: 18,
          padding: "0 30px",
          background: "rgba(255,255,255,0.9)",
          transform: `rotate(-12deg) scale(${interpolate(s, [0, 1], [3, 1])})`,
          opacity: Math.min(1, s * 2),
        }}
      >
        {text}
      </div>
    </div>
  );
}

function EndCard() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s2 = spring({ frame: frame - 14, fps, config: { damping: 11 } });
  const s3 = spring({ frame: frame - 28, fps, config: { damping: 9 } });
  const tapAt = 56;
  const cur = spring({ frame: frame - 36, fps, config: { damping: 14 } });
  const pressed = frame >= tapAt && frame < tapAt + 5;
  const following = frame >= tapAt + 3;
  const ripple = interpolate(frame, [tapAt, tapAt + 16], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const shine = interpolate(frame, [20, 44], [-30, 130], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ fontFamily: POPPINS }}>
      <AbsoluteFill style={{ background: "rgba(11,11,15,0.55)" }} />
      <LetterSlam lines={[{ text: "FINAL VIDEO" }, { text: "JALD AA RAHA HAI", hl: true }]} size={118} top={330} stagger={1} rotate={-2} />
      <Sticker emoji={"\u{1F440}"} x={460} y={640} size={150} delay={20} />
      <div
        style={{
          position: "absolute",
          top: 860,
          left: 0,
          right: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 30,
          transform: `translateY(${interpolate(s2, [0, 1], [140, 0])}px)`,
          opacity: s2,
        }}
      >
        <div
          style={{
            fontFamily: ANTON,
            fontSize: 170,
            lineHeight: 1,
            letterSpacing: 2,
            backgroundImage: `linear-gradient(100deg, #fff 0%, #fff ${shine - 12}%, ${HYPE.yellow} ${shine}%, #fff ${shine + 12}%, #fff 100%)`,
            WebkitBackgroundClip: "text",
            color: "transparent",
            filter: "drop-shadow(0 10px 0 rgba(0,0,0,0.6))",
          }}
        >
          TOP GRILLS
        </div>
        <div style={{ position: "relative", transform: `scale(${interpolate(s3, [0, 1], [0.3, 1]) * (pressed ? 0.9 : 1)})`, opacity: s3 }}>
          <div
            style={{
              position: "absolute",
              inset: -10,
              borderRadius: 999,
              border: `8px solid ${HYPE.yellow}`,
              transform: `scale(${1 + ripple * 0.5})`,
              opacity: ripple > 0 ? 1 - ripple : 0,
            }}
          />
          <div
            style={{
              background: following ? "#fff" : HYPE.red,
              color: following ? HYPE.black : "#fff",
              fontWeight: 800,
              fontSize: 70,
              padding: "18px 64px",
              borderRadius: 999,
              boxShadow: `0 12px 0 ${HYPE.black}`,
              whiteSpace: "nowrap",
            }}
          >
            {following ? "FOLLOWING ✓" : "+ FOLLOW"}
          </div>
        </div>
        <div style={{ fontWeight: 700, fontSize: 44, color: "#fff", textShadow: "0 3px 10px rgba(0,0,0,0.8)", opacity: s3 }}>
          {"Follow karo, miss mat karna! \u{1F514}"}
        </div>
      </div>
      {/* tapping hand */}
      <div
        style={{
          position: "absolute",
          fontSize: 130,
          left: interpolate(cur, [0, 1], [980, 700]),
          top: interpolate(cur, [0, 1], [1500, 1075]) + (pressed ? 14 : 0),
          opacity: frame > 36 ? interpolate(frame, [tapAt + 12, tapAt + 20], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0,
          filter: "drop-shadow(0 8px 0 rgba(0,0,0,0.5))",
        }}
      >
        {"\u{1F446}"}
      </div>
    </AbsoluteFill>
  );
}

// ---- sound design ----
type Cue = { b: number; s: string; v: number; from?: number; offF?: number };
const CUES: Cue[] = [
  { b: 0, s: "glitch", v: 0.45 },
  { b: 1.5, s: "scratch", v: 0.85 },
  { b: 2.5, s: "rewind", v: 0.75 },
  { b: 2.5, s: "riser", v: 0.8, from: 1.65 },
  { b: 4, s: "impact", v: 0.95 },
  { b: 4, s: "swoosh", v: 0.5, offF: -3 },
  { b: 8, s: "shutter", v: 0.9 },
  { b: 9, s: "shutter", v: 0.9 },
  { b: 10, s: "shutter", v: 0.9 },
  { b: 11, s: "shutter", v: 0.9 },
  { b: 8, s: "pop", v: 0.35, offF: 5 },
  { b: 9, s: "pop", v: 0.35, offF: 5 },
  { b: 10, s: "pop", v: 0.35, offF: 5 },
  { b: 11, s: "pop", v: 0.35, offF: 5 },
  { b: 12, s: "swoosh", v: 0.6, offF: -3 },
  { b: 14, s: "sweep", v: 0.55, offF: -3 },
  { b: 16, s: "swoosh", v: 0.6, offF: -3 },
  { b: 18, s: "sweep", v: 0.55, offF: -3 },
  { b: 20, s: "glitch", v: 0.45 },
  { b: 22, s: "swoosh", v: 0.6, offF: -3 },
  { b: 24, s: "shutter", v: 0.8 },
  { b: 25, s: "shutter", v: 0.8 },
  { b: 26, s: "glitch", v: 0.4 },
  { b: 28, s: "clapper", v: 1.0 },
  { b: 28, s: "boom", v: 0.6 },
  { b: 30.4, s: "impact", v: 0.85 },
  { b: 30.4, s: "tick", v: 0.7 },
  { b: 31.4, s: "tick", v: 0.7 },
  { b: 32.4, s: "tick", v: 0.7 },
  { b: 33.4, s: "tick", v: 0.7 },
  { b: 34.4, s: "scratch", v: 0.75 },
  { b: 34.8, s: "boom", v: 0.45 },
  { b: 37.4, s: "boom", v: 0.7 },
  { b: 40.4, s: "swoosh", v: 0.55, offF: -3 },
  { b: 42.4, s: "sweep", v: 0.55, offF: -3 },
  { b: 45.4, s: "impact", v: 0.85 },
];

function Sound() {
  const { durationInFrames } = useVideoConfig();
  const end = f(END_B);
  return (
    <>
      <Audio
        src={staticFile(`${V2}/music.mp3`)}
        startFrom={Math.round(MUSIC_START * FPS)}
        volume={(fr) => {
          // hook: music under the typewriter, cut almost to silence on the record scratch, back in for the rewind
          const base = interpolate(
            fr,
            [0, f(1.5) - 1, f(1.5), f(2.5) - 1, f(2.5), f(4), durationInFrames - 40, durationInFrames],
            [0.75, 0.75, 0.05, 0.05, 0.5, 0.9, 0.9, 0],
            { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
          );
          return base;
        }}
      />
      {CUES.map((c, i) => (
        <Sequence key={i} from={Math.max(0, f(c.b) + (c.offF ?? 0))} durationInFrames={110}>
          <Audio src={staticFile(`${V2}/${c.s}.mp3`)} volume={c.v} startFrom={Math.round((c.from ?? 0) * FPS)} />
        </Sequence>
      ))}
      <Sequence from={end + 56}>
        <Audio src={staticFile(`${V2}/pop.mp3`)} volume={0.7} />
      </Sequence>
      <Sequence from={end + 62}>
        <Audio src={staticFile(`${V2}/bell.mp3`)} volume={0.55} />
      </Sequence>
    </>
  );
}

// ---- composition ----
export const TopGrillsBtsV2: React.FC = () => {
  const end = f(END_B);
  const impacts = [4, 28, 30.4, 34.4, 37.4, END_B].map(f);
  return (
    <AbsoluteFill style={{ background: HYPE.black }}>
      <Pulse beatFrames={FB} fromFrame={f(4)} toFrame={end} impacts={impacts}>
        <AbsoluteFill style={{ filter: "contrast(1.1) saturate(1.2)" }}>
          {SEGS.map((s, i) => {
            const from = f(s.b);
            const dur = f(s.e) - from;
            const next = SEGS[i + 1];
            const exit =
              next && next.kind === "video" && (next.enter === "whipL" || next.enter === "whipR") ? next.enter : "none";
            return (
              <Sequence key={i} from={from} durationInFrames={dur}>
                {s.kind === "video" && (
                  <FxShot src={s.src} startFrom={s.at} dur={dur} rate={s.rate} zoom={s.zoom} enter={s.enter} exit={exit} />
                )}
                {s.kind === "freeze" && <FreezeIntro img={s.img} label={s.label} sub={s.sub} tilt={s.tilt} />}
                {s.kind === "hookFreeze" && <HookFreeze img={s.img} />}
                {s.kind === "rewind" && <RewindMontage snaps={REWIND_SNAPS} />}
              </Sequence>
            );
          })}
          <Sequence from={end}>
            <AbsoluteFill style={{ filter: "blur(20px)", transform: "scale(1.12)" }}>
              <FxShot src={`${C60}/6593.mp4`} startFrom={11.5} dur={f(END_BEATS)} rate={0.5} zoom={[1.05, 1.2]} />
            </AbsoluteFill>
          </Sequence>
          <GradeV2 />
        </AbsoluteFill>
      </Pulse>
      <Grade />
      <Sequence from={f(4)} durationInFrames={f(12) - f(4)}>
        <Viewfinder />
      </Sequence>
      <Sequence from={f(37.4)} durationInFrames={end - f(37.4)}>
        <Viewfinder startTc={4 * 3600 + 12 * 60 + 40} />
      </Sequence>
      <Sequence from={f(12)} durationInFrames={f(30.4) - f(12)}>
        <AbsoluteFill>
          <ProgressLocal />
        </AbsoluteFill>
      </Sequence>
      <Letterbox from={f(30.4)} to={f(37.4)} />
      <LightLeaks frames={[4, 12, 20, 30.4, 37.4, END_B].map(f)} />
      <FlashAt frames={[4, 28, 30.4, END_B].map(f)} len={6} strength={0.75} />
      <FlashAt frames={[8, 9, 10, 11, 24, 25].map(f)} len={3} strength={0.9} />
      {OVS.map((o, i) => (
        <Sequence key={i} from={f(o.b)} durationInFrames={f(o.e) - f(o.b)}>
          {o.node}
        </Sequence>
      ))}
      <Sequence from={end}>
        <EndCard />
      </Sequence>
      <Sound />
    </AbsoluteFill>
  );
};

function ProgressLocal() {
  // marks are relative to the Sequence start (beat 12)
  const rel = (b: number) => f(b) - f(12);
  return <Progress steps={["LOCATION", "SCRIPT", "SET", "ACTION"]} marks={[rel(12), rel(16), rel(20), rel(24), rel(30.4)]} />;
}
