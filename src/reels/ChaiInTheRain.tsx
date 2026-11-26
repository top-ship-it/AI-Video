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
import { ACCENTS, COLORS, FONT_FAMILY, SAFE, VIDEO } from "../theme";
import { Captions } from "../components/Captions";
import { MascotTiles } from "../components/MascotTiles";
import { Expression, MascotKind } from "../components/Mascots";
import { alignmentToWords, markKeyWords } from "../lib/alignment";
import alignment from "../../reels/chai-in-the-rain/alignment.json";
import scenesData from "../../reels/chai-in-the-rain/scenes.json";
import * as I from "../components/Icons";

// "Why chai tastes so good in the rain" - 9:16, 30 fps.
// All times are in seconds on the (1.2x sped-up) voice timeline.

const SLUG = "chai-in-the-rain";
export const CHAI_DURATION_S = scenesData.durationSeconds;

const WORDS = markKeyWords(alignmentToWords(alignment), alignment.key_words);

type SceneDef = { id: string; start: number; end: number; host: MascotKind; expr: Expression };
const SCENES: SceneDef[] = scenesData.scenes as SceneDef[];

// Stage = main zone between the top safe area and the captions
const STAGE = { top: SAFE.top, left: SAFE.side, width: VIDEO.width - SAFE.side * 2, height: 720 };

const useT = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return { frame, fps, t: frame / fps };
};

// ---------- building blocks ----------

const Pop: React.FC<{
  at: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rotate?: number;
  from?: "scale" | "up" | "left" | "right";
  children: React.ReactNode;
}> = ({ at, x, y, w, h, rotate = 0, from = "scale", children }) => {
  const { frame, fps } = useT();
  const f = frame - Math.round(at * fps);
  if (f < 0) return null;
  const s = spring({ frame: f, fps, config: { damping: 12, mass: 0.7 } });
  const tr =
    from === "scale"
      ? `scale(${interpolate(s, [0, 1], [0.3, 1])})`
      : from === "up"
        ? `translateY(${interpolate(s, [0, 1], [140, 0])}px) scale(${interpolate(s, [0, 1], [0.8, 1])})`
        : `translateX(${interpolate(s, [0, 1], [from === "left" ? -200 : 200, 0])}px)`;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: w,
        height: h,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        opacity: Math.min(1, s * 1.5),
        transform: `${tr} rotate(${rotate}deg)`,
      }}
    >
      {children}
    </div>
  );
};

const Card: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <div
    style={{
      width: "100%",
      height: "100%",
      boxSizing: "border-box",
      background: COLORS.white,
      border: `6px solid ${COLORS.ink}`,
      borderRadius: 40,
      boxShadow: `0 16px 0 ${COLORS.ink}`,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: 28,
      padding: "20px 32px",
      ...style,
    }}
  >
    {children}
  </div>
);

const Sticker: React.FC<{ children: React.ReactNode; bg?: string; size?: number }> = ({
  children,
  bg = COLORS.lavender,
  size = 52,
}) => (
  <div
    style={{
      background: bg,
      border: `6px solid ${COLORS.ink}`,
      borderRadius: 999,
      padding: "14px 40px",
      fontSize: size,
      fontWeight: 900,
      display: "flex",
      alignItems: "center",
      gap: 18,
      whiteSpace: "nowrap",
      boxShadow: `0 10px 0 ${COLORS.ink}`,
    }}
  >
    {children}
  </div>
);

const Stamp: React.FC<{ text: string; color?: string; size?: number }> = ({ text, color = ACCENTS.hot, size = 80 }) => (
  <div
    style={{
      border: `10px solid ${color}`,
      color,
      borderRadius: 24,
      padding: "6px 30px",
      fontSize: size,
      fontWeight: 900,
      letterSpacing: 4,
      background: "rgba(255,255,255,0.92)",
      whiteSpace: "nowrap",
    }}
  >
    {text}
  </div>
);

