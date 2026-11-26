import React from 'react';
import {AbsoluteFill, Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ANTON, Grade, HYPE, POPPINS} from '../components/Hype';
import {FlashAt, LetterSlam, LightLeaks, OSD, Sticker, TypeSub} from '../components/HypeV2';
import {
  Blink, Callout, ChapterCard, CAVEAT, DialogueSub, FreezeShot, JMONO, LowerThird, OpenTitle, PaperRip, PolaroidStack, RampShot, Shot, Stamp, Triptych,
} from '../components/Doc';

// "The Making of Top Grills": long-form BTS mini-documentary from all 71 clips of "Top grill 2 bts iphone".
// Chapters: cold open (the ad's opening line) → title → Location → Script → Set → Action (takes, his voice)
// → Set 2 → Bloopers → outro + end card.

const FPS = 30;
const C = (id: string) => `reels/top-grill-doc/clips/${id}.mp4`;
const SP = (id: string) => `reels/top-grill-doc/clips/${id}.speech.m4a`;
const M = (n: string) => `reels/top-grill-doc/music/${n}.mp3`;
const SFX = (n: string) => `reels/top-grill-bts/v2/${n}.mp3`;
const f = (s: number) => Math.round(s * FPS);

type Item = {
  id?: string;
  d: number; // seconds
  v: (dur: number) => React.ReactNode; // picture
  o?: (dur: number) => React.ReactNode; // overlays (text, graphics)
  amb?: {id: string; at: number; vol?: number}; // natural sound from the clip
  tr?: 'rip' | 'blink' | 'flash'; // transition INTO this item
  sfx?: {n: string; v: number; off?: number}[];
  rec?: boolean; // camera viewfinder overlay
};

// ---------- small overlays used in the film ----------
const Title: React.FC<{text: string; sub?: string; top?: number}> = ({text, sub, top = 300}) => {
  const fr = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: fr, fps, config: {damping: 15}});
  return (
    <div style={{position: 'absolute', left: 50, right: 50, top, opacity: s, transform: `translateY(${(1 - s) * 40}px)`, background: 'rgba(0,0,0,0.5)', padding: '30px 34px', borderRadius: 18}}>
      <div style={{fontFamily: ANTON, fontSize: 132, lineHeight: 1.02, color: '#fff', whiteSpace: 'pre-line', textShadow: '0 6px 24px rgba(0,0,0,0.65)'}}>{text}</div>
      {sub && <div style={{fontFamily: POPPINS, fontWeight: 700, fontSize: 46, color: HYPE.yellow, marginTop: 14, textShadow: '0 3px 12px rgba(0,0,0,0.8)'}}>{sub}</div>}
    </div>
  );
};

const Handwrite: React.FC<{text: string; x: number; y: number; rot?: number; size?: number}> = ({text, x, y, rot = -4, size = 84}) => {
  const fr = useCurrentFrame();
  const n = Math.floor(fr * 1.4);
  return (
    <div style={{position: 'absolute', left: x, top: y, fontFamily: CAVEAT, fontWeight: 700, fontSize: size, color: HYPE.yellow, transform: `rotate(${rot}deg)`,
      textShadow: '0 3px 10px rgba(0,0,0,0.85)', whiteSpace: 'nowrap'}}>{text.slice(0, n)}</div>
  );
};

