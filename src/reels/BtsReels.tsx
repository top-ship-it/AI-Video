import React from 'react';
import {AbsoluteFill, Audio, Sequence, interpolate, staticFile, useVideoConfig} from 'remotion';
import {
  Burst, Card, CardShrink, Clip, Collage, Grade, Grain, Grid4, Letterbox, LogoEnd, Panels3, PlaceLine, TealOrange, TitleCondensed, TitleGold,
  TitleRedThe, TitleSerifMix, TitleTiny, TitleWord, PLACE,
} from '../components/Bts';
import {FlashAt, LightLeaks} from '../components/HypeV2';

// Six ~30 s BTS reels from "Top Grills Raw Footage", built on the rules in reference/BTS_STYLE_GUIDE.md.
// Footage: only time ranges verified free of the red-kurta presenter and the man in the plain red kurta.

const FPS = 30;
type SfxN = 'swoosh' | 'sweep' | 'shutter' | 'impact' | 'boom' | 'riser' | 'glitch' | 'pop' | 'clapper' | 'tick';
type S = [SfxN, number, number?]; // name, offset in beats, volume

type Seg =
  | {k: 'shot'; c: string; at: number; b: number; e?: 'glitch' | 'whip' | 'zoom'; g?: Grade; z?: [number, number]; o?: string; s?: S[]; fx?: 'flash' | 'leak'}
  | {k: 'panels'; clips: [string, number][]; words: string[]; b: number; look: 'serif' | 'slate'; g?: Grade; s?: S[]; fx?: 'flash' | 'leak'}
  | {k: 'grid'; clips: [string, number][]; b: number; every: number; s?: S[]; fx?: 'flash' | 'leak'}
  | {k: 'collage'; base: [string, number]; cards: Card[]; b: number; s?: S[]; fx?: 'flash' | 'leak'}
  | {k: 'burst'; word: string; b: number; s?: S[]; fx?: 'flash' | 'leak'}
  | {k: 'shrink'; c: string; at: number; b: number; label: string; sub: string; s?: S[]; fx?: 'flash' | 'leak'}
  | {k: 'logo'; b: number; bg?: string; ink?: string; s?: S[]; fx?: 'flash' | 'leak'};

type Ov =
  | {t: 'condensed'; at: number; b: number}
  | {t: 'serifmix'; at: number; b: number}
  | {t: 'redthe'; at: number; b: number}
  | {t: 'gold'; at: number; b: number}
  | {t: 'tiny'; at: number; b: number}
  | {t: 'word'; at: number; b: number; word: string}
  | {t: 'place'; at: number; b: number; top?: number};

type Reel = {id: string; music: string; start: number; beat: number; vol: number; grade: Grade; segs: Seg[]; ovs: Ov[]; teal?: boolean; letterbox?: boolean};

const sh = (c: string, at: number, b: number, extra: Partial<Extract<Seg, {k: 'shot'}>> = {}): Seg => ({k: 'shot', c, at, b, ...extra});
const fast = (list: [string, number][], b: number, extra: Partial<Extract<Seg, {k: 'shot'}>> = {}): Seg[] => list.map(([c, at]) => sh(c, at, b, extra));

