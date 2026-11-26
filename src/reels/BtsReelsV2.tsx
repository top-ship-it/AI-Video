import React from 'react';
import {AbsoluteFill, Audio, Sequence, getInputProps, interpolate, staticFile} from 'remotion';
import {
  Burst, Card, CardShrink, Clip, Collage, Grade, Grain, Grid4, Letterbox, LogoEnd, Panels3, PlaceLine, TealOrange, TitleCondensed, TitleGold,
  TitleRedThe, TitleSerifMix, TitleTiny, TitleWord, PLACE,
} from '../components/Bts';
import {LedCount, LineStyle, MatchWord, Pulse, RecFrame, ShutterStack, TextLine} from '../components/Bts2';
import {FlashAt, LightLeaks} from '../components/HypeV2';

// BTS reels v2: same clean footage as v1 (red-kurta men excluded), upgraded with
// pack effects (shutter-stack, match-cut, LED matrix, viewfinder), the user's SFX library
// (public/sfx/drive + public/sfx/pack), beat pulse, and face-safe text lines per reel.

const FPS = 30;

// ---- SFX library: file, volume, lead (seconds before the cue so the peak lands on it) ----
const SFX = {
  whoosh: {src: 'sfx/pack/sfx_08.mp3', v: 0.5, lead: 0.08},
  swish: {src: 'sfx/pack/sfx_06.mp3', v: 0.9, lead: 0.04},
  bigwhoosh: {src: 'sfx/drive/17_whoosh_swoosh.mp3', v: 0.45, lead: 0.52},
  shutter: {src: 'sfx/drive/camera_shutter_6305.mp3', v: 0.55, lead: 0.12},
  flash: {src: 'sfx/drive/camera_flash.mp3', v: 0.4, lead: 0.42},
  hit: {src: 'sfx/drive/03_grand_hit_a.mp3', v: 0.5, lead: 0.58},
  boom: {src: 'sfx/pack/sfx_15.mp3', v: 0.55, lead: 0.84},
  riser: {src: 'sfx/drive/build_up.mp3', v: 1.0, lead: 1.64},
  glitch: {src: 'reels/top-grill-bts/v2/glitch.mp3', v: 0.28, lead: 0},
  click: {src: 'sfx/drive/click_07.mp3', v: 0.28, lead: 0},
  tick: {src: 'sfx/drive/beatbox_click_02.mp3', v: 0.6, lead: 0.03},
  clap: {src: 'sfx/drive/click_complex_reverb.mp3', v: 0.5, lead: 0.28},
  sparkle: {src: 'sfx/pack/sfx_21.mp3', v: 1.0, lead: 0},
  count: {src: 'sfx/drive/da_digital_click_6.mp3', v: 0.55, lead: 0.15},
} as const;
type SfxN = keyof typeof SFX;
type S = [SfxN, number, number?]; // name, offset in beats, volume override

type Base = {b: number; s?: S[]; fx?: 'flash' | 'leak'};
type Seg = Base & (
  | {k: 'shot'; c: string; at: number; e?: 'glitch' | 'whip' | 'zoom'; g?: Grade; z?: [number, number]; o?: string}
  | {k: 'panels'; clips: [string, number][]; words: string[]; look: 'serif' | 'slate'; g?: Grade}
  | {k: 'grid'; clips: [string, number][]}
  | {k: 'collage'; base: [string, number]; cards: Card[]}
  | {k: 'shutter'; cards: {id: string; at: number; cap: string}[]}
  | {k: 'burst'; word: string}
  | {k: 'shrink'; c: string; at: number; label: string; sub: string}
  | {k: 'logo'; bg?: string; ink?: string}
);

type Ov = {at: number; b: number; dy?: number} & (
  | {t: 'condensed' | 'serifmix' | 'redthe' | 'gold' | 'tiny'}
  | {t: 'word'; word: string}
  | {t: 'place'; top?: number}
  | {t: 'line'; text: string}
  | {t: 'match'; words: string[]; every: number; color?: string}
  | {t: 'rec'}
  | {t: 'ledcount'}
);

type Reel = {id: string; music: string; start: number; beat: number; vol: number; grade: Grade; line: LineStyle; segs: Seg[]; ovs: Ov[]; teal?: boolean; letterbox?: boolean};

