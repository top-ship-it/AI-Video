import React from 'react';
import {AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ANTON, HYPE, POPPINS} from '../components/Hype';
import {FlashAt, GradeV2, LetterSlam, LightLeaks, OSD, RewindMontage, Sticker, TypeSub, VHSOverlay} from '../components/HypeV2';
import {
  BeatPulse, Blink, CAVEAT, Callout, CapWord, ChapterPop, FreezeShot, JMONO, LocationPin, LowerThird, ModernCaptions, OpenTitle,
  PolaroidStack, RampShot, Shot, Triptych, WhipIn,
} from '../components/Doc';
import faces from '../../reels/top-grill-doc/faces.json';
import captions from '../../reels/top-grill-doc/captions.json';

// "The Making of Top Grills" v3: same clean footage as v2 (red-kurta man excluded everywhere), rebuilt for energy:
// auto-reframed presenter takes, modern word-by-word captions, chapter pops over moving footage,
// beat-locked montage cuts with whips, Topgrills Material Warehouse location pins, stronger grade.

const FPS = 30;
const C = (id: string) => `reels/top-grill-doc/clips/${id}.mp4`;
const SP = (id: string) => `reels/top-grill-doc/clips/${id}.speech.m4a`;
const M = (n: string) => `reels/top-grill-doc/music/${n}.mp3`;
const SFX = (n: string) => `reels/top-grill-bts/v2/${n}.mp3`;
const f = (s: number) => Math.round(s * FPS);
const CL = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const PLACE = 'Topgrills Material Warehouse';

// music beat periods (measured with scripts/beats.py)
const MB = 0.7438; // "Motivating Mornings", drop on the beat at 12.107 s
const DB = 0.4446; // "Dreaming Big", first beat 4.400 s
const SB = 0.8001; // "Smile", first beat 4.460 s

type Cue = 'm' | 'd' | 's';
type Item = {
  id?: string;
  d: number;
  v: (dur: number) => React.ReactNode;
  o?: (dur: number) => React.ReactNode;
  amb?: {id: string; at: number; vol?: number};
  whip?: 1 | -1;
  blink?: boolean;
  flash?: boolean;
  sfx?: {n: string; v: number; off?: number}[];
  rec?: boolean;
  pulse?: Cue;
  nobug?: boolean;
};

// ---------- auto-reframe: a virtual camera operator that keeps the presenter framed ----------
type Track = {cx: number[]; cy: number[]};
const TRACKS = faces as Record<string, Track>;
const TrackShot: React.FC<{clip: string; at: number; dur: number; z: number; ty?: number; lockAt?: number; trackFrom?: number}> = ({
  clip, at, dur, z, ty = 0.36, lockAt, trackFrom,
}) => {
  const fr = useCurrentFrame();
  const tr = TRACKS[clip];
  let srcT = at + fr / FPS;
  if (lockAt !== undefined) srcT = lockAt;
  if (trackFrom !== undefined && srcT < trackFrom) srcT = trackFrom;
  const i = Math.max(0, Math.min(tr.cx.length - 1, Math.round(srcT * FPS)));
  const zz = z * (1 + 0.035 * (fr / dur));
  const left = Math.min(Math.max(tr.cx[i] - 0.5 / zz, 0), 1 - 1 / zz);
  const top = Math.min(Math.max(tr.cy[i] - ty / zz, 0), 1 - 1 / zz);
  return (
    <AbsoluteFill style={{overflow: 'hidden', background: '#000'}}>
      <OffthreadVideo src={staticFile(C(clip))} startFrom={Math.round(at * FPS)} muted
        style={{position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, transformOrigin: '0 0',
          transform: `translate(${-left * 1080 * zz}px, ${-top * 1920 * zz}px) scale(${zz})`}} />
    </AbsoluteFill>
  );
};

// ---------- overlays ----------
const Handwrite: React.FC<{text: string; x: number; y: number; rot?: number; size?: number}> = ({text, x, y, rot = -4, size = 84}) => {
  const fr = useCurrentFrame();
  return (
    <div style={{position: 'absolute', left: x, top: y, fontFamily: CAVEAT, fontWeight: 700, fontSize: size, color: HYPE.yellow, transform: `rotate(${rot}deg)`,
      textShadow: '0 3px 10px rgba(0,0,0,0.85)', whiteSpace: 'nowrap'}}>{text.slice(0, Math.floor(fr * 1.5))}</div>
  );
};

