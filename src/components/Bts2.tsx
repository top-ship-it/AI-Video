import React from 'react';
import {AbsoluteFill, OffthreadVideo, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {loadFont as loadCaveat} from '@remotion/google-fonts/Caveat';
import {BEBAS, CL, Clip, Grade, MONT, PLAY, clipSrc, gradeFilter} from './Bts';

// v2 additions: premium per-reel text styles + effects adapted from the skill packs
// (shutter-stack, match-cut, led-matrix-text, digital-zoom viewfinder).
export const CAVEAT2 = loadCaveat('normal', {weights: ['700'], subsets: ['latin']}).fontFamily;

export type LineStyle = 'serif' | 'bebas' | 'soft' | 'tape' | 'led' | 'sub';

const rich = (t: string, hl: React.CSSProperties) =>
  t.split(/(\*[^*]+\*)/g).map((p, i) => (p.startsWith('*') ? <span key={i} style={hl}>{p.slice(1, -1)}</span> : <span key={i}>{p}</span>));

/** Short punchy line, styled per reel, always in a face-free band (lower area or the letterbox bar). */
export const TextLine: React.FC<{text: string; style: LineStyle; dur: number; top?: number}> = ({text, style, dur, top}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: f, fps, config: {damping: 15, mass: 0.5}});
  const out = interpolate(f, [dur - 6, dur], [1, 0], CL);
  const o = Math.min(1, s * 1.6) * out;
  const box = (y: number, child: React.ReactNode) => (
    <div style={{position: 'absolute', left: 50, right: 50, top: top ?? y, display: 'flex', justifyContent: 'center', opacity: o}}>{child}</div>
  );
  if (style === 'serif')
    return box(1470, <div style={{fontFamily: PLAY, fontStyle: 'italic', fontWeight: 700, fontSize: 66, color: '#fff', textAlign: 'center', lineHeight: 1.1,
      transform: `translateY(${(1 - s) * 30}px)`, filter: `blur(${(1 - s) * 6}px)`, textShadow: '0 4px 24px rgba(0,0,0,0.8), 0 0 2px rgba(0,0,0,0.6)'}}>
      {rich(text, {color: '#FFD45C', fontFamily: MONT, fontStyle: 'normal', fontWeight: 900, letterSpacing: 1})}</div>);
  if (style === 'bebas')
    return box(1450, <div style={{fontFamily: BEBAS, fontSize: 104, letterSpacing: 3, color: '#fff', textAlign: 'center', lineHeight: 0.95,
      transform: `scale(${interpolate(s, [0, 1], [1.25, 1])})`, textShadow: '0 6px 26px rgba(0,0,0,0.75)'}}>
      {rich(text, {color: '#5CE1FF'})}</div>);
  if (style === 'soft')
    return box(1460, <div style={{background: 'rgba(250,244,232,0.94)', borderRadius: 999, padding: '16px 40px', boxShadow: '0 14px 40px rgba(0,0,0,0.35)',
      transform: `translateY(${(1 - s) * 40}px) scale(${0.92 + 0.08 * s})`, fontFamily: PLAY, fontStyle: 'italic', fontWeight: 700, fontSize: 52, color: '#1d1d1d', whiteSpace: 'nowrap'}}>
      {rich(text, {color: '#B8821F', fontFamily: MONT, fontStyle: 'normal', fontWeight: 900})}</div>);
  if (style === 'tape')
    return box(1480, <div style={{background: 'rgba(255,214,90,0.95)', padding: '10px 38px 14px', transform: `rotate(-2.5deg) scale(${interpolate(s, [0, 1], [1.3, 1])})`,
      boxShadow: '0 10px 24px rgba(0,0,0,0.35)', fontFamily: CAVEAT2, fontWeight: 700, fontSize: 76, color: '#1b1b1b', whiteSpace: 'nowrap',
      clipPath: 'polygon(2% 0, 98% 4%, 100% 100%, 0 96%)'}}>{rich(text, {color: '#C2271B'})}</div>);
  if (style === 'led') return box(1460, <Led text={text} on={s} size={88} />);
  return (
    <div style={{position: 'absolute', left: 40, right: 40, top: top ?? 1772, textAlign: 'center', opacity: o, fontFamily: MONT, fontWeight: 600, fontSize: 32, letterSpacing: 8, color: '#fff'}}>
      {rich(text, {color: '#FFB35C'})}
    </div>
  );
};