const sh = (c: string, at: number, b: number, extra: Partial<Extract<Seg, {k: 'shot'}>> = {}): Seg => ({k: 'shot', c, at, b, ...extra});
const fast = (list: [string, number][], b: number, extra: Partial<Extract<Seg, {k: 'shot'}>> = {}): Seg[] => list.map(([c, at]) => sh(c, at, b, extra));
const L = (at: number, b: number, text: string): Ov => ({t: 'line', at, b, text});

const REELS: Reel[] = [
  // 1) SHOOT DAY: B&W flash cuts → panel title → colour montage + shutter-stack photo drop
  {
    id: 'BtsV2ShootDay', music: 'happytimes', start: 8.487, beat: 0.5, vol: 0.8, grade: 'vivid', line: 'serif',
    segs: [
      ...fast([['6596', 2], ['6603', 9], ['6585', 1.5], ['6640', 4.5], ['6602', 2], ['6619', 6.5], ['6599', 19], ['6638', 4], ['6541', 8], ['6616', 3], ['6604', 5], ['6580', 4]], 0.5, {g: 'bw'}),
      {k: 'panels', clips: [['6603', 11], ['6570', 2], ['6596', 15]], words: ['Behind', 'The', 'Scenes'], b: 8, look: 'serif', g: 'bw', s: [['whoosh', 0], ['whoosh', 1], ['whoosh', 2]]},
      sh('6638', 0, 2, {fx: 'flash', s: [['hit', 0]]}), sh('6599', 1, 2), sh('6599', 19, 2), sh('6640', 4, 2), sh('6585', 0.5, 2, {s: [['swish', 0]]}), sh('6603', 6, 2), sh('6604', 2, 1),
      sh('6541', 7.5, 2), sh('6596', 6, 2),
      {k: 'shutter', b: 5, cards: [{id: '6596', at: 15, cap: 'pyramid ✓'}, {id: '6603', at: 9, cap: 'lights ✓'}, {id: '6541', at: 8, cap: 'camera ✓'}, {id: '6612', at: 7, cap: 'action ✓'}],
        s: [['shutter', 0], ['shutter', 1], ['shutter', 2], ['shutter', 3]]},
      sh('6612', 7, 2, {e: 'whip', s: [['bigwhoosh', 0]]}), sh('6616', 1, 1), sh('6619', 5.5, 2), sh('6620', 3, 2), sh('6585', 5.5, 2, {fx: 'leak', s: [['swish', 0]]}), sh('6573', 2, 2),
      sh('6580', 4, 2), sh('6601', 3.5, 2), sh('6596', 20, 3),
      {k: 'logo', b: 4},
    ],
    ovs: [{t: 'place', at: 14, b: 4}, L(0, 6, 'POV: aaj *shoot day* hai'), L(18, 5, 'Subah 9 baje se *full josh*'), L(24, 5, 'Lights ✓ Camera ✓ *Chai* ✓'),
      L(38, 5, 'Ek frame ke liye *sau* koshishein'), L(47, 4, 'Retake no. 7… *still smiling*')],
  },

  // 2) THE MATERIAL: glitch intro → condensed title → product montage + match-cut words
  {
    id: 'BtsV2Material', music: 'needforspeed', start: 10.04, beat: 0.6427, vol: 0.8, grade: 'cool', line: 'bebas',
    segs: [
      ...fast([['6638', 1], ['6640', 1], ['6596', 1], ['6599', 20], ['6585', 6], ['6638', 6], ['6624', 0.5], ['6612', 8]], 0.5, {e: 'glitch', s: [['glitch', 0]]}),
      sh('6596', 8, 4, {fx: 'flash', z: [1.1, 1.18]}),
      sh('6638', 3, 2, {e: 'whip', s: [['bigwhoosh', 0]]}), sh('6640', 2, 2), sh('6599', 21, 2), sh('6599', 3, 2, {s: [['swish', 0]]}), sh('6585', 6.5, 2), sh('6615', 1, 2),
      sh('6620', 10, 2, {e: 'zoom', s: [['whoosh', 0]]}), sh('6616', 10, 1), sh('6629', 1, 1), sh('6626', 4, 2),
      ...fast([['6638', 6.5], ['6640', 6], ['6599', 20.5], ['6596', 20]], 1),
      sh('6571', 5, 1), sh('6612', 9, 2, {fx: 'leak'}), sh('6614', 1, 2, {e: 'whip', s: [['bigwhoosh', 0]]}), sh('6609', 1, 2), sh('6622', 6, 2), sh('6596', 24, 3),
      {k: 'logo', b: 3},
    ],
    ovs: [{t: 'condensed', at: 4, b: 4, dy: -460}, {t: 'match', at: 26, b: 4, words: ['ROLLS', 'PIPES', 'TEAM', 'READY'], every: 1, color: '#2FB7E8'},
      L(0, 4, 'Ruko… *ye dekho*'), L(8, 4, 'Ye sab *ek hi jagah*?'), L(12, 4, 'Truck aaya… *team ready*'), L(18, 4, 'Quality jo *dikhe*'),
      L(33, 4, 'Har roll *perfect*'), L(39, 3, '*Topgrills* Material Warehouse')],
  },

  // 3) SCRIPT SE SCREEN: script flashes → serif+bold title → rehearsals + TAKE counter → card shrink
  {
    id: 'BtsV2Script', music: 'closeup', start: 18.317, beat: 0.5715, vol: 0.8, grade: 'soft', line: 'soft',
    segs: [
      ...fast([['6602', 1], ['6570', 1], ['6626', 2], ['6604', 1], ['6603', 14], ['6620', 1], ['6571', 1], ['6629', 0.5]], 0.5, {s: [['click', 0, 0.2]]}),
      sh('6603', 11.5, 6, {fx: 'leak'}),
      sh('6570', 4, 2), sh('6602', 6, 2), sh('6604', 6, 2, {s: [['swish', 0]]}), sh('6626', 8, 2), sh('6620', 6, 2), sh('6619', 11.5, 2), sh('6574', 1, 2),
      sh('6572', 2, 2, {e: 'whip', s: [['bigwhoosh', 0]]}), sh('6573', 3, 2), sh('6536', 5, 2), sh('6611', 1, 2), sh('6614', 2, 2, {s: [['swish', 0]]}), sh('6612', 9.3, 2),
      sh('6541', 8, 2), sh('6580', 4, 2), sh('6602', 9, 2), sh('6609', 2, 2), sh('6622', 4, 2),
      {k: 'shrink', c: '6596', at: 18, b: 3, label: 'Script se Screen tak', sub: PLACE, s: [['bigwhoosh', 0]]},
      {k: 'logo', b: 3, bg: '#F3EBDD', ink: '#1d1d1d'},
    ],
    ovs: [{t: 'serifmix', at: 4, b: 6}, {t: 'match', at: 24, b: 8, words: ['TAKE 1', 'TAKE 2', 'TAKE 3', 'FINAL!'], every: 2, color: '#B8821F'},
      L(0, 4, 'Ek script… *kitni* rehearsals? 😅'), L(10, 6, 'Line yaad karo… *phir se*'), L(16, 6, 'Director mode: *ON* 🎬'),
      L(36, 2, 'Monitor *check* ✔️'), L(38, 3, 'Oops… *blooper* 😂'), L(42, 4, 'Finally… *perfect take* 👌')],
  },

  // 4) SCRAPBOOK: collage pop-ins → red THE title → montage with taped notes → collage finale
  {
    id: 'BtsV2Collage', music: 'trapelectro', start: 11.129, beat: 0.6474, vol: 0.8, grade: 'warm', line: 'tape',
    segs: [
      {k: 'collage', base: ['6603', 6], b: 6, s: [0, 1, 2, 3, 4, 5].map((i) => ['shutter', i * 0.8] as S), cards: [
        {id: '6604', at: 3, x: 40, y: 230, w: 430, h: 560, r: -5, d: 0}, {id: '6585', at: 1, x: 600, y: 300, w: 420, h: 540, r: 4, d: 15},
        {id: '6541', at: 6.6, x: 90, y: 860, w: 460, h: 600, r: 3, d: 31}, {id: '6624', at: 3, x: 560, y: 930, w: 440, h: 560, r: -4, d: 46},
        {id: '6616', at: 5, x: 300, y: 560, w: 480, h: 620, r: -2, d: 62}, {id: '6612', at: 8, x: 250, y: 1260, w: 560, h: 420, r: 2, d: 78},
      ]},
      sh('6596', 4, 4, {fx: 'flash', z: [1.06, 1.14]}),
      sh('6640', 5, 2), sh('6599', 20, 2), sh('6603', 15, 2, {s: [['swish', 0]]}), sh('6585', 7, 2), sh('6638', 2, 2), sh('6619', 6, 2, {fx: 'leak'}), sh('6616', 12, 2),
      sh('6573', 11, 2, {s: [['swish', 0]]}), sh('6580', 5, 2), sh('6601', 6.5, 2), sh('6626', 10, 2), sh('6596', 10, 2), sh('6620', 12, 2), sh('6614', 0.5, 2, {s: [['whoosh', 0]]}),
      {k: 'collage', base: ['6596', 22], b: 4, s: [0, 1, 2, 3].map((i) => ['shutter', i * 0.9] as S), cards: [
        {id: '6599', at: 19.8, x: 60, y: 260, w: 440, h: 560, r: -6, d: 0}, {id: '6638', at: 5, x: 580, y: 330, w: 430, h: 550, r: 5, d: 17},
        {id: '6585', at: 5.6, x: 80, y: 1000, w: 440, h: 560, r: 4, d: 34}, {id: '6640', at: 3, x: 570, y: 1060, w: 440, h: 560, r: -3, d: 50},
      ]},
      {k: 'logo', b: 3},
    ],
    ovs: [{t: 'redthe', at: 6, b: 4, dy: -430}, {t: 'place', at: 10, b: 4}, L(0, 6, 'shoot day ka *scrapbook* 📸'), L(14, 6, 'team = *family* ❤️'), L(20, 6, 'candid > posed'),
      L(26, 6, 'bloopers bhi *zaroori* hai 😂'), L(34, 4, 'ye din yaad rahega ✨')],
  },

  // 5) LIGHTS CAMERA ACTION: LED countdown over grid → slate panels → gold title → montage with LED signs
  {
    id: 'BtsV2Action', music: 'catwalk', start: 26.259, beat: 0.4615, vol: 0.75, grade: 'warm', line: 'led',
    segs: [
      {k: 'grid', clips: [['6603', 5], ['6604', 1], ['6585', 1], ['6541', 8]], b: 4, s: [['count', 0], ['count', 1], ['count', 2], ['shutter', 3]]},
      {k: 'panels', clips: [['6541', 7.8], ['6616', 2], ['6612', 6.5]], words: ['CAMERA', 'ROLLING', 'ACTION'], b: 3, look: 'slate', s: [['tick', 0], ['tick', 1], ['clap', 2]]},
      sh('6596', 3, 6, {fx: 'flash', z: [1.06, 1.16]}),
      ...fast([['6638', 1], ['6640', 3], ['6599', 21], ['6585', 6], ['6614', 3], ['6619', 6], ['6620', 5], ['6603', 10]], 1),
      sh('6599', 2, 2, {fx: 'flash'}), sh('6596', 12, 2), sh('6612', 8, 2, {s: [['swish', 0]]}), sh('6602', 3, 2), sh('6570', 2, 2), sh('6626', 1, 2),
      sh('6638', 5, 2, {fx: 'leak'}), sh('6640', 7, 2), sh('6585', 2, 2, {s: [['swish', 0]]}), sh('6604', 8, 2), sh('6580', 4, 2), sh('6601', 2, 2), sh('6616', 14, 2, {s: [['whoosh', 0]]}),
      sh('6609', 1, 2), sh('6619', 12, 2), sh('6629', 2, 2), sh('6622', 8, 2), sh('6573', 4, 2), sh('6596', 26, 3),
      {k: 'logo', b: 4},
    ],
    ovs: [{t: 'ledcount', at: 0, b: 3}, {t: 'gold', at: 7, b: 14}, L(21, 6, 'ENERGY 100%'), L(29, 6, 'TEAM ON FIRE'), L(41, 4, 'BLOOPER ALERT'), L(51, 6, 'COMING SOON')],
  },

  // 6) CINEMATIC: letterbox + teal-orange, ROLLING burst, ACTION, viewfinder overlay, subtitles in the bar
  {
    id: 'BtsV2Cinematic', music: 'motivating', start: 7.644, beat: 0.7438, vol: 0.8, grade: 'teal', line: 'sub', teal: true, letterbox: true,
    segs: [
      sh('6640', 9, 1, {e: 'whip', s: [['bigwhoosh', 0]]}), sh('6624', 2.8, 1),
      {k: 'burst', word: 'ROLLING', b: 2, s: [['flash', 0]]},
      sh('6541', 7.6, 1), sh('6604', 4, 1),
      sh('6603', 6, 2, {fx: 'flash', s: [['clap', 0]]}),
      sh('6596', 5, 2, {z: [1.04, 1.1]}),
      ...fast([['6599', 20], ['6638', 4], ['6585', 7], ['6620', 2], ['6616', 6], ['6602', 5], ['6612', 6], ['6619', 5], ['6603', 16], ['6640', 3], ['6573', 10], ['6626', 6],
        ['6629', 3], ['6615', 2], ['6599', 3], ['6622', 9], ['6580', 3], ['6570', 1], ['6609', 3], ['6614', 3], ['6604', 9], ['6571', 5], ['6611', 0.5]], 1),
      sh('6596', 17, 2, {fx: 'leak', s: [['swish', 0]]}), sh('6596', 25, 2),
      {k: 'logo', b: 3},
    ],
    ovs: [{t: 'word', at: 6, b: 2, word: 'ACTION', dy: -470}, {t: 'tiny', at: 8, b: 2, dy: -560}, {t: 'rec', at: 10, b: 23},
      L(0, 2, "SHHH… WE'RE *ROLLING*"), L(10, 4, 'EVERY FRAME. EVERY *DETAIL*.'), L(14, 4, 'MADE WITH *PASSION*'), L(18, 5, 'AT TOPGRILLS MATERIAL WAREHOUSE'),
      L(26, 4, 'ONE TEAM. ONE *VISION*.'), L(33, 4, 'SOMETHING BIG IS *COMING*')],
  },
];