const Badge: React.FC<{ n: number }> = ({ n }) => (
  <div
    style={{
      width: 190,
      height: 190,
      borderRadius: "50%",
      background: COLORS.ink,
      color: COLORS.bg,
      border: `8px solid ${COLORS.lavender}`,
      boxShadow: `0 12px 0 ${COLORS.indigo}`,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      lineHeight: 1,
    }}
  >
    <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: 2, color: COLORS.lavender, marginBottom: 2 }}>REASON</div>
    <div style={{ fontSize: 110, fontWeight: 900 }}>{n}</div>
  </div>
);

const Label: React.FC<{ children: React.ReactNode; size?: number; color?: string }> = ({
  children,
  size = 64,
  color = COLORS.ink,
}) => <div style={{ fontSize: size, fontWeight: 900, color, lineHeight: 1.05, textAlign: "center" }}>{children}</div>;

const Sub: React.FC<{ children: React.ReactNode; size?: number }> = ({ children, size = 36 }) => (
  <div style={{ fontSize: size, fontWeight: 700, color: COLORS.indigo, lineHeight: 1.1, textAlign: "center" }}>
    {children}
  </div>
);

const Circle: React.FC<{ children: React.ReactNode; bg?: string; size: number }> = ({ children, bg = COLORS.pale, size }) => (
  <div
    style={{
      width: size,
      height: size,
      borderRadius: "50%",
      background: bg,
      border: `6px solid ${COLORS.ink}`,
      boxShadow: `0 12px 0 ${COLORS.ink}`,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
    }}
  >
    {children}
  </div>
);

// Scene wrapper: quick slide-in, quick scale-out
const Scene: React.FC<{ def: SceneDef; children: React.ReactNode }> = ({ def, children }) => {
  const { t } = useT();
  if (t < def.start || t >= def.end) return null;
  const inP = interpolate(t, [def.start, def.start + 0.25], [0, 1], { extrapolateRight: "clamp" });
  const outP = interpolate(t, [def.end - 0.2, def.end], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div
      style={{
        position: "absolute",
        ...STAGE,
        fontFamily: FONT_FAMILY,
        color: COLORS.ink,
        opacity: inP * (1 - outP),
        transform: `translateX(${(1 - inP) * 90}px) scale(${1 - outP * 0.12})`,
      }}
    >
      {children}
    </div>
  );
};