/** LED dot-matrix sign text (led-matrix-text skill). */
export const Led: React.FC<{text: string; on?: number; size?: number; color?: string}> = ({text, on = 1, size = 110, color = '#FFC93C'}) => {
  const f = useCurrentFrame();
  const flick = 0.9 + 0.1 * Math.abs(Math.sin(f * 1.7));
  const cell = Math.max(6, Math.round(size / 11));
  const dots = `radial-gradient(circle, #000 58%, transparent 64%)`;
  const txt = {fontFamily: MONT, fontWeight: 900, fontSize: size, letterSpacing: Math.round(size * 0.06), lineHeight: 1, whiteSpace: 'nowrap' as const};
  return (
    <div style={{position: 'relative', padding: '18px 36px', background: 'rgba(8,8,10,0.88)', borderRadius: 18, border: '3px solid rgba(255,201,60,0.35)', opacity: on,
      transform: `scale(${0.9 + 0.1 * on})`, boxShadow: '0 12px 40px rgba(0,0,0,0.5)'}}>
      {/* glow sits on the parent so it is applied after the dot mask (keeps letters crisp) */}
      <div style={{filter: `drop-shadow(0 0 6px ${color}) drop-shadow(0 0 16px ${color}aa)`, opacity: flick}}>
        <div style={{...txt, color, WebkitMaskImage: dots, maskImage: dots, WebkitMaskSize: `${cell}px ${cell}px`, maskSize: `${cell}px ${cell}px`}}>{text.replace(/\*/g, '')}</div>
      </div>
    </div>
  );
};

/** Match-cut: a word locked in the same spot while the shot under it changes (match-cut skill). */
export const MatchWord: React.FC<{words: string[]; everyF: number; color?: string; top?: number}> = ({words, everyF, color = '#E3261B', top = 1400}) => {
  const f = useCurrentFrame();
  const i = Math.min(words.length - 1, Math.floor(f / everyF));
  const lf = f - i * everyF;
  const sc = interpolate(lf, [0, 4], [1.18, 1], CL);
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top, display: 'flex', justifyContent: 'center'}}>
      <div style={{border: `9px solid ${color}`, padding: '4px 34px', background: 'rgba(255,255,255,0.93)', transform: `scale(${sc})`,
        fontFamily: BEBAS, fontSize: 160, lineHeight: 1, letterSpacing: 4, color: '#111', boxShadow: '0 16px 40px rgba(0,0,0,0.4)'}}>{words[i]}</div>
    </div>
  );
};

const CardClip: React.FC<{id: string; at: number; grade: Grade; w: number; h: number}> = ({id, at, grade, w, h}) => {
  const {fps} = useVideoConfig();
  return (
    <div style={{width: w, height: h, overflow: 'hidden', background: '#111'}}>
      <OffthreadVideo src={clipSrc(id)} startFrom={Math.round(at * fps)} muted style={{width: '100%', height: '100%', objectFit: 'cover', filter: gradeFilter(grade)}} />
    </div>
  );
};