const BigLines: React.FC<{lines: string[]; sub: string; top?: number}> = ({lines, sub, top = 560}) => {
  const fr = useCurrentFrame();
  const {fps} = useVideoConfig();
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{background: 'linear-gradient(180deg, rgba(0,0,0,0) 20%, rgba(0,0,0,0.5) 40%, rgba(0,0,0,0.5) 62%, rgba(0,0,0,0) 80%)'}} />
      <div style={{position: 'absolute', left: 80, right: 80, top}}>
        {lines.map((l, i) => {
          const s = spring({frame: fr - i * 8, fps, config: {damping: 13, mass: 0.5}});
          return (
            <div key={i} style={{overflow: 'hidden'}}>
              <div style={{fontFamily: ANTON, fontSize: 150, lineHeight: 1.02, color: i === lines.length - 1 ? HYPE.yellow : '#fff',
                transform: `translateY(${(1 - s) * 105}%)`, textShadow: '0 8px 30px rgba(0,0,0,0.45)'}}>{l}</div>
            </div>
          );
        })}
        <div style={{fontFamily: POPPINS, fontWeight: 700, fontSize: 46, color: '#fff', marginTop: 16, opacity: interpolate(fr, [24, 34], [0, 1], CL),
          textShadow: '0 3px 12px rgba(0,0,0,0.8)'}}>{sub}</div>
      </div>
    </AbsoluteFill>
  );
};

const Row: React.FC<{icon: string; text: string; delay: number}> = ({icon, text, delay}) => {
  const fr = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: fr - delay, fps, config: {damping: 14}});
  return (
    <div style={{display: 'flex', alignItems: 'center', gap: 22, opacity: s, transform: `translateX(${(1 - s) * -60}px)`}}>
      <div style={{width: 64, height: 64, borderRadius: 16, background: HYPE.yellow, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 36, flexShrink: 0}}>{icon}</div>
      <div style={{fontFamily: POPPINS, fontWeight: 700, fontSize: 40, color: '#fff', lineHeight: 1.2}}>{text}</div>
    </div>
  );
};

const EndCard: React.FC = () => {
  const fr = useCurrentFrame();
  const {fps} = useVideoConfig();
  const lg = spring({frame: fr, fps, config: {damping: 11, mass: 0.7}});
  const a = spring({frame: fr - 10, fps, config: {damping: 14}});
  const shine = interpolate(fr, [8, 40], [-40, 140], CL);
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 30%, rgba(30,26,18,0.82), rgba(5,5,7,0.94) 70%)'}} />
      <div style={{position: 'absolute', left: 0, right: 0, top: 230, display: 'flex', justifyContent: 'center'}}>
        <Img src={staticFile('brand/logo.png')} style={{width: 330, height: 363, objectFit: 'contain', transform: `scale(${0.6 + 0.4 * lg}) rotate(${(1 - lg) * -12}deg)`, opacity: lg,
          filter: 'drop-shadow(0 18px 40px rgba(0,0,0,0.7))'}} />
      </div>
      <div style={{position: 'absolute', left: 0, right: 0, top: 640, textAlign: 'center', opacity: a, transform: `translateY(${(1 - a) * 40}px)`}}>
        <div style={{fontFamily: ANTON, fontSize: 150, lineHeight: 1, letterSpacing: 2,
          backgroundImage: `linear-gradient(100deg, #fff 0%, #fff ${shine - 12}%, #e8c27a ${shine}%, #fff ${shine + 12}%, #fff 100%)`,
          WebkitBackgroundClip: 'text', color: 'transparent'}}>TOP GRILLS</div>
        <div style={{fontFamily: CAVEAT, fontWeight: 700, fontSize: 70, color: HYPE.yellow, marginTop: 6}}>Asli ad jald aa raha hai… 👀</div>
      </div>
      <div style={{position: 'absolute', left: 110, right: 80, top: 960, display: 'flex', flexDirection: 'column', gap: 30}}>
        <Row icon="📞" text="+91 74879 70605" delay={26} />
        <Row icon="🌐" text="topgrills.in" delay={32} />
        <Row icon="📸" text="@topgrillsindia" delay={38} />
        <Row icon="📍" text="601, Capitol Icon, Sargasan, Gandhinagar, Gujarat" delay={44} />
      </div>
    </AbsoluteFill>
  );
};

const REWIND = ['6505:4', '6563:5', '6531:2', '6530:2', '6550:2', '6546:3', '6585:6', '6640:5', '6599:2', '6602:2', '6571:2', '6638:2', '6541:8', '6547:1']
  .map((s) => ({src: C(s.split(':')[0]), t: Number(s.split(':')[1])}));