// Falling rain streaks: the background is never plain
const RainBackground: React.FC = () => {
  const { frame } = useT();
  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          backgroundImage: `radial-gradient(${COLORS.pale} 4px, transparent 4px)`,
          backgroundSize: "60px 60px",
          backgroundPosition: `${frame * 0.5}px ${frame * 0.25}px`,
          opacity: 0.8,
        }}
      />
      <svg width={VIDEO.width} height={VIDEO.height} style={{ position: "absolute", inset: 0 }}>
        {Array.from({ length: 42 }).map((_, i) => {
          const x0 = (i * 263) % VIDEO.width;
          const speed = 14 + (i % 5) * 3;
          const y = ((i * 397 + frame * speed) % (VIDEO.height + 200)) - 100;
          const x = x0 - (y * 0.12);
          return (
            <line
              key={i}
              x1={x}
              y1={y}
              x2={x - 7}
              y2={y + 56}
              stroke={COLORS.lavender}
              strokeWidth={5}
              strokeLinecap="round"
              opacity={0.55}
            />
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

// Drops falling from the hook cloud into the cup
const FallingDrops: React.FC<{ x: number; y: number; w: number; h: number }> = ({ x, y, w, h }) => {
  const { frame } = useT();
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h, overflow: "hidden" }}>
      {Array.from({ length: 6 }).map((_, i) => {
        const ph = ((frame + i * 9) / 34) % 1;
        return (
          <div key={i} style={{ position: "absolute", left: 30 + i * ((w - 90) / 5), top: ph * h - 40, opacity: ph < 0.85 ? 1 : 0 }}>
            <I.Drop size={46} />
          </div>
        );
      })}
    </div>
  );
};

const ScS = (id: string) => SCENES.find((s) => s.id === id)!;

// ---------- scenes ----------

const Hook = () => {
  const { frame } = useT();
  return (
    <Scene def={ScS("hook")}>
      <Pop at={0} x={80} y={-20} w={436} h={240} from="up">
        <I.Cloud size={420} />
      </Pop>
      <FallingDrops x={130} y={170} w={336} h={110} />
      <Pop at={0.3} x={128} y={270} w={340} h={390} from="up">
        <Card style={{ flexDirection: "column", gap: 4 }}>
          <I.ChaiCup size={210} frame={frame} />
          <Label size={54}>CHAI</Label>
        </Card>
      </Pop>
      <Pop at={1.55} x={520} y={200} w={400} h={150} rotate={-10}>
        <Stamp text="BETTER" size={78} />
      </Pop>
      <Pop at={2.5} x={500} y={400} w={436} h={140} rotate={-5}>
        <Sticker>
          <I.Flask size={78} frame={frame} />
          SCIENCE
        </Sticker>
      </Pop>
      <Pop at={3.0} x={700} y={570} w={200} h={140} rotate={8}>
        <Sticker bg={ACCENTS.gold} size={60}>
          ?!
        </Sticker>
      </Pop>
    </Scene>
  );
};

const NoseScene = () => {
  const { frame } = useT();
  return (
    <Scene def={ScS("nose")}>
      <Pop at={4.0} x={0} y={20} w={200} h={200}>
        <Badge n={1} />
      </Pop>
      <Pop at={4.7} x={236} y={0} w={700} h={240} from="right">
        <Card>
          <I.Nose size={170} frame={frame} />
          <Label size={78}>YOUR NOSE</Label>
        </Card>
      </Pop>
      <Pop at={5.4} x={0} y={290} w={230} h={230}>
        <Circle size={220} bg={ACCENTS.glass}>
          <I.SoilRain size={170} frame={frame} />
        </Circle>
      </Pop>
      <Pop at={6.5} x={262} y={290} w={674} h={230} from="right">
        <Card style={{ flexDirection: "column", gap: 6 }}>
          <Label size={88} color={COLORS.indigo}>
            PETRICHOR
          </Label>
          <Sub>{"“pet-ri-kor” · rain on dry earth"}</Sub>
        </Card>
      </Pop>
      <Pop at={7.6} x={168} y={575} w={600} h={130} rotate={-3}>
        <Sticker bg={ACCENTS.leaf}>
          <I.Leaf size={70} fill={COLORS.white} />
          EARTHY SMELL
        </Sticker>
      </Pop>
    </Scene>
  );
};

const AromaScene = () => {
  const { frame, t } = useT();
  const hum = Math.round(interpolate(t, [8.9, 9.9], [40, 90], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
  return (
    <Scene def={ScS("aroma")}>
      <Pop at={8.85} x={0} y={0} w={440} h={300} from="left">
        <Card style={{ flexDirection: "column", gap: 0 }}>
          <Sub size={34}>HUMIDITY IN RAIN</Sub>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <I.Drop size={80} />
            <Label size={100}>~{hum}%</Label>
          </div>
        </Card>
      </Pop>
      <Pop at={10.1} x={496} y={0} w={440} h={300} from="right">
        <Card style={{ flexDirection: "column", gap: 0 }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 6 }}>
            <I.ChaiCup size={130} frame={frame * 1.6} />
            <Label size={110}>{"↑"}</Label>
          </div>
          <Label size={58}>AROMA</Label>
        </Card>
      </Pop>
      {(
        [
          [11.3, 0, "GINGER", <I.Ginger key="g" size={140} />],
          [12.0, 328, "ELAICHI", <I.Cardamom key="c" size={130} />],
          [12.85, 656, "TEA", <I.TeaLeaves key="t" size={130} />],
        ] as const
      ).map(([at, x, name, icon]) => (
        <Pop key={name} at={at} x={x} y={330} w={280} h={250}>
          <Circle size={250} bg={COLORS.pale}>
            {icon}
            <div style={{ fontSize: 36, fontWeight: 900 }}>{name}</div>
          </Circle>
        </Pop>
      ))}
      <Pop at={13.5} x={168} y={630} w={600} h={100} rotate={-3}>
        <Stamp text="HIT HARDER" size={64} />
      </Pop>
    </Scene>
  );
};

const TempScene = () => {
  const { frame, t } = useT();
  return (
    <Scene def={ScS("temp")}>
      <Pop at={15.4} x={0} y={10} w={200} h={200}>
        <Badge n={2} />
      </Pop>
      <Pop at={15.95} x={236} y={0} w={700} h={220} from="right">
        <Card>
          <I.Thermometer size={130} level={interpolate(t, [16, 17], [0.2, 0.8], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })} />
          <Label size={58}>TEMPERATURE</Label>
        </Card>
      </Pop>
      <Pop at={17.3} x={0} y={270} w={420} h={260} from="left">
        <Card style={{ flexDirection: "column", gap: 4, background: "#E3EEFA" }}>
          <I.Snowflake size={130} frame={frame} />
          <Label size={46}>COLD OUTSIDE</Label>
        </Card>
      </Pop>
      <Pop at={17.85} x={418} y={350} w={100} h={100}>
        <Circle size={96} bg={COLORS.ink}>
          <div style={{ color: COLORS.bg, fontSize: 38, fontWeight: 900 }}>VS</div>
        </Circle>
      </Pop>
      <Pop at={18.25} x={516} y={270} w={420} h={260} from="right">
        <Card style={{ flexDirection: "column", gap: 4, background: "#FCE6DE" }}>
          <I.Flame size={130} frame={frame} />
          <Label size={46}>HOT CUP</Label>
        </Card>
      </Pop>
      <Pop at={19.15} x={0} y={580} w={250} h={140}>
        <Label size={130} color={COLORS.indigo}>{"×2"}</Label>
      </Pop>
      <Pop at={20.6} x={250} y={570} w={170} h={160}>
        <I.Brain size={150} />
      </Pop>
      <Pop at={21.6} x={440} y={585} w={496} h={130} rotate={-3}>
        <Sticker bg={ACCENTS.rose}>
          <I.Heart size={70} frame={frame} fill={COLORS.white} />
          COMFORT
        </Sticker>
      </Pop>
    </Scene>
  );
};

const MoodScene = () => {
  const { frame, t } = useT();
  const v = interpolate(t, [24.0, 25.85, 26.4, 28.85, 29.4], [0.75, 0.75, 0.15, 0.15, 0.88], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const cover = interpolate(t, [24.6, 25.4], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <Scene def={ScS("mood")}>
      <Pop at={22.45} x={0} y={30} w={200} h={200}>
        <Badge n={3} />
      </Pop>
      <Pop at={23.85} x={236} y={0} w={700} h={270} from="right">
        <Card>
          <I.Gauge size={260} value={v} />
          <Label size={84}>MOOD</Label>
        </Card>
      </Pop>
      <Pop at={24.5} x={0} y={320} w={420} h={260} from="left">
        <Card style={{ background: "#E7E9F0", position: "relative", overflow: "hidden" }}>
          <div style={{ position: "relative", width: 300, height: 200 }}>
            <div style={{ position: "absolute", left: 20, top: 10 }}>
              <I.Sun size={150} frame={frame} />
            </div>
            <div style={{ position: "absolute", left: 40 + (1 - cover) * 200, top: 40 }}>
              <I.Cloud size={240} fill={ACCENTS.grey} />
            </div>
          </div>
        </Card>
      </Pop>
      <Pop at={26.8} x={496} y={320} w={440} h={260} from="right">
        <Card style={{ flexDirection: "column", gap: 0, background: "#FFF3E2" }}>
          <I.ChaiCup size={100} frame={frame} />
          <Label size={44}><span style={{ whiteSpace: "nowrap" }}>WARM + SWEET</span></Label>
        </Card>
      </Pop>
      <Pop at={28.85} x={218} y={615} w={500} h={110} rotate={-3}>
        <Sticker bg={ACCENTS.leaf}>{"QUICK LIFT ↑"}</Sticker>
      </Pop>
    </Scene>
  );
};

const PakoraScene = () => {
  const { frame } = useT();
  return (
    <Scene def={ScS("pakora")}>
      <Pop at={29.75} x={150} y={0} w={636} h={330} from="up">
        <Card style={{ flexDirection: "column", gap: 0 }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 10 }}>
            <I.Pakoras size={220} />
            <I.ChaiCup size={110} frame={frame} />
          </div>
          <Label size={60}>PAKORAS</Label>
        </Card>
      </Pop>
      <Pop at={31.1} x={0} y={380} w={400} h={200} from="left">
        <Card style={{ background: COLORS.pale }}>
          <I.SaltShaker size={120} />
          <Label size={54}>SALTY</Label>
        </Card>
      </Pop>
      <Pop at={31.9} x={418} y={430} w={100} h={100}>
        <Label size={110}>+</Label>
      </Pop>
      <Pop at={32.3} x={536} y={380} w={400} h={200} from="right">
        <Card style={{ background: "#FFF3E2" }}>
          <I.SugarCube size={110} />
          <Label size={54}>SWEET</Label>
        </Card>
      </Pop>
      <Pop at={34.2} x={168} y={630} w={600} h={100} rotate={-3}>
        <Stamp text="= CONTRAST" size={70} color={COLORS.indigo} />
      </Pop>
    </Scene>
  );
};

const SlowScene = () => {
  const { frame, t } = useT();
  const crawl = interpolate(t, [36.7, 39], [0, 60], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <Scene def={ScS("slow")}>
      <Pop at={35.2} x={0} y={10} w={200} h={200}>
        <Badge n={4} />
      </Pop>
      <Pop at={36.7} x={236} y={0} w={700} h={220} from="right">
        <Card>
          <div style={{ transform: `translateX(${crawl - 30}px)` }}>
            <I.Snail size={170} />
          </div>
          <Label size={68}>SLOW DOWN</Label>
        </Card>
      </Pop>
      <Pop at={37.75} x={0} y={260} w={480} h={250} from="up">
        <Card style={{ gap: 20 }}>
          <I.Calendar size={150} />
          <Label size={58}>PLANS</Label>
        </Card>
      </Pop>
      <Pop at={38.4} x={500} y={320} w={436} h={130} rotate={-10}>
        <Stamp text="CANCELLED" size={64} />
      </Pop>
      <Pop at={40.45} x={0} y={570} w={430} h={150} from="left">
        <Sticker bg={COLORS.pale}>
          <I.Armchair size={90} />
          {"SIT ✓"}
        </Sticker>
      </Pop>
      <Pop at={41.75} x={480} y={570} w={456} h={150} from="right">
        <Sticker bg={ACCENTS.gold}>
          <I.YumFace size={90} frame={frame} />
          {"TASTE ✓"}
        </Sticker>
      </Pop>
    </Scene>
  );
};

const RecapScene = () => {
  const { frame, t } = useT();
  const strike = interpolate(t, [43.6, 44.0], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <Scene def={ScS("recap")}>
      <Pop at={42.75} x={118} y={0} w={700} h={300} from="up">
        <Card style={{ position: "relative" }}>
          <I.ChaiCup size={160} frame={frame} />
          <div style={{ position: "relative" }}>
            <Label size={62}>
              {"IT'S NOT JUST"}
              <br />
              <span style={{ color: COLORS.indigo }}>THE CHAI</span>
            </Label>
            <div
              style={{
                height: 10,
                marginTop: 10,
                width: `${strike * 100}%`,
                background: ACCENTS.hot,
                borderRadius: 6,
              }}
            />
          </div>
        </Card>
      </Pop>
      {(
        [
          [44.7, 0, "RAIN", <I.Cloud key="r" size={150} />, COLORS.pale],
          [45.45, 328, "SMELL", <I.Nose key="n" size={140} frame={frame} />, ACCENTS.glass],
          [46.55, 656, "YOU", <I.Heart key="h" size={140} frame={frame} />, "#FBE3E6"],
        ] as const
      ).map(([at, x, name, icon, bg]) => (
        <Pop key={name} at={at} x={x} y={370} w={280} h={280}>
          <Circle size={270} bg={bg}>
            {icon}
            <div style={{ fontSize: 46, fontWeight: 900 }}>{name}</div>
          </Circle>
        </Pop>
      ))}
    </Scene>
  );
};

const CtaScene = () => {
  const { frame, fps, t } = useT();
  const tap = spring({ frame: frame - Math.round(48.05 * fps), fps, config: { damping: 8 } });
  const press = t > 47.95 && t < 48.25 ? 0.92 : 1;
  const followed = t >= 48.1;
  return (
    <Scene def={ScS("cta")}>
      <Pop at={47.5} x={68} y={20} w={800} h={360} from="up">
        <Card style={{ flexDirection: "column", gap: 24, padding: "30px 32px" }}>
          <Sub size={40}>LIKED THIS?</Sub>
          <div
            style={{
              background: followed ? COLORS.indigo : COLORS.ink,
              color: COLORS.bg,
              borderRadius: 999,
              padding: "18px 50px",
              fontSize: 76,
              whiteSpace: "nowrap",
              fontWeight: 900,
              transform: `scale(${press})`,
              boxShadow: `0 10px 0 ${COLORS.lavender}`,
            }}
          >
            {followed ? "FOLLOWING ✓" : "+ FOLLOW"}
          </div>
        </Card>
      </Pop>
      <div
        style={{
          position: "absolute",
          left: interpolate(tap, [0, 1], [900, 560]),
          top: interpolate(tap, [0, 1], [520, 250]),
          opacity: t > 47.6 ? 1 : 0,
        }}
      >
        <I.Cursor size={120} />
      </div>
      <Pop at={48.5} x={118} y={440} w={700} h={130} rotate={-3}>
        <Sticker>
          <I.Flask size={78} frame={frame} />
          MORE EVERYDAY SCIENCE
        </Sticker>
      </Pop>
      <Pop at={49.0} x={0} y={590} w={160} h={160} rotate={-10}>
        <I.Bell size={130} frame={frame} />
      </Pop>
      <Pop at={49.3} x={740} y={590} w={196} h={150} rotate={8}>
        <I.ChaiCup size={110} frame={frame} />
      </Pop>
    </Scene>
  );
};

// ---------- sound ----------

type Sfx = { t: number; kind: "whoosh" | "pop" | "hit" };
const SFX: Sfx[] = scenesData.sfx as Sfx[];
const SFX_VOL = { whoosh: 0.45, pop: 0.5, hit: 0.4 };
const SFX_LEAD = { whoosh: 0.18, pop: 0.02, hit: 0.02 }; // start a bit early so the peak lands on the cut

const Sound: React.FC = () => {
  const { fps, durationInFrames } = useVideoConfig();
  const end = durationInFrames;
  return (
    <>
      <Audio src={staticFile(`reels/${SLUG}/voice.mp3`)} />
      <Audio
        src={staticFile(`reels/${SLUG}/music.mp3`)}
        volume={(f) =>
          interpolate(f, [0, fps, end - fps * 1.2, end], [0, 0.08, 0.08, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })
        }
      />
      <Audio
        src={staticFile(`reels/${SLUG}/rain.mp3`)}
        volume={(f) =>
          interpolate(f, [0, fps * 0.3, fps * 3, fps * 4.5, end - fps, end], [0, 0.22, 0.22, 0.07, 0.07, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })
        }
      />
      {SFX.map((s, i) => (
        <Sequence key={i} from={Math.max(0, Math.round((s.t - SFX_LEAD[s.kind]) * fps))} durationInFrames={Math.round(1.5 * fps)}>
          <Audio src={staticFile(`reels/${SLUG}/${s.kind}.mp3`)} volume={SFX_VOL[s.kind]} />
        </Sequence>
      ))}
    </>
  );
};

// ---------- composition ----------

export const ChaiInTheRain: React.FC = () => {
  const { t } = useT();
  const scene = SCENES.find((s) => t >= s.start && t < s.end) ?? SCENES[SCENES.length - 1];
  return (
    <AbsoluteFill style={{ background: COLORS.bg }}>
      <RainBackground />
      <Hook />
      <NoseScene />
      <AromaScene />
      <TempScene />
      <MoodScene />
      <PakoraScene />
      <SlowScene />
      <RecapScene />
      <CtaScene />
      <Captions words={WORDS} bottomOffset={720} />
      <MascotTiles top={1260} highlight={scene.host} expressions={{ [scene.host]: scene.expr }} />
      <Sound />
    </AbsoluteFill>
  );
};