/** Shutter-stack: photo cards drop in on a camera flash and stack up (shutter-stack skill). */
export const ShutterStack: React.FC<{cards: {id: string; at: number; cap: string}[]; everyF: number; grade: Grade; dur: number}> = ({cards, everyF, grade, dur}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const pos: [number, number, number][] = [[110, 300, -7], [330, 390, 5], [130, 520, 3], [310, 610, -4]];
  return (
    <AbsoluteFill style={{background: '#000'}}>
      <AbsoluteFill style={{filter: 'blur(24px) brightness(0.45)', transform: 'scale(1.15)'}}>
        <Clip id={cards[0].id} at={cards[0].at} dur={dur} grade={grade} />
      </AbsoluteFill>
      {cards.map((c, i) => {
        const d = Math.round(i * everyF);
        if (f < d) return null;
        const s = spring({frame: f - d, fps, config: {damping: 14, mass: 0.6}});
        const [x, y, r] = pos[i % pos.length];
        return (
          <Sequence key={i} from={d} layout="none">
            <div style={{position: 'absolute', left: x, top: y, width: 640, padding: '22px 22px 96px', background: '#fbf8f1', boxShadow: '0 30px 70px rgba(0,0,0,0.55)',
              transform: `rotate(${r}deg) scale(${interpolate(s, [0, 1], [1.4, 1])})`, opacity: Math.min(1, s * 2), boxSizing: 'border-box'}}>
              <CardClip id={c.id} at={c.at} grade={grade} w={596} h={740} />
              <div style={{fontFamily: CAVEAT2, fontWeight: 700, fontSize: 62, color: '#222', textAlign: 'center', marginTop: 10}}>{c.cap}</div>
            </div>
          </Sequence>
        );
      })}
      {cards.map((_, i) => {
        const d = Math.round(i * everyF);
        return f >= d && f < d + 4 ? <AbsoluteFill key={`fl${i}`} style={{background: '#fff', opacity: interpolate(f - d, [0, 4], [0.85, 0], CL)}} /> : null;
      })}
    </AbsoluteFill>
  );
};

/** Camera viewfinder overlay (digital-zoom skill): corner brackets, blinking REC, timecode. */
export const RecFrame: React.FC<{inset?: number; top?: number; bottom?: number}> = ({inset = 60, top = 250, bottom = 250}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const on = Math.floor(f / 15) % 2 === 0;
  const tc = `00:${String(Math.floor(f / fps / 60)).padStart(2, '0')}:${String(Math.floor(f / fps) % 60).padStart(2, '0')}:${String(f % fps).padStart(2, '0')}`;
  const L = 70, T = 5, c = 'rgba(255,255,255,0.9)';
  const corner = (st: React.CSSProperties) => <div style={{position: 'absolute', width: L, height: L, ...st}} />;
  return (
    <AbsoluteFill style={{pointerEvents: 'none', fontFamily: MONT, fontWeight: 700, color: '#fff', fontSize: 28, letterSpacing: 2}}>
      {corner({left: inset, top, borderLeft: `${T}px solid ${c}`, borderTop: `${T}px solid ${c}`})}
      {corner({right: inset, top, borderRight: `${T}px solid ${c}`, borderTop: `${T}px solid ${c}`})}
      {corner({left: inset, bottom, borderLeft: `${T}px solid ${c}`, borderBottom: `${T}px solid ${c}`})}
      {corner({right: inset, bottom, borderRight: `${T}px solid ${c}`, borderBottom: `${T}px solid ${c}`})}
      <div style={{position: 'absolute', left: inset + 26, top: top + 22, display: 'flex', alignItems: 'center', gap: 10, textShadow: '0 2px 6px rgba(0,0,0,0.6)'}}>
        <div style={{width: 18, height: 18, borderRadius: 9, background: '#ff3b30', opacity: on ? 1 : 0.2}} />REC
      </div>
      <div style={{position: 'absolute', right: inset + 26, top: top + 22, textShadow: '0 2px 6px rgba(0,0,0,0.6)', fontVariantNumeric: 'tabular-nums'}}>{tc}</div>
    </AbsoluteFill>
  );
};

/** LED countdown 3·2·1 (one number per beat). */
export const LedCount: React.FC<{everyF: number; from?: number}> = ({everyF, from = 3}) => {
  const f = useCurrentFrame();
  const n = Math.max(1, from - Math.floor(f / everyF));
  const lf = f % everyF;
  return (
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.35)'}}>
      <div style={{transform: `scale(${interpolate(lf, [0, 5], [1.3, 1], CL)})`}}><Led text={String(n)} size={300} /></div>
    </AbsoluteFill>
  );
};

/** Subtle zoom pulse on every music beat. */
export const Pulse: React.FC<{beatF: number; offset: number; children: React.ReactNode}> = ({beatF, offset, children}) => {
  const f = useCurrentFrame();
  const since = (((f + offset) % beatF) + beatF) % beatF;
  return <AbsoluteFill style={{transform: `scale(${1 + 0.018 * Math.exp(-since / 3.5)})`}}>{children}</AbsoluteFill>;
};