// ---------- the film ----------
const ITEMS: Item[] = [
  // COLD OPEN: no ad lines revealed, just a teaser
  {d: 2.4, v: (d) => <TrackShot clip="6501" at={4.6} dur={f(d)} z={1.6} ty={0.32} trackFrom={5.85} />, o: () => <Handwrite text="Shoot day… 🎬" x={90} y={330} size={96} />,
    rec: true, sfx: [{n: 'shutter', v: 0.7}]},
  {d: 2.6, v: (d) => <Shot src={C('6498')} at={3.2} dur={f(d)} zoom={[1.3, 1.38]} origin="72% 45%" />, o: () => <Handwrite text="Line yaad ho gayi? 😬" x={70} y={330} size={92} rot={-3} />,
    rec: true, whip: 1, sfx: [{n: 'swoosh', v: 0.5, off: -3}]},
  {d: 2.4, v: (d) => <TrackShot clip="6501" at={12.0} dur={f(d)} z={1.6} ty={0.32} trackFrom={11.8} />, o: () => <Handwrite text="Ad ki line? Secret hai 🤫" x={60} y={330} size={88} rot={-4} />,
    rec: true, whip: -1, sfx: [{n: 'sweep', v: 0.5, off: -3}]},
  {d: 1.6, v: (d) => <FreezeShot src={C('6501')} at={15.5} dur={f(d)} bw />, o: () => <Handwrite text="Par BTS dikhate hain! 👀" x={70} y={1430} size={88} rot={-3} />,
    sfx: [{n: 'scratch', v: 0.8}], nobug: true},
  {d: 1.4, v: () => <RewindMontage snaps={REWIND} step={3} />, o: () => <VHSOverlay stamp="SUBAH SE SHURU" />, sfx: [{n: 'rewind', v: 0.75}, {n: 'riser', v: 0.7, off: 0}], nobug: true},
  // TITLE on the music drop, over the pyramid speed-build
  {id: 'title', d: 4 * MB, v: (d) => <RampShot src={C('6596')} dur={f(d)} points={[[0, 0.2], [4 * MB, 20]]} zoom={[1.1, 1.2]} />,
    o: () => <><AbsoluteFill style={{background: 'rgba(0,0,0,0.38)'}} /><OpenTitle lines={['THE MAKING OF', 'TOP GRILLS']} tag="SHOOT DAY · FULL MASTI · ZERO TENSION" /><Sequence from={22}><LocationPin name={PLACE} sub="SHOOT DAY" top={1330} /></Sequence></>,
    flash: true, sfx: [{n: 'impact', v: 0.8}], pulse: 'm', nobug: true},

  // 01 LOCATION
  {id: 'ch1', d: 4 * MB, v: (d) => <Shot src={C('6541')} at={7.0} dur={f(d)} zoom={[1.08, 1.16]} />, o: (d) => <ChapterPop top={250} n={1} title="LOCATION" sub="Sahi jagah ki talaash 📍" dur={d} />,
    whip: 1, sfx: [{n: 'swoosh', v: 0.55, off: -3}], pulse: 'm'},
  {d: 4 * MB, v: (d) => <Shot src={C('6638')} at={0.0} dur={f(d)} zoom={[1.04, 1.14]} />, o: () => <LocationPin name={PLACE} sub="YAHIN HOGA SHOOT" top={320} />,
    whip: -1, sfx: [{n: 'sweep', v: 0.5, off: -3}], amb: {id: '6638', at: 0, vol: 0.2}, pulse: 'm'},
  {d: 4 * MB, v: (d) => <Shot src={C('6571')} at={0.3} dur={f(d)} zoom={[1.06, 1.14]} />, o: () => <Handwrite text="team aa gayi! 🔥" x={90} y={330} />,
    whip: 1, sfx: [{n: 'swoosh', v: 0.5, off: -3}], amb: {id: '6571', at: 0.3, vol: 0.2}, pulse: 'm'},
  {d: 4 * MB, v: (d) => <Shot src={C('6547')} at={0.0} dur={f(d)} zoom={[1.3, 1.4]} origin="55% 45%" />, o: () => <LowerThird name="SET 01" role={PLACE.toUpperCase()} top={1040} />,
    whip: -1, sfx: [{n: 'sweep', v: 0.5, off: -3}], amb: {id: '6547', at: 0, vol: 0.2}, pulse: 'm'},

  // 02 SCRIPT
  {id: 'ch2', d: 4 * MB, v: (d) => <Shot src={C('6602')} at={0.5} dur={f(d)} zoom={[1.06, 1.14]} />, o: (d) => <ChapterPop top={250} n={2} title="SCRIPT" sub="Padho, phir padho, phir se padho 😅" dur={d} />,
    whip: 1, sfx: [{n: 'swoosh', v: 0.55, off: -3}], pulse: 'm'},
  {d: 6 * MB, v: (d) => <Triptych dur={f(d)} items={[{src: C('6523'), at: 1.0, label: 'READ'}, {src: C('6552'), at: 1.0, label: 'RE-READ'}, {src: C('6554'), at: 0.5, label: 'RE-RE-READ'}]} />,
    sfx: [{n: 'sweep', v: 0.45, off: -3}], pulse: 'm', nobug: true},
  {id: 'tension', d: 6 * MB, v: (d) => <Shot src={C('6506')} at={2.6} dur={f(d)} zoom={[1.08, 1.14]} />, o: () => <Handwrite text="ye line change karo! ✍️" x={70} y={330} size={86} rot={-4} />, whip: -1, sfx: [{n: 'swoosh', v: 0.4, off: -3}], pulse: 'm'},
  {d: 4 * MB, v: (d) => <Shot src={C('6533')} at={2.0} dur={f(d)} zoom={[1.06, 1.14]} />, o: () => <Handwrite text="final final draft 😂" x={110} y={340} rot={-6} />,
    whip: 1, sfx: [{n: 'sweep', v: 0.45, off: -3}], amb: {id: '6533', at: 2, vol: 0.2}, pulse: 'm'},

  // 03 SET
  {id: 'ch3', d: 4 * MB, v: (d) => <Shot src={C('6599')} at={1.0} dur={f(d)} zoom={[1.06, 1.14]} />, o: (d) => <ChapterPop top={250} n={3} title="THE SET" sub="Maal utaro, set lagao 💪" dur={d} />,
    whip: -1, sfx: [{n: 'swoosh', v: 0.55, off: -3}], pulse: 'm'},
  {d: 4 * MB, v: (d) => <Shot src={C('6640')} at={4.0} dur={f(d)} zoom={[1.06, 1.14]} />, whip: 1, sfx: [{n: 'sweep', v: 0.45, off: -3}], amb: {id: '6640', at: 4, vol: 0.25}, pulse: 'm'},
  {d: 4 * MB, v: (d) => <RampShot src={C('6536')} dur={f(d)} points={[[0, 9.0], [0.5, 9.5], [4 * MB - 0.4, 16.9], [4 * MB, 17.3]]} />, o: () => <OSD text="▶▶ 8X" top={330} />,
    whip: -1, sfx: [{n: 'swoosh', v: 0.45, off: -3}], pulse: 'm'},
  {d: 4 * MB, v: (d) => <Shot src={C('6585')} at={4.6} dur={f(d)} zoom={[1.06, 1.14]} />, o: () => <Callout tx={540} ty={760} lx={300} ly={520} text="grill pipe ✓" delay={6} />,
    whip: 1, sfx: [{n: 'sweep', v: 0.45, off: -3}], amb: {id: '6585', at: 4.6, vol: 0.2}, pulse: 'm'},
  {d: 2 * MB, v: (d) => <Shot src={C('6546')} at={2.6} dur={f(d)} zoom={[1.3, 1.4]} origin="35% 45%" />, blink: true, amb: {id: '6546', at: 2.6, vol: 0.2}, pulse: 'm'},
  {d: 6 * MB, v: () => <PolaroidStack every={Math.round(MB * FPS)} items={[{src: C('6536'), at: 16.5, caption: 'pyramid ✓'}, {src: C('6599'), at: 2.0, caption: 'maal aa gaya ✓'},
    {src: C('6603'), at: 9.5, caption: 'lights ✓'}, {src: C('6616'), at: 0.5, caption: 'camera ✓'}]} />,
    sfx: [0, 1, 2, 3].map((k) => ({n: 'shutter', v: 0.8, off: Math.round(k * MB * FPS)})), nobug: true},

  // 04 ACTION
  {id: 'ch4', d: 4 * MB, v: (d) => <Shot src={C('6541')} at={10.7} dur={f(d)} zoom={[1.1, 1.18]} />, o: (d) => <ChapterPop top={250} n={4} title="ACTION" sub="Lights on, camera ready! 🎬" dur={d} />,
    whip: 1, sfx: [{n: 'swoosh', v: 0.55, off: -3}], pulse: 'm'},
  {d: MB, v: (d) => <Shot src={C('6551')} at={3.0} dur={f(d)} zoom={[1.25, 1.35]} />, o: () => <LetterSlam lines={[{text: 'LIGHTS'}]} size={200} top={560} stagger={0} />, blink: true, sfx: [{n: 'shutter', v: 0.7}]},
  {d: MB, v: (d) => <Shot src={C('6616')} at={0.3} dur={f(d)} zoom={[1.15, 1.25]} origin="65% 45%" />, o: () => <LetterSlam lines={[{text: 'CAMERA'}]} size={200} top={560} stagger={0} rotate={3} />, blink: true, sfx: [{n: 'shutter', v: 0.7}]},
  {d: 2 * MB, v: (d) => <Shot src={C('6539')} at={3.0} dur={f(d)} zoom={[1.3, 1.4]} />, o: () => <LetterSlam lines={[{text: 'ACTION!', red: true}]} size={230} top={540} stagger={0} rotate={-5} />,
    flash: true, sfx: [{n: 'clapper', v: 1.0}, {n: 'boom', v: 0.5}]},
  {id: 'take1', d: 3.2, v: (d) => <TrackShot clip="6530" at={0.0} dur={f(d)} z={1.45} />, o: () => <><LowerThird name="THE HERO" role="CAMERA PE APNA BHAI" top={330} /><Sequence from={30}><Handwrite text="Take 1… 🎬" x={90} y={1430} size={90} /></Sequence></>, rec: true, pulse: 'm'},
  {d: 3.9, v: (d) => <TrackShot clip="6545" at={0.2} dur={f(d)} z={1.4} trackFrom={0.9} />, o: () => <Handwrite text="Line? Ad mein sunna 🤫" x={70} y={1430} size={86} rot={-3} />, rec: true, pulse: 'm'},
  {id: 'take2', d: 3.35, v: (d) => <TrackShot clip="6531" at={0.0} dur={f(d)} z={1.25} />, o: () => <Handwrite text="Take 2… 😅" x={90} y={1430} size={90} />, rec: true, pulse: 'm'},
  {id: 'take3', d: 4.84, v: (d) => <TrackShot clip="6563" at={1.4} dur={f(d)} z={1.5} />, o: () => <Handwrite text="Take 3… thoda aur energy! ⚡" x={50} y={1430} size={78} rot={-3} />, rec: true, pulse: 'm'},
  {d: 3.0, v: (d) => <Shot src={C('6548')} at={8.0} dur={f(d)} zoom={[1.45, 1.55]} origin="45% 55%" />, rec: true, pulse: 'm'},
  {id: 'take4', d: 4.25, v: (d) => <Shot src={C('6550')} at={0.6} dur={f(d)} zoom={[1.3, 1.4]} origin="50% 45%" />, o: () => <Handwrite text="Ab aayega maza! 🔥" x={90} y={1430} size={88} />, rec: true, pulse: 'm'},
  {id: 'take5', d: 5.0, v: (d) => <TrackShot clip="6505" at={2.5} dur={f(d)} z={1.35} lockAt={3.3} />, o: () => <Sequence from={40}><Handwrite text="Perfect! Take OK 👌" x={90} y={1430} size={92} /></Sequence>, rec: true, pulse: 'm', sfx: [{n: 'pop', v: 0.6, off: 40}]},

  // 05 SET 02 (Dreaming Big, faster cuts)
  {id: 'ch5', d: 8 * DB, v: (d) => <Shot src={C('6573')} at={0.5} dur={f(d)} zoom={[1.06, 1.14]} />,
    o: (d) => <><ChapterPop top={250} n={5} title="SET 02" sub="Naya set, nayi energy ⚡" dur={d} /><Sequence from={16}><LocationPin name={PLACE} sub="SET 02" top={1300} /></Sequence></>,
    whip: 1, flash: true, sfx: [{n: 'impact', v: 0.5}, {n: 'swoosh', v: 0.5, off: -3}], pulse: 'd'},
  {d: 8 * DB, v: (d) => <Shot src={C('6570')} at={0.0} dur={f(d)} zoom={[1.08, 1.16]} />, o: () => <LowerThird name="SCRIPT CHECK" role="LAST MINUTE REVISION" top={1040} />,
    whip: -1, sfx: [{n: 'sweep', v: 0.45, off: -3}], amb: {id: '6570', at: 0, vol: 0.25}, pulse: 'd'},
  {d: 8 * DB, v: (d) => <RampShot src={C('6572')} dur={f(d)} points={[[0, 0], [0.4, 0.4], [8 * DB - 0.3, 11.6], [8 * DB, 12.0]]} />, o: () => <OSD text="▶▶ 6X" top={330} />,
    whip: 1, sfx: [{n: 'swoosh', v: 0.45, off: -3}], pulse: 'd'},
  {d: 4 * DB, v: (d) => <Shot src={C('6603')} at={8.6} dur={f(d)} zoom={[1.06, 1.12]} />, o: () => <Callout tx={300} ty={560} lx={640} ly={360} text="softbox on" delay={3} />, blink: true, pulse: 'd'},
  {d: 4 * DB, v: (d) => <Shot src={C('6615')} at={0.5} dur={f(d)} zoom={[1.1, 1.18]} />, blink: true, amb: {id: '6615', at: 0.5, vol: 0.2}, pulse: 'd'},
  {d: 4 * DB, v: (d) => <Shot src={C('6616')} at={5.0} dur={f(d)} zoom={[1.3, 1.4]} origin="50% 45%" />, blink: true, rec: true, pulse: 'd'},
  {d: 8 * DB, v: (d) => <Shot src={C('6614')} at={2.4} dur={f(d)} zoom={[1.3, 1.4]} origin="45% 40%" />, o: () => <LowerThird name="ON CAMERA" role="PALLET ROOM WALA SET" top={1040} />,
    whip: -1, sfx: [{n: 'sweep', v: 0.45, off: -3}], rec: true, amb: {id: '6614', at: 2.4, vol: 0.25}, pulse: 'd'},
  {d: 4 * DB, v: (d) => <Shot src={C('6620')} at={3.0} dur={f(d)} zoom={[1.08, 1.16]} />, blink: true, amb: {id: '6620', at: 3, vol: 0.2}, pulse: 'd'},
  {d: 8 * DB, v: (d) => <Shot src={C('6629')} at={0.2} dur={f(d)} zoom={[1.06, 1.14]} />, o: () => <Handwrite text="ab ho jayega pakka! 😎" x={80} y={330} rot={-4} size={76} />,
    whip: 1, sfx: [{n: 'swoosh', v: 0.45, off: -3}], amb: {id: '6629', at: 0.2, vol: 0.25}, pulse: 'd'},

  // 06 BLOOPERS (Smile)
  {id: 'bloop', d: 2 * SB, v: (d) => <FreezeShot src={C('6580')} at={4.2} dur={f(d)} bw />, o: () => <LetterSlam lines={[{text: 'BLOOPERS', hl: true}]} size={190} top={560} stagger={1} />,
    flash: true, sfx: [{n: 'scratch', v: 0.8}], nobug: true},
  {id: 'nahibola', d: 2.0, v: (d) => <TrackShot clip="6531" at={3.2} dur={f(d)} z={1.3} />},
  {d: 1.6, v: (d) => <FreezeShot src={C('6531')} at={4.6} dur={f(d)} />, o: () => <Sticker emoji="😅" x={700} y={560} size={170} delay={2} />, sfx: [{n: 'pop', v: 0.6}]},
  {d: 4 * SB, v: (d) => <Shot src={C('6580')} at={3.0} dur={f(d)} zoom={[1.08, 1.14]} />, o: () => <Sticker emoji="🤦" x={110} y={330} size={160} delay={10} />,
    whip: 1, sfx: [{n: 'swoosh', v: 0.45, off: -3}], amb: {id: '6580', at: 3, vol: 0.35}},
  {d: 4 * SB, v: (d) => <Shot src={C('6622')} at={2.2} dur={f(d)} zoom={[1.1, 1.18]} />, o: () => <TypeSub text="Bas ek aur take… please 🙏" top={1060} />,
    whip: -1, sfx: [{n: 'sweep', v: 0.45, off: -3}], amb: {id: '6622', at: 2.2, vol: 0.35}},
  {d: 3 * SB, v: (d) => <Shot src={C('6601')} at={3.0} dur={f(d)} zoom={[1.0, 1.05]} />, o: () => <Handwrite text="phone ulta pakda tha 🙃" x={70} y={330} rot={-3} size={74} />,
    whip: 1, sfx: [{n: 'swoosh', v: 0.45, off: -3}], amb: {id: '6601', at: 3, vol: 0.3}},
  {d: 3 * SB, v: (d) => <Shot src={C('6619')} at={5.6} dur={f(d)} zoom={[1.05, 1.12]} />, o: () => <Handwrite text="lunch kab hai? 🍛" x={120} y={330} rot={-5} />,
    whip: -1, sfx: [{n: 'sweep', v: 0.45, off: -3}], amb: {id: '6619', at: 5.6, vol: 0.3}},
  {id: 'cut', d: 1.3, v: (d) => <Shot src={C('6559')} at={5.2} dur={f(d)} zoom={[1.1, 1.15]} />, blink: true},

  // OUTRO (Dreaming Big)
  {id: 'outro', d: 10 * DB, v: (d) => <Shot src={C('6640')} at={8.3} dur={f(d)} zoom={[1.0, 1.12]} />,
    o: () => <BigLines lines={['EK DIN.', 'DO SETS.', 'EK TEAM.']} sub="Thank you, Team Top Grills ❤️" top={520} />, whip: 1, sfx: [{n: 'swoosh', v: 0.5, off: -3}], pulse: 'd'},
  {d: 7.0, v: (d) => <AbsoluteFill style={{filter: 'blur(16px)', transform: 'scale(1.1)'}}><Shot src={C('6596')} at={10.0} dur={f(d)} /></AbsoluteFill>, o: () => <EndCard />,
    flash: true, sfx: [{n: 'impact', v: 0.7}, {n: 'pop', v: 0.5, off: 26}, {n: 'pop', v: 0.5, off: 32}, {n: 'pop', v: 0.5, off: 38}, {n: 'pop', v: 0.5, off: 44}, {n: 'bell', v: 0.5, off: 60}], nobug: true},
];