// ===================== the six reels =====================
const REELS: Reel[] = [
  // 1) SHOOT DAY: B&W flash-cut intro → "Behind / The / Scenes" panel stack (ref1) → colour montage
  {
    id: 'BtsShootDay', music: 'happytimes', start: 8.487, beat: 0.5, vol: 0.9, grade: 'vivid',
    segs: [
      ...fast([['6596', 2], ['6603', 9], ['6585', 1.5], ['6640', 4.5], ['6602', 2], ['6619', 6.5], ['6599', 19], ['6638', 4], ['6541', 8], ['6616', 3], ['6604', 5], ['6580', 4]], 0.5, {g: 'bw'}),
      {k: 'panels', clips: [['6603', 11], ['6570', 2], ['6596', 15]], words: ['Behind', 'The', 'Scenes'], b: 8, look: 'serif', g: 'bw', s: [['swoosh', 0, 0.5], ['swoosh', 1, 0.5], ['impact', 2, 0.7]]},
      sh('6638', 0, 2, {fx: 'flash', s: [['impact', 0, 0.5]]}), sh('6599', 1, 2), sh('6599', 19, 2), sh('6640', 4, 2), sh('6585', 0.5, 2), sh('6603', 6, 2), sh('6604', 2, 1),
      sh('6541', 7.5, 2), sh('6596', 6, 2), sh('6602', 4, 2), sh('6570', 3, 1), sh('6614', 4, 2, {e: 'whip', s: [['swoosh', -0.2, 0.4]]}), sh('6612', 7, 2), sh('6616', 1, 1),
      sh('6619', 5.5, 2), sh('6620', 3, 2), sh('6585', 5.5, 2, {fx: 'leak'}), sh('6573', 2, 2), sh('6580', 4, 2), sh('6601', 3.5, 2), sh('6596', 20, 3),
      {k: 'logo', b: 4, s: [['boom', 0, 0.5]]},
    ],
    ovs: [{t: 'place', at: 14, b: 4}],
  },

  // 2) THE MATERIAL: glitch intro (ref2) → drop → condensed "BEHIND / THE SCENE" → product-heavy montage, cool grade
  {
    id: 'BtsMaterial', music: 'needforspeed', start: 10.04, beat: 0.6427, vol: 0.9, grade: 'cool',
    segs: [
      ...fast([['6638', 1], ['6640', 1], ['6596', 1], ['6599', 20], ['6585', 6], ['6638', 6], ['6624', 0.5], ['6612', 8]], 0.5, {e: 'glitch', s: [['glitch', 0, 0.3]]}),
      sh('6596', 8, 4, {fx: 'flash', s: [['impact', 0, 0.8]], z: [1.1, 1.18]}),
      sh('6638', 3, 2, {e: 'whip', s: [['swoosh', -0.2, 0.45]]}), sh('6640', 2, 2), sh('6599', 21, 2), sh('6599', 3, 2), sh('6585', 6.5, 2), sh('6615', 1, 2),
      sh('6620', 10, 2, {e: 'zoom'}), sh('6616', 10, 1), sh('6629', 1, 1), sh('6626', 4, 2), sh('6638', 6.5, 2, {fx: 'leak'}), sh('6640', 6, 2), sh('6571', 5, 1),
      sh('6612', 9, 2), sh('6614', 1, 2, {e: 'whip', s: [['swoosh', -0.2, 0.45]]}), sh('6609', 1, 2), sh('6622', 6, 2), sh('6596', 24, 3),
      {k: 'logo', b: 3, s: [['boom', 0, 0.5]]},
    ],
    ovs: [{t: 'condensed', at: 4, b: 4}, {t: 'place', at: 8, b: 4}],
  },

  // 3) SCRIPT SE SCREEN: script & rehearsal story, "Behind SCENES" serif+bold title (ref3), ends shrinking into a card on cream
  {
    id: 'BtsScript', music: 'closeup', start: 18.317, beat: 0.5715, vol: 0.9, grade: 'soft',
    segs: [
      ...fast([['6602', 1], ['6570', 1], ['6626', 2], ['6604', 1], ['6603', 14], ['6620', 1], ['6571', 1], ['6629', 0.5]], 0.5),
      sh('6603', 11.5, 6, {fx: 'leak', s: [['impact', 0, 0.6]]}),
      sh('6570', 4, 2), sh('6602', 6, 2), sh('6604', 6, 2), sh('6626', 8, 2), sh('6620', 6, 2), sh('6619', 11.5, 2), sh('6574', 1, 2), sh('6572', 2, 2, {e: 'whip', s: [['swoosh', -0.2, 0.4]]}),
      sh('6573', 3, 2), sh('6536', 5, 2), sh('6611', 1, 2), sh('6614', 2, 2), sh('6612', 9.3, 2), sh('6541', 8, 2), sh('6580', 3, 2), sh('6602', 9, 2), sh('6609', 2, 2), sh('6622', 4, 2),
      {k: 'shrink', c: '6596', at: 18, b: 3, label: 'Script se Screen tak', sub: PLACE, s: [['sweep', 0, 0.5]]},
      {k: 'logo', b: 3, bg: '#F3EBDD', ink: '#1d1d1d', s: [['pop', 0, 0.5]]},
    ],
    ovs: [{t: 'serifmix', at: 4, b: 6}],
  },

  // 4) SCRAPBOOK: collage pop-ins (ref4) + "BEHIND / THE / SCENES" with a huge red THE, warm golden grade
  {
    id: 'BtsCollage', music: 'trapelectro', start: 11.129, beat: 0.6474, vol: 0.9, grade: 'warm',
    segs: [
      {k: 'collage', base: ['6603', 6], b: 6, s: [0, 1, 2, 3, 4, 5].map((i) => ['shutter', i * 0.8, 0.6] as S), cards: [
        {id: '6604', at: 3, x: 40, y: 230, w: 430, h: 560, r: -5, d: 0}, {id: '6585', at: 1, x: 600, y: 300, w: 420, h: 540, r: 4, d: 15},
        {id: '6541', at: 6.6, x: 90, y: 860, w: 460, h: 600, r: 3, d: 31}, {id: '6624', at: 3, x: 560, y: 930, w: 440, h: 560, r: -4, d: 46},
        {id: '6616', at: 5, x: 300, y: 560, w: 480, h: 620, r: -2, d: 62}, {id: '6612', at: 8, x: 250, y: 1260, w: 560, h: 420, r: 2, d: 78},
      ]},
      sh('6596', 4, 4, {fx: 'flash', s: [['impact', 0, 0.8]], z: [1.06, 1.14]}),
      sh('6640', 5, 2), sh('6599', 20, 2), sh('6603', 15, 2), sh('6585', 7, 2), sh('6638', 2, 2), sh('6619', 6, 2, {fx: 'leak'}), sh('6616', 12, 2), sh('6573', 11, 2),
      sh('6580', 5, 2), sh('6601', 6.5, 2), sh('6626', 10, 2), sh('6596', 10, 2), sh('6620', 12, 2), sh('6614', 0.5, 2),
      {k: 'collage', base: ['6596', 22], b: 4, s: [0, 1, 2, 3].map((i) => ['shutter', i * 0.9, 0.55] as S), cards: [
        {id: '6599', at: 19.8, x: 60, y: 260, w: 440, h: 560, r: -6, d: 0}, {id: '6638', at: 5, x: 580, y: 330, w: 430, h: 550, r: 5, d: 17},
        {id: '6585', at: 5.6, x: 80, y: 1000, w: 440, h: 560, r: 4, d: 34}, {id: '6640', at: 3, x: 570, y: 1060, w: 440, h: 560, r: -3, d: 50},
      ]},
      {k: 'logo', b: 3, s: [['boom', 0, 0.5]]},
    ],
    ovs: [{t: 'redthe', at: 6, b: 4}, {t: 'place', at: 10, b: 4}],
  },

  // 5) LIGHTS CAMERA ACTION: 2x2 grid opener → CAMERA/ROLLING/ACTION slate panels → gold "Behind the Scenes" on the drop (ref5)
  {
    id: 'BtsAction', music: 'catwalk', start: 26.259, beat: 0.4615, vol: 0.85, grade: 'warm',
    segs: [
      {k: 'grid', clips: [['6603', 5], ['6604', 1], ['6585', 1], ['6541', 8]], b: 4, every: 0.5 * 0.4615 * FPS * 2, s: [0, 1, 2, 3].map((i) => ['shutter', i, 0.6] as S)},
      {k: 'panels', clips: [['6541', 7.8], ['6616', 2], ['6612', 6.5]], words: ['CAMERA', 'ROLLING', 'ACTION'], b: 3, look: 'slate',
        s: [['tick', 0, 0.6], ['tick', 1, 0.6], ['clapper', 2, 1.0]]},
      sh('6596', 3, 6, {fx: 'flash', s: [['impact', 0, 0.8]], z: [1.06, 1.16]}),
      ...fast([['6638', 1], ['6640', 3], ['6599', 21], ['6585', 6], ['6614', 3], ['6619', 6], ['6620', 5], ['6603', 10]], 1),
      sh('6599', 2, 2, {fx: 'flash'}), sh('6596', 12, 2), sh('6612', 8, 2), sh('6602', 3, 2), sh('6570', 2, 2), sh('6626', 1, 2), sh('6638', 5, 2, {fx: 'leak'}), sh('6640', 7, 2),
      sh('6585', 2, 2), sh('6604', 8, 2), sh('6580', 4, 2), sh('6601', 2, 2), sh('6616', 14, 2), sh('6609', 1, 2), sh('6619', 12, 2), sh('6629', 2, 2), sh('6622', 8, 2),
      sh('6573', 4, 2), sh('6596', 26, 3),
      {k: 'logo', b: 4, s: [['boom', 0, 0.5]]},
    ],
    ovs: [{t: 'gold', at: 7, b: 14}],
  },

  // 6) CINEMATIC: letterbox + teal-orange, light burst "ROLLING", "ACTION" on the drop, tiny tracked caps title (ref6)
  {
    id: 'BtsCinematic', music: 'motivating', start: 7.644, beat: 0.7438, vol: 0.9, grade: 'teal', teal: true, letterbox: true,
    segs: [
      sh('6640', 9, 1, {e: 'whip'}), sh('6624', 2.8, 1),
      {k: 'burst', word: 'ROLLING', b: 2, s: [['riser', 0, 0.6]]},
      sh('6541', 7.6, 1), sh('6604', 4, 1),
      sh('6603', 6, 2, {fx: 'flash', s: [['clapper', 0, 1.0], ['impact', 0, 0.6]]}),
      sh('6596', 5, 2, {z: [1.04, 1.1]}),
      ...fast([['6599', 20], ['6638', 4], ['6585', 7], ['6620', 2], ['6616', 6], ['6602', 5], ['6612', 6], ['6619', 5], ['6603', 16], ['6640', 3], ['6573', 10], ['6626', 6],
        ['6629', 3], ['6615', 2], ['6599', 3], ['6622', 9], ['6580', 3], ['6570', 1], ['6609', 3], ['6614', 3], ['6604', 9], ['6571', 5], ['6611', 0.5]], 1),
      sh('6596', 17, 2, {fx: 'leak'}), sh('6596', 25, 2),
      {k: 'logo', b: 3, s: [['boom', 0, 0.5]]},
    ],
    ovs: [{t: 'word', at: 6, b: 2, word: 'ACTION'}, {t: 'tiny', at: 8, b: 2}],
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
  return {starts, total: Math.round(acc * r.beat * FPS), beats: acc};
};

const MUSIC: Record<string, string> = {
  happytimes: 'happytimes', needforspeed: 'need-for-speed', closeup: 'closeup', trapelectro: 'trap-electro-vibes', catwalk: 'catwalk', motivating: 'motivating',
};

const ReelView: React.FC<{r: Reel}> = ({r}) => {
  const {starts, total} = segFrames(r);
  const bf = r.beat * FPS;
  const flashes = r.segs.map((s, i) => (s.fx === 'flash' ? starts[i] : -1)).filter((x) => x >= 0);
  const leaks = r.segs.map((s, i) => (s.fx === 'leak' ? starts[i] : -1)).filter((x) => x >= 0);
  return (
    <AbsoluteFill style={{background: '#000'}}>
      {r.segs.map((s, i) => {
        const d = (i + 1 < r.segs.length ? starts[i + 1] : total) - starts[i];
        const g = ('g' in s && s.g) || r.grade;
        let node: React.ReactNode = null;
        if (s.k === 'shot') node = <Clip id={s.c} at={s.at} dur={d} grade={g} enter={s.e} z={s.z} origin={s.o} />;
        if (s.k === 'panels') node = <Panels3 clips={s.clips.map(([id, at]) => ({id, at}))} words={s.words} beatF={bf} grade={g} look={s.look} />;
        if (s.k === 'grid') node = <Grid4 clips={s.clips.map(([id, at]) => ({id, at}))} every={bf} grade={g} />;
        if (s.k === 'collage') node = <Collage base={{id: s.base[0], at: s.base[1]}} cards={s.cards.map((c) => ({...c, d: Math.round((c.d / 15) * bf * 0.8)}))} grade={g} dur={d} />;
        if (s.k === 'burst') node = <Burst word={s.word} dur={d} />;
        if (s.k === 'shrink') node = <CardShrink id={s.c} at={s.at} dur={d} grade={g} label={s.label} sub={s.sub} />;
        if (s.k === 'logo') node = <LogoEnd bg={s.bg} ink={s.ink} />;
        return (
          <Sequence key={i} from={starts[i]} durationInFrames={d}>
            {node}
          </Sequence>
        );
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
        return <Sequence key={`o${i}`} from={from} durationInFrames={d}>{node}</Sequence>;
      })}
      {r.letterbox && <Letterbox h={210} />}
      <FlashAt frames={flashes} len={5} strength={0.75} />
      <LightLeaks frames={leaks} len={18} />
      {/* sound: one music track, cut on its beats; SFX only on transitions */}
      <Audio src={staticFile(`reels/bts/music/${MUSIC[r.music]}.mp3`)} startFrom={Math.round(r.start * FPS)}
        volume={(fr) => r.vol * interpolate(fr, [0, 4, total - 36, total], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})} />
      {r.segs.flatMap((s, i) => (s.s ?? []).map(([n, off, v], k) => (
        <Sequence key={`s${i}-${k}`} from={Math.max(0, starts[i] + Math.round(off * bf))} durationInFrames={90}>
          <Audio src={staticFile(`reels/top-grill-bts/v2/${n}.mp3`)} volume={v ?? 0.5} />
        </Sequence>
      )))}
      {r.ovs.filter((o) => ['condensed', 'redthe', 'gold', 'serifmix'].includes(o.t)).map((o, i) => (
        <Sequence key={`r${i}`} from={Math.max(0, Math.round((o.at - 2) * bf))} durationInFrames={Math.round(2 * bf) + 4}>
          <Audio src={staticFile('reels/top-grill-bts/v2/riser.mp3')} volume={0.35} startFrom={Math.max(0, Math.round(2.6 * FPS - 2 * bf))} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

export const BTS_REELS = REELS.map((r) => ({id: r.id, frames: segFrames(r).total, C: () => <ReelView r={r} />}));