const EndCard: React.FC = () => {
  const fr = useCurrentFrame();
  const {fps} = useVideoConfig();
  const a = spring({frame: fr - 4, fps, config: {damping: 14}});
  const b = spring({frame: fr - 22, fps, config: {damping: 11}});
  const tapAt = 70;
  const following = fr >= tapAt;
  const ripple = interpolate(fr, [tapAt, tapAt + 16], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{background: 'rgba(8,8,10,0.62)'}} />
      <div style={{position: 'absolute', left: 0, right: 0, top: 420, textAlign: 'center', opacity: a, transform: `translateY(${(1 - a) * 50}px)`}}>
        <div style={{fontFamily: JMONO, fontWeight: 700, fontSize: 34, letterSpacing: 8, color: HYPE.yellow}}>RUKO ZARA… 👀</div>
        <div style={{fontFamily: ANTON, fontSize: 130, color: '#fff', lineHeight: 1.0, marginTop: 14}}>ASLI AD<br />AA RAHA HAI</div>
      </div>
      <div style={{position: 'absolute', left: 0, right: 0, top: 900, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 34, opacity: b,
        transform: `translateY(${(1 - b) * 80}px)`}}>
        <div style={{fontFamily: ANTON, fontSize: 160, color: '#fff', lineHeight: 1}}>TOP <span style={{color: HYPE.red}}>GRILLS</span></div>
        <div style={{position: 'relative'}}>
          <div style={{position: 'absolute', inset: -10, borderRadius: 999, border: `8px solid ${HYPE.yellow}`, transform: `scale(${1 + ripple * 0.45})`, opacity: ripple > 0 ? 1 - ripple : 0}} />
          <div style={{background: following ? '#fff' : HYPE.red, color: following ? '#111' : '#fff', fontFamily: POPPINS, fontWeight: 800, fontSize: 64, padding: '16px 60px', borderRadius: 999,
            boxShadow: '0 12px 0 #000', transform: `scale(${fr >= tapAt && fr < tapAt + 5 ? 0.92 : 1})`, whiteSpace: 'nowrap'}}>{following ? 'FOLLOWING ✓' : '+ FOLLOW'}</div>
        </div>
        <div style={{fontFamily: POPPINS, fontWeight: 600, fontSize: 40, color: 'rgba(255,255,255,0.9)'}}>Follow karo, miss mat karna! 🔔</div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- the film ----------
const ITEMS: Item[] = [
  // COLD OPEN: the ad's first line, with a cutaway while the camera drifts
  {id: 'open', d: 2.4, v: (d) => <Shot src={C('6501')} at={4.6} dur={f(d)} zoom={[1.06, 1.12]} origin="40% 55%" />, rec: true},
  {d: 4.2, v: (d) => <Shot src={C('6498')} at={3.2} dur={f(d)} zoom={[1.06, 1.14]} />, rec: true},
  {d: 4.4, v: (d) => <Shot src={C('6501')} at={11.2} dur={f(d)} zoom={[1.15, 1.28]} origin="35% 60%" />, rec: true},
  {d: 2.2, v: (d) => <FreezeShot src={C('6501')} at={15.5} dur={f(d)} bw />, o: () => <TypeSub text="Ek line… aur poora din laga 😅" top={1060} cps={30} />,
    sfx: [{n: 'scratch', v: 0.8}]},
  {id: 'title', d: 4.6, v: (d) => <Shot src={C('6638')} at={3.4} dur={f(d)} zoom={[1.0, 1.1]} grade="brightness(0.85)" />,
    o: () => <OpenTitle lines={['THE MAKING OF', 'TOP GRILLS']} tag="SHOOT DAY · FULL MASTI · ZERO TENSION" />, tr: 'flash', sfx: [{n: 'impact', v: 0.75}], amb: {id: '6638', at: 3.4, vol: 0.15}},

  // 01 LOCATION
  {id: 'ch1', d: 3.0, v: (d) => <Shot src={C('6541')} at={7.0} dur={f(d)} />, o: (d) => <ChapterCard n={1} title="LOCATION" sub="Pehle sahi jagah dhoondho 📍" dur={f(d)} />, tr: 'rip', sfx: [{n: 'swoosh', v: 0.5, off: -4}]},
  {d: 3.4, v: (d) => <Shot src={C('6638')} at={0.0} dur={f(d)} />, o: () => <Stamp lines={['LOCATION HUNT', 'SUBAH SUBAH', 'JAGAH FINAL ✓']} top={300} />, amb: {id: '6638', at: 0, vol: 0.25}},
  {d: 2.8, v: (d) => <Shot src={C('6571')} at={0.3} dur={f(d)} zoom={[1.04, 1.12]} />, o: () => <Handwrite text="team aa gayi! 🔥" x={90} y={330} />, amb: {id: '6571', at: 0.3, vol: 0.25}},
  {d: 3.0, v: (d) => <Shot src={C('6547')} at={0.0} dur={f(d)} zoom={[1.04, 1.12]} />, o: () => <LowerThird name="SET 01" role="YAHIN BANEGA AD" top={1040} />, amb: {id: '6547', at: 0, vol: 0.25}},

  // 02 SCRIPT
  {id: 'ch2', d: 3.0, v: (d) => <Shot src={C('6602')} at={0.5} dur={f(d)} />, o: (d) => <ChapterCard n={2} title="SCRIPT" sub="Padho, phir padho, phir se padho 😅" dur={f(d)} />, tr: 'rip', sfx: [{n: 'swoosh', v: 0.5, off: -4}]},
  {d: 3.4, v: (d) => <Shot src={C('6609')} at={0.2} dur={f(d)} zoom={[1.04, 1.12]} />, o: () => <LowerThird name="THE TEAM" role="PEHLE PLAN, PHIR SHOOT" top={1040} />, amb: {id: '6609', at: 0.2, vol: 0.3}},
  {d: 4.2, v: (d) => <Triptych dur={f(d)} items={[{src: C('6523'), at: 1.0, label: 'READ'}, {src: C('6552'), at: 1.0, label: 'RE-READ'}, {src: C('6554'), at: 0.5, label: 'RE-RE-READ'}]} />,
    sfx: [{n: 'sweep', v: 0.45, off: -3}]},
  {id: 'tension', d: 7.3, v: (d) => <Shot src={C('6506')} at={0.0} dur={f(d)} zoom={[1.05, 1.12]} />,
    o: () => <DialogueSub lines={[{s: 0.2, e: 3.1, t: '"Kahaan tension aaya tha na…"'}, {s: 3.1, e: 5.9, t: '"…yahaan pe tension aa gaya tha na"'}, {s: 5.9, e: 7.3, t: '"…usko tension-free kar dete na!"'}]} />},
  {d: 3.0, v: (d) => <Shot src={C('6533')} at={2.0} dur={f(d)} />, o: () => <Handwrite text="final final draft 😂" x={110} y={340} rot={-6} />, amb: {id: '6533', at: 2, vol: 0.25}},

  // 03 SET
  {id: 'ch3', d: 3.0, v: (d) => <Shot src={C('6599')} at={1.0} dur={f(d)} />, o: (d) => <ChapterCard n={3} title="THE SET" sub="Maal utaro, set lagao 💪" dur={f(d)} />, tr: 'rip', sfx: [{n: 'swoosh', v: 0.5, off: -4}]},
  {d: 3.0, v: (d) => <Shot src={C('6640')} at={4.0} dur={f(d)} />, amb: {id: '6640', at: 4, vol: 0.3}},
  {d: 4.0, v: (d) => <RampShot src={C('6536')} dur={f(d)} points={[[0, 9.0], [0.6, 9.6], [3.4, 16.8], [4, 17.4]]} />, o: () => <OSD text="▶▶ 8X" top={330} />},
  {d: 4.0, v: (d) => <RampShot src={C('6596')} dur={f(d)} points={[[0, 0.2], [0.6, 0.8], [3.4, 25.0], [4, 26.0]]} />, o: () => <OSD text="▶▶ 10X" top={330} />},
  {d: 3.0, v: (d) => <Shot src={C('6585')} at={4.6} dur={f(d)} zoom={[1.06, 1.14]} />, o: () => <Callout tx={540} ty={760} lx={300} ly={520} text="grill pipe ✓" delay={6} />, amb: {id: '6585', at: 4.6, vol: 0.25}},
  {d: 2.6, v: (d) => <Shot src={C('6546')} at={2.6} dur={f(d)} />, amb: {id: '6546', at: 2.6, vol: 0.25}},
  {d: 4.4, v: () => <PolaroidStack every={13} items={[{src: C('6536'), at: 16.5, caption: 'pyramid ✓'}, {src: C('6599'), at: 2.0, caption: 'maal aa gaya ✓'}, {src: C('6603'), at: 9.5, caption: 'lights ✓'}, {src: C('6616'), at: 0.5, caption: 'camera ✓'}]} />,
    sfx: [{n: 'shutter', v: 0.8, off: 0}, {n: 'shutter', v: 0.8, off: 13}, {n: 'shutter', v: 0.8, off: 26}, {n: 'shutter', v: 0.8, off: 39}]},

  // 04 ACTION
  {id: 'ch4', d: 3.0, v: (d) => <Shot src={C('6541')} at={10.7} dur={f(d)} />, o: (d) => <ChapterCard n={4} title="ACTION" sub="Lights on, camera ready, chalo shuru! 🎬" dur={f(d)} />, tr: 'rip', sfx: [{n: 'swoosh', v: 0.5, off: -4}]},
  {d: 1.0, v: (d) => <Shot src={C('6551')} at={3.0} dur={f(d)} zoom={[1.2, 1.3]} />, o: () => <LetterSlam lines={[{text: 'LIGHTS'}]} size={200} top={560} stagger={0} />, tr: 'blink', sfx: [{n: 'shutter', v: 0.7}]},
  {d: 1.0, v: (d) => <Shot src={C('6616')} at={0.3} dur={f(d)} zoom={[1.15, 1.25]} origin="65% 45%" />, o: () => <LetterSlam lines={[{text: 'CAMERA'}]} size={200} top={560} stagger={0} rotate={3} />, tr: 'blink', sfx: [{n: 'shutter', v: 0.7}]},
  {d: 1.2, v: (d) => <Shot src={C('6539')} at={3.0} dur={f(d)} zoom={[1.25, 1.35]} />, o: () => <LetterSlam lines={[{text: 'ACTION!', red: true}]} size={230} top={540} stagger={0} rotate={-5} />, tr: 'flash',
    sfx: [{n: 'clapper', v: 1.0}, {n: 'boom', v: 0.5}]},
  // take: 6530 (business line), cutaway to the pyramid while he keeps talking
  {id: 'take1', d: 3.2, v: (d) => <Shot src={C('6530')} at={0.0} dur={f(d)} zoom={[1.25, 1.32]} origin="40% 45%" />, o: () => <LowerThird name="THE HERO" role="CAMERA PE APNA BHAI" top={860} />, rec: true},
  {d: 3.9, v: (d) => <Shot src={C('6545')} at={0.2} dur={f(d)} zoom={[1.1, 1.18]} />, rec: true},
  {id: 'take2', d: 3.35, v: (d) => <Shot src={C('6531')} at={0.0} dur={f(d)} zoom={[1.1, 1.18]} />, rec: true},
  {id: 'take3', d: 4.84, v: (d) => <Shot src={C('6563')} at={1.4} dur={f(d)} zoom={[1.45, 1.5]} origin="40% 40%" />, rec: true},
  {d: 3.0, v: (d) => <Shot src={C('6548')} at={8.0} dur={f(d)} zoom={[1.1, 1.2]} />, rec: true},
  {id: 'take4', d: 4.25, v: (d) => <Shot src={C('6550')} at={0.6} dur={f(d)} zoom={[1.08, 1.16]} />, rec: true},
  {id: 'take5', d: 5.0, v: (d) => <Shot src={C('6505')} at={2.5} dur={f(d)} zoom={[1.05, 1.12]} />, rec: true},

  // 05 SET 2
  {id: 'ch5', d: 3.0, v: (d) => <Shot src={C('6573')} at={0.5} dur={f(d)} />, o: (d) => <ChapterCard n={5} title="SET 02" sub="Naya set, nayi energy ⚡" dur={f(d)} />, tr: 'rip', sfx: [{n: 'swoosh', v: 0.5, off: -4}]},
  {d: 3.0, v: (d) => <Shot src={C('6570')} at={0.0} dur={f(d)} zoom={[1.05, 1.12]} />, o: () => <LowerThird name="SCRIPT CHECK" role="LAST MINUTE REVISION" top={1040} />, amb: {id: '6570', at: 0, vol: 0.3}},
  {d: 4.0, v: (d) => <RampShot src={C('6572')} dur={f(d)} points={[[0, 0], [0.6, 0.6], [3.4, 11.4], [4, 12.0]]} />, o: () => <OSD text="▶▶ 6X" top={330} />},
  {d: 3.0, v: (d) => <Shot src={C('6603')} at={8.0} dur={f(d)} zoom={[1.04, 1.1]} />, o: () => <Callout tx={300} ty={560} lx={640} ly={360} text="softbox on" delay={6} />, amb: {id: '6603', at: 8, vol: 0.25}},
  {d: 2.6, v: (d) => <Shot src={C('6615')} at={0.5} dur={f(d)} zoom={[1.04, 1.1]} />, amb: {id: '6615', at: 0.5, vol: 0.25}},
  {d: 3.0, v: (d) => <Shot src={C('6616')} at={5.0} dur={f(d)} zoom={[1.05, 1.12]} />, rec: true, amb: {id: '6616', at: 5, vol: 0.25}},
  {d: 3.0, v: (d) => <Shot src={C('6614')} at={2.4} dur={f(d)} zoom={[1.05, 1.12]} />, o: () => <LowerThird name="ON CAMERA" role="PALLET ROOM WALA SET" top={1040} />, rec: true, amb: {id: '6614', at: 2.4, vol: 0.3}},
  {d: 3.0, v: (d) => <Shot src={C('6620')} at={3.0} dur={f(d)} />, amb: {id: '6620', at: 3, vol: 0.25}},
  {d: 3.5, v: (d) => <Shot src={C('6629')} at={0.2} dur={f(d)} zoom={[1.04, 1.12]} />, o: () => <Handwrite text="ab ho jayega pakka! 😎" x={80} y={330} rot={-4} size={76} />, amb: {id: '6629', at: 0.2, vol: 0.3}},

  // 06 BLOOPERS
  {id: 'bloop', d: 2.0, v: (d) => <FreezeShot src={C('6580')} at={4.2} dur={f(d)} bw />, o: () => <LetterSlam lines={[{text: 'BLOOPERS', hl: true}]} size={190} top={560} stagger={1} />, tr: 'flash',
    sfx: [{n: 'scratch', v: 0.8}]},
  {id: 'nahibola', d: 2.0, v: (d) => <Shot src={C('6531')} at={3.2} dur={f(d)} zoom={[1.1, 1.16]} origin="60% 50%" />},
  {d: 1.6, v: (d) => <FreezeShot src={C('6531')} at={4.6} dur={f(d)} />, o: () => <Sticker emoji="😅" x={700} y={560} size={170} delay={2} />, sfx: [{n: 'pop', v: 0.6}]},
  {d: 3.0, v: (d) => <Shot src={C('6580')} at={3.0} dur={f(d)} />, o: () => <Sticker emoji="🤦" x={110} y={330} size={160} delay={10} />, amb: {id: '6580', at: 3, vol: 0.35}},
  {d: 3.0, v: (d) => <Shot src={C('6622')} at={2.2} dur={f(d)} zoom={[1.05, 1.12]} />, o: () => <TypeSub text="Bas ek aur take… please 🙏" top={1060} />, amb: {id: '6622', at: 2.2, vol: 0.35}},
  {d: 2.8, v: (d) => <Shot src={C('6601')} at={3.0} dur={f(d)} zoom={[1.0, 1.05]} />, o: () => <Handwrite text="phone ulta pakda tha 🙃" x={70} y={330} rot={-3} size={74} />, amb: {id: '6601', at: 3, vol: 0.3}},
  {d: 3.0, v: (d) => <Shot src={C('6619')} at={5.6} dur={f(d)} zoom={[1.05, 1.12]} />, o: () => <Handwrite text="lunch kab hai? 🍛" x={120} y={330} rot={-5} />, amb: {id: '6619', at: 5.6, vol: 0.3}},
  {id: 'cut', d: 1.3, v: (d) => <Shot src={C('6559')} at={5.2} dur={f(d)} zoom={[1.0, 1.05]} />, o: () => <DialogueSub lines={[{s: 0, e: 1.3, t: '"CUT, CUT, CUT!"'}]} />},

  // OUTRO
  {id: 'outro', d: 5.0, v: (d) => <Shot src={C('6640')} at={8.3} dur={f(d)} zoom={[1.0, 1.1]} />, o: () => <Title text={'EK DIN.\nDO SETS.\nEK TEAM.'} sub="Thank you, Team Top Grills ❤️" top={330} />, tr: 'rip',
    amb: {id: '6640', at: 8.3, vol: 0.3}},
  {d: 6.0, v: (d) => <AbsoluteFill style={{filter: 'blur(16px)', transform: 'scale(1.1)'}}><Shot src={C('6596')} at={10.0} dur={f(d)} /></AbsoluteFill>, o: () => <EndCard />, tr: 'flash',
    sfx: [{n: 'impact', v: 0.6}, {n: 'pop', v: 0.6, off: 70}, {n: 'bell', v: 0.5, off: 76}]},
];

const STARTS: number[] = [];
ITEMS.reduce((acc, it) => {
  STARTS.push(acc);
  return acc + f(it.d);
}, 0);
export const TOP_GRILLS_MAKING_FRAMES = ITEMS.reduce((a, it) => a + f(it.d), 0);
const at = (i: number) => STARTS[i];
const idx = (id: string) => {
  const i = ITEMS.findIndex((it) => it.id === id);
  if (i < 0) throw new Error(`no item ${id}`);
  return i;
};

// Dialogue tracks that run under several items (cleaned speech), with subtitle lines (seconds from track start)
type Talk = {item: string; src: string; from: number; dur: number; subs: {s: number; e: number; t: string}[]};
const TALKS: Talk[] = [
  {item: 'open', src: SP('6501'), from: 4.6, dur: 11.0, subs: [
    {s: 1.38, e: 3.2, t: 'Architects aur interior designers,'},
    {s: 3.2, e: 5.6, t: 'kya aapke client ko kal ghar handover karna hai?'},
    {s: 5.66, e: 8.9, t: 'Aur abhi tak balcony mein invisible grill ka installation nahi hua hai?'},
    {s: 8.96, e: 11.0, t: 'Toh abhi tension lene ki zaroorat nahi hai.'},
  ]},
  {item: 'tension', src: SP('6506'), from: 0, dur: 7.3, subs: []},
  {item: 'take1', src: SP('6530'), from: 0, dur: 7.1, subs: [
    {s: 0.3, e: 3.6, t: 'Agar aap bhi invisible grill installation ka business karte hain,'},
    {s: 3.7, e: 7.1, t: 'toh baar-baar alag-alag supplier ke paas jaane ki ab zaroorat nahi hai.'},
  ]},
  {item: 'take2', src: SP('6531'), from: 0, dur: 3.35, subs: [{s: 0, e: 3.35, t: 'Milta hai invisible installation ka complete material.'}]},
  {item: 'take3', src: SP('6563'), from: 1.4, dur: 7.84, subs: [
    {s: 0, e: 4.84, t: 'Hamara focus hai installer ko quality material aur reliable supply karna,'},
    {s: 4.84, e: 7.84, t: 'taaki aap apna project smoothly complete kar sakein.'},
  ]},
  {item: 'take4', src: SP('6521'), from: 0.3, dur: 4.25, subs: [
    {s: 0, e: 2.7, t: 'Taaki aap apni deadline ko manage kar sakein,'},
    {s: 2.7, e: 4.25, t: 'timely handover kar sakein.'},
  ]},
  {item: 'take5', src: SP('6505'), from: 2.5, dur: 5.0, subs: [
    {s: 0, e: 2.2, t: 'Top Grills ke saath apne project ki'},
    {s: 2.2, e: 5.0, t: 'invisible grill installation ko banaiye hassle-free.'},
  ]},
  {item: 'nahibola', src: SP('6531'), from: 3.2, dur: 3.6, subs: [{s: 0, e: 2.7, t: '"Invisible grill… grill…"'}, {s: 2.7, e: 3.6, t: '"…nahi bola 😅"'}]},
  {item: 'cut', src: SP('6559'), from: 5.2, dur: 1.3, subs: []},
];

// Music: four cues with crossfades; ducked under dialogue
const CUES = [
  {src: M('discover'), from: 0, to: at(idx('ch3')), start: 0, vol: 0.55},
  {src: M('motivating'), from: at(idx('ch3')) - f(1), to: at(idx('bloop')), start: 0, vol: 0.5},
  {src: M('smile'), from: at(idx('bloop')) - f(0.5), to: at(idx('outro')), start: 0, vol: 0.55},
  {src: M('dreaming'), from: at(idx('outro')) - f(0.5), to: TOP_GRILLS_MAKING_FRAMES, start: 6, vol: 0.6},
];
const talkWindows = TALKS.map((t) => [at(idx(t.item)), at(idx(t.item)) + f(t.dur)]);
const duck = (abs: number) => (talkWindows.some(([a, b]) => abs >= a - 8 && abs < b + 8) ? 0.28 : 1);

const Music: React.FC = () => (
  <>
    {CUES.map((c, i) => {
      const len = c.to - c.from;
      return (
        <Sequence key={i} from={c.from} durationInFrames={len}>
          <Audio src={staticFile(c.src)} startFrom={f(c.start)}
            volume={(fr) => c.vol * duck(c.from + fr) * interpolate(fr, [0, 24, len - 24, len], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})} />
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
      <div style={{position: 'absolute', left: 60, top: 150, display: 'flex', alignItems: 'center', gap: 12, fontFamily: JMONO, fontWeight: 700, fontSize: 32, color: '#fff',
        textShadow: '0 2px 8px rgba(0,0,0,0.7)'}}>
        <div style={{width: 24, height: 24, borderRadius: 12, background: HYPE.red, opacity: on ? 1 : 0.2}} /> REC
      </div>
      {[[60, 230, 1, 1], [1020, 230, -1, 1], [60, 1400, 1, -1], [1020, 1400, -1, -1]].map(([x, y, sx, sy], i) => (
        <div key={i} style={{position: 'absolute', left: sx > 0 ? x : x - 60, top: sy > 0 ? y : y - 60, width: 60, height: 60,
          borderLeft: sx > 0 ? '5px solid rgba(255,255,255,0.85)' : undefined, borderRight: sx < 0 ? '5px solid rgba(255,255,255,0.85)' : undefined,
          borderTop: sy > 0 ? '5px solid rgba(255,255,255,0.85)' : undefined, borderBottom: sy < 0 ? '5px solid rgba(255,255,255,0.85)' : undefined}} />
      ))}
    </AbsoluteFill>
  );
};

const Bug: React.FC = () => (
  <div style={{position: 'absolute', right: 56, top: 146, fontFamily: ANTON, fontSize: 40, color: '#fff', textShadow: '0 3px 10px rgba(0,0,0,0.6)'}}>
    TOP <span style={{color: HYPE.red}}>GRILLS</span>
  </div>
);

export const TopGrillsMaking: React.FC = () => {
  const flashes = ITEMS.map((it, i) => (it.tr === 'flash' ? at(i) : -1)).filter((x) => x >= 0);
  // light leak on the first shot after each chapter card (never over the card's text)
  const leaks = ITEMS.map((it, i) => (it.o && it.tr === 'rip' && i + 1 < ITEMS.length ? at(i + 1) : -1)).filter((x) => x >= 0);
  return (
    <AbsoluteFill style={{background: '#000'}}>
      {ITEMS.map((it, i) => {
        const dur = f(it.d);
        return (
          <Sequence key={i} from={at(i)} durationInFrames={dur}>
            <AbsoluteFill style={{filter: 'contrast(1.06) saturate(1.08)'}}>{it.v(dur)}</AbsoluteFill>
            {it.rec && <RecOverlay />}
            {it.o && it.o(dur)}
            {it.tr === 'rip' && <PaperRip />}
            {it.tr === 'blink' && <Blink />}
            {it.amb && (
              <Audio src={staticFile(C(it.amb.id))} startFrom={f(it.amb.at)}
                volume={(fr) => (it.amb!.vol ?? 0.25) * interpolate(fr, [0, 4, dur - 4, dur], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})} />
            )}
            {(it.sfx ?? []).map((s, k) => (
              <Sequence key={k} from={Math.max(0, s.off ?? 0)} durationInFrames={120}>
                <Audio src={staticFile(SFX(s.n))} volume={s.v} />
              </Sequence>
            ))}
          </Sequence>
        );
      })}
      <Grade />
      {/* dialogue tracks + subtitles */}
      {TALKS.map((t, i) => (
        <Sequence key={`t${i}`} from={at(idx(t.item))} durationInFrames={f(t.dur)}>
          <Audio src={staticFile(t.src)} startFrom={f(t.from)}
            volume={(fr) => interpolate(fr, [0, 3, f(t.dur) - 4, f(t.dur)], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})} />
          {t.subs.length > 0 && <DialogueSub lines={t.subs} />}
        </Sequence>
      ))}
      {/* brand bug everywhere except title, chapter cards and the end card */}
      {ITEMS.map((it, i) => (it.o && (i === 4 || it.tr === 'rip' || i === ITEMS.length - 1) ? null : (
        <Sequence key={`b${i}`} from={at(i)} durationInFrames={f(it.d)}><Bug /></Sequence>
      )))}
      <FlashAt frames={flashes} len={6} strength={0.7} />
      <LightLeaks frames={leaks} len={20} />
      <Music />
    </AbsoluteFill>
  );
};