// cumulative-second starts (no rounding drift against the beat grid)
const STARTS: number[] = [];
let acc = 0;
for (const it of ITEMS) {
  STARTS.push(f(acc));
  acc += it.d;
}
export const TOP_GRILLS_MAKING_V4_FRAMES = f(acc);
const at = (i: number) => STARTS[i];
const dur = (i: number) => (i + 1 < ITEMS.length ? STARTS[i + 1] : TOP_GRILLS_MAKING_V4_FRAMES) - STARTS[i];
const idx = (id: string) => {
  const i = ITEMS.findIndex((it) => it.id === id);
  if (i < 0) throw new Error(`no item ${id}`);
  return i;
};

// dialogue (cleaned speech) + modern captions
type Talk = {item: string; src: string; from: number; dur: number; cap: string};
const TALKS: Talk[] = [
  {item: 'nahibola', src: SP('6531'), from: 3.2, dur: 3.6, cap: 'nahibola'},
  {item: 'cut', src: SP('6559'), from: 5.2, dur: 1.3, cap: 'cut'},
];
const CAPS = captions as Record<string, CapWord[]>;

// music cues; each starts on a beat of its track, so montage cuts (multiples of the beat) land on beats
const CUES: {src: string; from: number; to: number; start: number; vol: number; beat?: number; kind?: Cue}[] = [
  {src: M('discover'), from: 0, to: at(idx('title')) - f(2 * MB) + 12, start: 0, vol: 0.7},
  {src: M('motivating'), from: at(idx('title')) - f(2 * MB), to: at(idx('ch5')) + 6, start: 12.107 - 2 * MB, vol: 0.8, beat: MB, kind: 'm'},
  {src: M('dreaming'), from: at(idx('ch5')), to: at(idx('bloop')) + 6, start: 4.4 + 8 * DB, vol: 0.8, beat: DB, kind: 'd'},
  {src: M('smile'), from: at(idx('bloop')), to: at(idx('outro')) + 6, start: 4.46 + 8 * SB, vol: 0.75, beat: SB, kind: 's'},
  {src: M('dreaming'), from: at(idx('outro')), to: TOP_GRILLS_MAKING_V4_FRAMES, start: 4.4 + 58 * DB, vol: 0.8, beat: DB, kind: 'd'},
];
const cueFor = (k: Cue, abs: number) => CUES.find((c) => c.kind === k && abs >= c.from && abs < c.to) ?? CUES.find((c) => c.kind === k)!;
const talkWindows = TALKS.map((t) => [at(idx(t.item)), at(idx(t.item)) + f(t.dur)]);
const duck = (abs: number) => (talkWindows.some(([a, b]) => abs >= a - 8 && abs < b + 8) ? 0.25 : 1);