// ===================== engine =====================
const segFrames = (r: Reel) => {
  const starts: number[] = [];
  let acc = 0;
  for (const s of r.segs) {
    starts.push(Math.round(acc * r.beat * FPS));
    acc += s.b;
  }
  return {starts, total: Math.round(acc * r.beat * FPS)};
};

const MUSIC: Record<string, string> = {
  happytimes: 'happytimes', needforspeed: 'need-for-speed', closeup: 'closeup', trapelectro: 'trap-electro-vibes', catwalk: 'catwalk', motivating: 'motivating',
};

type Cue = {f: number; n: SfxN; v?: number};
const Sfx: React.FC<{cues: Cue[]}> = ({cues}) => (
  <>
    {cues.map((c, i) => {
      const d = SFX[c.n];
      const from = Math.round(c.f - d.lead * FPS);
      return (
        <Sequence key={i} from={Math.max(0, from)} durationInFrames={200}>
          <Audio src={staticFile(d.src)} volume={c.v ?? d.v} startFrom={from < 0 ? -from : 0} />
        </Sequence>
      );
    })}
  </>
);

const ReelView: React.FC<{r: Reel}> = ({r}) => {
  const {starts, total} = segFrames(r);
  const bf = r.beat * FPS;
  const flashes = r.segs.map((s, i) => (s.fx === 'flash' ? starts[i] : -1)).filter((x) => x >= 0);
  const leaks = r.segs.map((s, i) => (s.fx === 'leak' ? starts[i] : -1)).filter((x) => x >= 0);

  // sound cues: per-segment + automatic (title riser+hit, text clicks, match ticks, logo boom+sparkle)
  const cues: Cue[] = [];
  r.segs.forEach((s, i) => {
    (s.s ?? []).forEach(([n, off, v]) => cues.push({f: starts[i] + Math.round(off * bf), n, v}));
    if (s.k === 'panels' && s.look === 'serif') cues.push({f: starts[i], n: 'riser'});
    if (s.k === 'logo') cues.push({f: starts[i], n: 'boom'}, {f: starts[i] + 10, n: 'sparkle'});
  });
  r.ovs.forEach((o) => {
    const f0 = Math.round(o.at * bf);
    if (['condensed', 'serifmix', 'redthe', 'gold'].includes(o.t)) cues.push({f: f0, n: 'riser'}, {f: f0, n: 'hit'});
    if (o.t === 'word') cues.push({f: f0, n: 'hit', v: 0.4});
    if (o.t === 'line') cues.push({f: f0, n: r.line === 'led' ? 'tick' : 'click'});
    if (o.t === 'match') o.words.forEach((_, k) => cues.push({f: f0 + Math.round(k * o.every * bf), n: 'tick'}));
  });

  if (getInputProps().sfxOnly && typeof window !== 'undefined' && !(window as unknown as {__c?: boolean}).__c) {
    (window as unknown as {__c?: boolean}).__c = true;
    console.log('CUES ' + r.id + ' ' + cues.map((c) => `${(c.f / FPS).toFixed(2)}:${c.n}`).sort((a, b) => parseFloat(a) - parseFloat(b)).join(' '));
  }
  return (
    <AbsoluteFill style={{background: '#000'}}>
      {r.segs.map((s, i) => {
        const d = (i + 1 < r.segs.length ? starts[i + 1] : total) - starts[i];
        const g = ('g' in s && s.g) || r.grade;
        let node: React.ReactNode = null;
        if (s.k === 'shot') node = <Pulse beatF={bf} offset={starts[i]}><Clip id={s.c} at={s.at} dur={d} grade={g} enter={s.e} z={s.z} origin={s.o} /></Pulse>;
        if (s.k === 'panels') node = <Panels3 clips={s.clips.map(([id, at]) => ({id, at}))} words={s.words} beatF={bf} grade={g} look={s.look} />;
        if (s.k === 'grid') node = <Grid4 clips={s.clips.map(([id, at]) => ({id, at}))} every={bf} grade={g} />;
        if (s.k === 'collage') node = <Collage base={{id: s.base[0], at: s.base[1]}} cards={s.cards.map((c) => ({...c, d: Math.round((c.d / 15) * bf * 0.8)}))} grade={g} dur={d} />;
        if (s.k === 'shutter') node = <ShutterStack cards={s.cards} everyF={bf} grade={g} dur={d} />;
        if (s.k === 'burst') node = <Burst word={s.word} dur={d} />;
        if (s.k === 'shrink') node = <CardShrink id={s.c} at={s.at} dur={d} grade={g} label={s.label} sub={s.sub} />;
        if (s.k === 'logo') node = <LogoEnd bg={s.bg} ink={s.ink} />;
        return <Sequence key={i} from={starts[i]} durationInFrames={d}>{node}</Sequence>;
      })}
      {r.teal && <TealOrange />}
      <Grain />
      {r.ovs.map((o, i) => {
        const from = Math.round(o.at * bf), d = Math.round(o.b * bf);
        let node: React.ReactNode = null;
        if (o.t === 'condensed') node = <TitleCondensed kicker={PLACE} lines={['BEHIND', 'THE SCENE']} />;
        if (o.t === 'serifmix') node = <TitleSerifMix a="Behind" b="SCENES" color="#E8B23A" />;
        if (o.t === 'redthe') node = <TitleRedThe top="BEHIND" big="THE" bottom="SCENES" color="#E3261B" />;
        if (o.t === 'gold') node = <TitleGold dur={d} />;
        if (o.t === 'tiny') node = <TitleTiny text="BEHIND THE SCENES" sub={PLACE} dur={d} />;
        if (o.t === 'word') node = <TitleWord word={o.word} />;
        if (o.t === 'place') node = <PlaceLine dur={d} top={o.top} />;
        if (o.t === 'line' && !r.letterbox) node = <TextLine text={o.text} style={r.line} dur={d} />;
        if (o.t === 'match') node = <MatchWord words={o.words} everyF={o.every * bf} color={o.color} />;
        if (o.t === 'rec') node = <RecFrame top={r.letterbox ? 250 : 250} bottom={r.letterbox ? 250 : 520} />;
        if (o.t === 'ledcount') node = <LedCount everyF={bf} />;
        if (o.dy && node) node = <AbsoluteFill style={{transform: `translateY(${o.dy}px)`}}>{node}</AbsoluteFill>;
        return <Sequence key={`o${i}`} from={from} durationInFrames={d}>{node}</Sequence>;
      })}
      {r.letterbox && <Letterbox h={210} />}
      {/* subtitles sit inside the letterbox bar, so they render after it */}
      {r.letterbox && r.ovs.filter((o) => o.t === 'line').map((o, i) => (
        <Sequence key={`sub${i}`} from={Math.round(o.at * bf)} durationInFrames={Math.round(o.b * bf)}>
          <TextLine text={(o as {text: string}).text} style="sub" dur={Math.round(o.b * bf)} />
        </Sequence>
      ))}
      <FlashAt frames={flashes} len={5} strength={0.75} />
      <LightLeaks frames={leaks} len={18} />
      {!getInputProps().sfxOnly && <Audio src={staticFile(`reels/bts/music/${MUSIC[r.music]}.mp3`)} startFrom={Math.round(r.start * FPS)}
        volume={(fr) => r.vol * interpolate(fr, [0, 4, total - 36, total], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})} />}
      <Sfx cues={cues} />
    </AbsoluteFill>
  );
};

export const BTS_REELS_V2 = REELS.map((r) => ({id: r.id, frames: segFrames(r).total, C: () => <ReelView r={r} />}));
