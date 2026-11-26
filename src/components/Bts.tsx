import React from 'react';
import {AbsoluteFill, Img, OffthreadVideo, Sequence, interpolate, random, spring, staticFile, useCurrentFrame, useVideoConfig, Easing} from 'remotion';
import {loadFont as loadPlay} from '@remotion/google-fonts/PlayfairDisplay';
import {loadFont as loadBebas} from '@remotion/google-fonts/BebasNeue';
import {loadFont as loadMont} from '@remotion/google-fonts/Montserrat';
import {loadFont as loadCorm} from '@remotion/google-fonts/Cormorant';

// BTS kit: building blocks learned from the client's 6 reference reels (reference/BTS_STYLE_GUIDE.md).
export const PLAY = loadPlay('normal', {weights: ['700', '900'], subsets: ['latin']}).fontFamily;
loadPlay('italic', {weights: ['700'], subsets: ['latin']});
export const BEBAS = loadBebas('normal', {weights: ['400'], subsets: ['latin']}).fontFamily;
export const MONT = loadMont('normal', {weights: ['600', '700', '800', '900'], subsets: ['latin']}).fontFamily;
export const CORM = loadCorm('italic', {weights: ['600'], subsets: ['latin']}).fontFamily;

export const CL = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const easeOut = Easing.out(Easing.cubic);
export const PLACE = 'TOPGRILLS MATERIAL WAREHOUSE';
export const clipSrc = (id: string) => staticFile(`reels/top-grill-doc/clips/${id}.mp4`);

export type Grade = 'bw' | 'warm' | 'teal' | 'cool' | 'vivid' | 'soft' | 'none';
export const gradeFilter = (g: Grade) =>
  ({
    bw: 'grayscale(1) contrast(1.18) brightness(1.03)',
    warm: 'sepia(0.2) saturate(1.18) contrast(1.08) brightness(1.03)',
    teal: 'contrast(1.14) saturate(1.12) brightness(0.98)',
    cool: 'contrast(1.16) saturate(0.92) brightness(0.98) hue-rotate(-6deg)',
    vivid: 'contrast(1.1) saturate(1.32) brightness(1.02)',
    soft: 'sepia(0.12) contrast(0.96) saturate(1.06) brightness(1.06)',
    none: 'contrast(1.05)',
  })[g];

/** One footage shot, cover-fit, slow push, grade, optional glitch-in / whip-in. */
// clips stored upside down in the proxy set (phone rotation lost)
const FLIP180 = new Set(['6601']);
export const Clip: React.FC<{id: string; at: number; dur: number; grade: Grade; z?: [number, number]; origin?: string; enter?: 'glitch' | 'whip' | 'zoom'; rate?: number}> = ({
  id, at, dur, grade, z = [1.04, 1.12], origin = '50% 45%', enter, rate = 1,
}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  let tx = 0, sc = interpolate(f, [0, dur], z, CL), extra = '';
  if (enter === 'whip') {
    const p = interpolate(f, [0, 6], [1, 0], {...CL, easing: easeOut});
    tx = p * 40;
    if (p > 0.02) extra = ` blur(${p * 24}px)`;
  }
  if (enter === 'zoom') {
    const p = interpolate(f, [0, 7], [1, 0], {...CL, easing: easeOut});
    sc *= 1 + p * 0.35;
    if (p > 0.02) extra = ` blur(${p * 12}px)`;
  }
  if (enter === 'glitch' && f < 5) {
    const a = (5 - f) * 4;
    tx = (random(`g${id}${at}${f}`) - 0.5) * 6;
    extra = ` drop-shadow(${a}px 0 0 rgba(255,0,60,0.75)) drop-shadow(${-a}px 0 0 rgba(0,220,255,0.75))`;
  }
  return (
    <AbsoluteFill style={{overflow: 'hidden', background: '#000', transform: FLIP180.has(id) ? 'rotate(180deg)' : undefined}}>
      <OffthreadVideo src={clipSrc(id)} startFrom={Math.round(at * fps)} playbackRate={rate} muted
        style={{width: '100%', height: '100%', objectFit: 'cover', transformOrigin: origin, transform: `translateX(${tx}%) scale(${sc})`, filter: gradeFilter(grade) + extra}} />
    </AbsoluteFill>
  );
};