const Music: React.FC = () => (
  <>
    {CUES.map((c, i) => {
      const len = c.to - c.from;
      return (
        <Sequence key={i} from={c.from} durationInFrames={len}>
          <Audio src={staticFile(c.src)} startFrom={f(c.start)}
            volume={(fr) => c.vol * duck(c.from + fr) * interpolate(fr, [0, 10, len - 12, len], [0, 1, 1, 0], CL)} />
        </Sequence>
      );
    })}
  </>
);

const RecOverlay: React.FC = () => {
  const fr = useCurrentFrame();
  const on = Math.floor(fr / 15) % 2 === 0;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <div style={{position: 'absolute', left: 60, top: 150, display: 'flex', alignItems: 'center', gap: 12, fontFamily: JMONO, fontWeight: 700, fontSize: 30, color: '#fff',
        textShadow: '0 2px 8px rgba(0,0,0,0.7)'}}>
        <div style={{width: 22, height: 22, borderRadius: 11, background: HYPE.red, opacity: on ? 1 : 0.2}} /> REC
      </div>
    </AbsoluteFill>
  );
};

const Bug: React.FC = () => (
  <Img src={staticFile('brand/logo.png')} style={{position: 'absolute', right: 46, top: 128, width: 104, height: 114, objectFit: 'contain',
    filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.6))'}} />
);

export const TopGrillsMakingV4: React.FC = () => {
  const flashes = ITEMS.map((it, i) => (it.flash ? at(i) : -1)).filter((x) => x >= 0);
  const leaks = ITEMS.map((it, i) => (it.id && it.id.startsWith('ch') ? at(i) + 2 : -1)).filter((x) => x >= 0);
  return (
    <AbsoluteFill style={{background: '#000'}}>
      {ITEMS.map((it, i) => {
        const d = dur(i);
        let pic = <AbsoluteFill style={{filter: 'contrast(1.1) saturate(1.16) brightness(1.02)'}}>{it.v(d)}</AbsoluteFill>;
        if (it.pulse) {
          const c = cueFor(it.pulse, at(i));
          pic = <BeatPulse beatFrames={c.beat! * FPS} offset={at(i) - c.from}>{pic}</BeatPulse>;
        }
        if (it.whip) pic = <WhipIn dir={it.whip}>{pic}</WhipIn>;
        return (
          <Sequence key={i} from={at(i)} durationInFrames={d}>
            {pic}
            {it.rec && <RecOverlay />}
            {it.o && it.o(d)}
            {it.blink && <Blink />}
            {!it.nobug && <Bug />}
            {it.amb && (
              <Audio src={staticFile(C(it.amb.id))} startFrom={f(it.amb.at)}
                volume={(fr) => (it.amb!.vol ?? 0.25) * interpolate(fr, [0, 4, d - 4, d], [0, 1, 1, 0], CL)} />
            )}
            {(it.sfx ?? []).filter((s) => (s.off ?? 0) >= 0).map((s, k) => (
              <Sequence key={k} from={Math.max(0, s.off ?? 0)} durationInFrames={120}>
                <Audio src={staticFile(SFX(s.n))} volume={s.v} />
              </Sequence>
            ))}
          </Sequence>
        );
      })}
      {/* whoosh SFX placed before a whip need to start a few frames early: shift whole-film sfx with negative offsets */}
      {ITEMS.map((it, i) => (it.sfx ?? []).filter((s) => (s.off ?? 0) < 0).map((s, k) => (
        <Sequence key={`pre${i}-${k}`} from={Math.max(0, at(i) + (s.off ?? 0))} durationInFrames={60}>
          <Audio src={staticFile(SFX(s.n))} volume={s.v} />
        </Sequence>
      )))}
      <GradeV2 />
      {TALKS.map((t, i) => (
        <Sequence key={`t${i}`} from={at(idx(t.item))} durationInFrames={f(t.dur)}>
          <Audio src={staticFile(t.src)} startFrom={f(t.from)}
            volume={(fr) => interpolate(fr, [0, 3, f(t.dur) - 4, f(t.dur)], [0, 1, 1, 0], CL)} />
          <ModernCaptions words={CAPS[t.cap]} top={1440} hand />
        </Sequence>
      ))}
      <FlashAt frames={flashes} len={6} strength={0.7} />
      <LightLeaks frames={leaks} len={20} />
      <Music />
    </AbsoluteFill>
  );
};