/** Clip inside a box (for panels, grids, collage cards). */
const BoxClip: React.FC<{id: string; at: number; grade: Grade; style?: React.CSSProperties; push?: number}> = ({id, at, grade, style, push = 0}) => {
  const {fps} = useVideoConfig();
  const f = useCurrentFrame();
  return (
    <div style={{overflow: 'hidden', background: '#111', ...style}}>
      <OffthreadVideo src={clipSrc(id)} startFrom={Math.round(at * fps)} muted
        style={{width: '100%', height: '100%', objectFit: 'cover', filter: gradeFilter(grade), transform: `scale(${1.05 + push * f})`}} />
    </div>
  );
};

// ---------------- section types ----------------

/** ref1: three horizontal panels drop in on consecutive beats, one serif word each. Also ref5 slate (CAMERA/ROLLING/ACTION). */
export const Panels3: React.FC<{clips: {id: string; at: number}[]; words: string[]; beatF: number; grade: Grade; look: 'serif' | 'slate'}> = ({clips, words, beatF, grade, look}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const H = 1920 / 3;
  return (
    <AbsoluteFill style={{background: '#000'}}>
      {clips.map((c, i) => {
        const d = Math.round(i * beatF);
        if (f < d) return null;
        const s = spring({frame: f - d, fps, config: {damping: 16, mass: 0.6}});
        const ws = spring({frame: f - d - 2, fps, config: {damping: 13, mass: 0.5}});
        const mid = i === 1 && look === 'serif';
        return (
          <Sequence key={i} from={d} layout="none"><div style={{position: 'absolute', left: 0, right: 0, top: i * H, height: H - 4, overflow: 'hidden', opacity: Math.min(1, s * 1.5),
            transform: `translateY(${(1 - s) * -60}px)`}}>
            <BoxClip id={c.id} at={c.at} grade={grade} style={{position: 'absolute', inset: 0}} push={0.0008} />
            <AbsoluteFill style={{background: 'rgba(0,0,0,0.18)'}} />
            <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center'}}>
              {look === 'serif' ? (
                <div style={{fontFamily: PLAY, fontWeight: mid ? 700 : 900, fontStyle: mid ? 'italic' : 'normal', fontSize: mid ? 120 : 176, color: '#fff',
                  opacity: (mid ? 0.6 : 1) * ws, transform: `translateY(${(1 - ws) * 40}px)`, letterSpacing: 1, textShadow: '0 8px 30px rgba(0,0,0,0.45)'}}>{words[i]}</div>
              ) : (
                <div style={{fontFamily: MONT, fontWeight: 900, fontSize: 132, color: '#FFD60A', letterSpacing: 2, transform: `scale(${interpolate(ws, [0, 1], [1.4, 1])})`,
                  opacity: ws, textShadow: '0 6px 24px rgba(0,0,0,0.6)'}}>{words[i]}</div>
              )}
            </AbsoluteFill>
          </div></Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

/** ref5: a 2x2 grid of rounded clip cards filling one by one. */
export const Grid4: React.FC<{clips: {id: string; at: number}[]; every: number; grade: Grade}> = ({clips, every, grade}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const W = 486, H = 864, gx = 36, gy = 64;
  return (
    <AbsoluteFill style={{background: '#000'}}>
      {clips.slice(0, 4).map((c, i) => {
        const d = Math.round(i * every);
        if (f < d) return null;
        const s = spring({frame: f - d, fps, config: {damping: 14, mass: 0.5}});
        const x = gx + (i % 2) * (W + gx), y = gy + Math.floor(i / 2) * (H + gy);
        return <Sequence key={i} from={d} layout="none"><BoxClip id={c.id} at={c.at} grade={grade} push={0.001}
          style={{position: 'absolute', left: x, top: y, width: W, height: H, borderRadius: 34, transform: `scale(${interpolate(s, [0, 1], [0.7, 1])})`, opacity: s}} /></Sequence>;
      })}
    </AbsoluteFill>
  );
};

/** ref4: dimmed base shot with white-bordered clip cards popping in at angles (scrapbook). */
export type Card = {id: string; at: number; x: number; y: number; w: number; h: number; r: number; d: number};
export const Collage: React.FC<{base: {id: string; at: number}; cards: Card[]; grade: Grade; dur: number}> = ({base, cards, grade, dur}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  return (
    <AbsoluteFill>
      <Clip id={base.id} at={base.at} dur={dur} grade={grade} />
      <AbsoluteFill style={{background: 'rgba(0,0,0,0.35)'}} />
      {cards.map((c, i) => {
        if (f < c.d) return null;
        const s = spring({frame: f - c.d, fps, config: {damping: 13, mass: 0.6}});
        return <Sequence key={i} from={c.d} layout="none"><BoxClip id={c.id} at={c.at} grade={grade}
          style={{position: 'absolute', left: c.x, top: c.y, width: c.w, height: c.h, border: '10px solid #fbf7ef', boxShadow: '0 24px 50px rgba(0,0,0,0.55)',
            transform: `rotate(${c.r}deg) scale(${interpolate(s, [0, 1], [1.35, 1])})`, opacity: Math.min(1, s * 1.8)}} /></Sequence>;
      })}
    </AbsoluteFill>
  );
};

/** ref6: black frame, a bright light burst blooms open, a condensed yellow word inside. */
export const Burst: React.FC<{word: string; dur: number}> = ({word, dur}) => {
  const f = useCurrentFrame();
  const r = interpolate(f, [0, dur * 0.7], [80, 1500], {...CL, easing: easeOut});
  const w = interpolate(f, [4, 10], [0, 1], CL);
  return (
    <AbsoluteFill style={{background: '#000'}}>
      <AbsoluteFill style={{background: `radial-gradient(circle at 50% 46%, #fbf8ea 0px, #eaf4f4 ${r * 0.35}px, #3f8fb8 ${r * 0.62}px, #0b2a44 ${r * 0.85}px, #000 ${r}px)`}} />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center'}}>
        <div style={{fontFamily: BEBAS, fontSize: 170, letterSpacing: 6, color: '#FFE600', opacity: w, marginTop: -80}}>{word}</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** ref3 ending: the shot shrinks into a rounded card on cream with a label. */
export const CardShrink: React.FC<{id: string; at: number; dur: number; grade: Grade; label: string; sub: string}> = ({id, at, dur, grade, label, sub}) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [0, 14], [0, 1], {...CL, easing: Easing.inOut(Easing.cubic)});
  const sc = interpolate(p, [0, 1], [1, 0.6]);
  const t = interpolate(f, [12, 22], [0, 1], CL);
  return (
    <AbsoluteFill style={{background: '#F3EBDD'}}>
      <div style={{position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, transform: `translateY(${-p * 190}px) scale(${sc})`, borderRadius: p * 70, overflow: 'hidden',
        boxShadow: `0 40px 80px rgba(0,0,0,${0.35 * p})`}}>
        <Clip id={id} at={at} dur={dur} grade={grade} />
      </div>
      <div style={{position: 'absolute', left: 0, right: 0, top: 1490, textAlign: 'center', opacity: t, transform: `translateY(${(1 - t) * 30}px)`}}>
        <div style={{fontFamily: PLAY, fontStyle: 'italic', fontWeight: 700, fontSize: 78, color: '#1d1d1d'}}>{label}</div>
        <div style={{fontFamily: MONT, fontWeight: 700, fontSize: 26, letterSpacing: 8, color: '#8a6d3b', marginTop: 10}}>{sub}</div>
      </div>
    </AbsoluteFill>
  );
};

/** End: small lion logo on a plain background (all refs end like this). */
export const LogoEnd: React.FC<{bg?: string; ink?: string}> = ({bg = '#000', ink = '#fff'}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: f, fps, config: {damping: 16, mass: 0.7}});
  const t = interpolate(f, [8, 18], [0, 1], CL);
  return (
    <AbsoluteFill style={{background: bg, alignItems: 'center', justifyContent: 'center'}}>
      <Img src={staticFile('brand/logo.png')} style={{width: 210, height: 231, objectFit: 'contain', opacity: s, transform: `scale(${0.85 + 0.15 * s})`, marginTop: -60}} />
      <div style={{fontFamily: MONT, fontWeight: 800, fontSize: 40, letterSpacing: 14, color: ink, marginTop: 34, opacity: t}}>TOP GRILLS</div>
      <div style={{fontFamily: MONT, fontWeight: 600, fontSize: 24, letterSpacing: 6, color: ink, opacity: 0.6 * t, marginTop: 10}}>topgrills.in</div>
    </AbsoluteFill>
  );
};

// ---------------- title overlays ----------------

/** ref2: condensed white block title with a small kicker. */
export const TitleCondensed: React.FC<{kicker: string; lines: string[]}> = ({kicker, lines}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center'}}>
      <div style={{textAlign: 'center', marginTop: -60}}>
        <div style={{fontFamily: MONT, fontWeight: 700, fontSize: 24, letterSpacing: 7, color: '#fff', opacity: interpolate(f, [0, 8], [0, 1], CL), marginBottom: 6,
          textShadow: '0 2px 10px rgba(0,0,0,0.7)'}}>{kicker}</div>
        {lines.map((l, i) => {
          const p = interpolate(f, [2 + i * 3, 10 + i * 3], [1, 0], {...CL, easing: easeOut});
          return (
            <div key={i} style={{overflow: 'hidden'}}>
              <div style={{fontFamily: BEBAS, fontSize: 250, lineHeight: 0.86, color: '#fff', transform: `translateY(${p * 100}%)`, textShadow: '0 10px 40px rgba(0,0,0,0.45)'}}>{l}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/** ref3: italic serif word + heavy coloured sans word whose letters wave in. */
export const TitleSerifMix: React.FC<{a: string; b: string; color: string}> = ({a, b, color}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const ia = interpolate(f, [0, 10], [0, 1], CL);
  const track = interpolate(f, [6, 26], [30, 2], {...CL, easing: easeOut});
  return (
    <div style={{position: 'absolute', left: 80, right: 60, top: 1030}}>
      <div style={{fontFamily: PLAY, fontStyle: 'italic', fontWeight: 700, fontSize: 138, color: '#fff', opacity: ia, transform: `translateX(${(1 - ia) * -40}px)`,
        textShadow: '0 6px 26px rgba(0,0,0,0.5)', lineHeight: 1}}>{a}</div>
      <div style={{fontFamily: MONT, fontWeight: 900, fontSize: 168, color, letterSpacing: track, lineHeight: 1, marginTop: -6, textShadow: '0 8px 30px rgba(0,0,0,0.45)'}}>
        {[...b].map((ch, i) => {
          const s = spring({frame: f - 6 - i * 2, fps, config: {damping: 10, mass: 0.4}});
          return <span key={i} style={{display: 'inline-block', transform: `translateY(${(1 - s) * 70}px)`, opacity: Math.min(1, s * 2)}}>{ch}</span>;
        })}
      </div>
    </div>
  );
};

/** ref4: small wide-tracked serif words with a huge red word between. */
export const TitleRedThe: React.FC<{top: string; big: string; bottom: string; color: string}> = ({top, big, bottom, color}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: f - 3, fps, config: {damping: 11, mass: 0.6}});
  const t = interpolate(f, [0, 10], [0, 1], CL);
  const small: React.CSSProperties = {fontFamily: PLAY, fontWeight: 700, fontSize: 64, letterSpacing: 22, color: '#fff', opacity: t, textShadow: '0 4px 20px rgba(0,0,0,0.6)'};
  return (
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center'}}>
      <div style={{textAlign: 'center', marginTop: -120}}>
        <div style={{...small, transform: `translateY(${(1 - t) * -20}px)`}}>{top}</div>
        <div style={{fontFamily: MONT, fontWeight: 900, fontSize: 250, lineHeight: 1, color, transform: `scale(${interpolate(s, [0, 1], [1.6, 1])})`, opacity: Math.min(1, s * 2),
          textShadow: '0 10px 40px rgba(0,0,0,0.45)'}}>{big}</div>
        <div style={{...small, transform: `translateY(${(1 - t) * 20}px)`}}>{bottom}</div>
      </div>
    </AbsoluteFill>
  );
};

/** ref5: gold serif "Behind the Scenes" with a glowing neon frame sweeping round the subject. */
export const TitleGold: React.FC<{dur: number}> = ({dur}) => {
  const f = useCurrentFrame();
  const a = interpolate(f, [0, 8], [0, 1], CL);
  const b = interpolate(f, [5, 13], [0, 1], CL);
  const sweep = interpolate(f, [2, 20], [0, 1], {...CL, easing: easeOut});
  const neonOut = interpolate(f, [24, 34], [1, 0], CL);
  const out = interpolate(f, [dur - 6, dur], [1, 0], CL);
  const gold = '#F6C945';
  const serif: React.CSSProperties = {fontFamily: PLAY, fontWeight: 900, fontSize: 150, color: gold, lineHeight: 1, textShadow: '0 6px 24px rgba(0,0,0,0.45)'};
  return (
    <AbsoluteFill style={{opacity: out}}>
      <AbsoluteFill style={{background: 'linear-gradient(180deg, rgba(0,0,0,0) 48%, rgba(0,0,0,0.5) 62%, rgba(0,0,0,0.5) 74%, rgba(0,0,0,0) 86%)', opacity: a}} />
      <svg width={1080} height={1920} style={{position: 'absolute', inset: 0, opacity: neonOut}}>
        <defs>
          <filter id="neonglow"><feGaussianBlur stdDeviation="9" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        <rect x={120} y={360} width={840} height={1180} rx={70} fill="none" stroke="#ff4d6d" strokeWidth={10} filter="url(#neonglow)"
          pathLength={1} strokeDasharray={1} strokeDashoffset={1 - sweep} />
      </svg>
      <div style={{position: 'absolute', left: 120, top: 1110, ...serif, opacity: a, transform: `translateX(${(1 - a) * -50}px)`}}>Behind</div>
      <div style={{position: 'absolute', left: 700, top: 1168, fontFamily: CORM, fontStyle: 'italic', fontWeight: 600, fontSize: 70, color: '#fff', opacity: b}}>the</div>
      <div style={{position: 'absolute', left: 330, top: 1250, ...serif, opacity: b, transform: `translateX(${(1 - b) * 50}px)`}}>Scenes</div>
    </AbsoluteFill>
  );
};

/** ref6: tiny wide-tracked caps line, subtle and premium. */
export const TitleTiny: React.FC<{text: string; sub?: string; dur: number}> = ({text, sub, dur}) => {
  const f = useCurrentFrame();
  const o = Math.min(interpolate(f, [0, 10], [0, 1], CL), interpolate(f, [dur - 8, dur], [1, 0], CL));
  const ls = interpolate(f, [0, dur], [14, 22], CL);
  return (
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', opacity: o}}>
      <div style={{fontFamily: MONT, fontWeight: 600, fontSize: 40, letterSpacing: ls, color: '#fff', textShadow: '0 2px 14px rgba(0,0,0,0.7)', marginTop: 120}}>{text}</div>
      {sub && <div style={{fontFamily: MONT, fontWeight: 600, fontSize: 22, letterSpacing: 8, color: '#fff', opacity: 0.75, marginTop: 18, textShadow: '0 2px 10px rgba(0,0,0,0.7)'}}>{sub}</div>}
    </AbsoluteFill>
  );
};

/** ref6: one huge condensed slate word punching in. */
export const TitleWord: React.FC<{word: string; color?: string}> = ({word, color = '#FFE600'}) => {
  const f = useCurrentFrame();
  const sc = interpolate(f, [0, 6], [1.25, 1], {...CL, easing: easeOut});
  return (
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center'}}>
      <div style={{fontFamily: BEBAS, fontSize: 300, color, letterSpacing: 4, transform: `scale(${sc})`, textShadow: '0 10px 40px rgba(0,0,0,0.5)'}}>{word}</div>
    </AbsoluteFill>
  );
};

/** Small place line with hairlines either side. */
export const PlaceLine: React.FC<{dur: number; top?: number; text?: string}> = ({dur, top = 1460, text = PLACE}) => {
  const f = useCurrentFrame();
  const o = Math.min(interpolate(f, [0, 10], [0, 1], CL), interpolate(f, [dur - 8, dur], [1, 0], CL));
  const w = interpolate(f, [0, 16], [0, 90], {...CL, easing: easeOut});
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22, opacity: o}}>
      <div style={{width: w, height: 2, background: '#fff'}} />
      <div style={{fontFamily: MONT, fontWeight: 700, fontSize: 26, letterSpacing: 8, color: '#fff', textShadow: '0 2px 10px rgba(0,0,0,0.7)'}}>{text}</div>
      <div style={{width: w, height: 2, background: '#fff'}} />
    </div>
  );
};

/** Film grain + soft vignette, always on. */
export const Grain: React.FC = () => {
  const f = useCurrentFrame();
  const seed = Math.floor(f / 2);
  return (
    <>
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 58%, rgba(0,0,0,0.38) 100%)'}} />
      <AbsoluteFill style={{opacity: 0.08, mixBlendMode: 'overlay'}}>
        <svg width="100%" height="100%">
          <filter id={`bg${seed}`}><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={seed} /></filter>
          <rect width="100%" height="100%" filter={`url(#bg${seed})`} />
        </svg>
      </AbsoluteFill>
    </>
  );
};

/** Teal-orange split tone for the cinematic look (ref6). */
export const TealOrange: React.FC = () => (
  <AbsoluteFill style={{background: 'linear-gradient(180deg, rgba(0,110,130,0.22) 0%, rgba(0,0,0,0) 45%, rgba(255,130,40,0.2) 100%)', mixBlendMode: 'soft-light'}} />
);

export const Letterbox: React.FC<{h?: number}> = ({h = 200}) => (
  <>
    <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: h, background: '#000'}} />
    <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: h, background: '#000'}} />
  </>
);
