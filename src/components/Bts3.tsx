import React from 'react';
import {AbsoluteFill, Freeze, Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing} from 'remotion';
import {BEBAS, CL, Clip, Grade, MONT, PLAY, clipSrc, gradeFilter} from './Bts';
import {CAVEAT2, Led, LineStyle} from './Bts2';

// v3 premium kit: depth titles (text behind the person), freeze-frame character intros,
// velocity speed-ramps, impact shake + RGB split, kinetic word-by-word lines, follow CTA.

const easeOut = Easing.out(Easing.cubic);
const matte = (n: string) => staticFile(`reels/bts/mattes/${n}`);

/** Shot with a title sandwiched between the background and the person cut-out (person matte = VP9 alpha video). */
export const DepthShot: React.FC<{id: string; at: number; dur: number; grade: Grade; z?: [number, number]; origin?: string; matteName: string; dy?: number;
  children: React.ReactNode}> = ({id, at, dur, grade, z = [1.04, 1.12], origin = '50% 45%', matteName, dy = 0, children}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const sc = interpolate(f, [0, dur], z, CL);
  const st: React.CSSProperties = {width: '100%', height: '100%', objectFit: 'cover', transformOrigin: origin, transform: `scale(${sc})`, filter: gradeFilter(grade)};
  return (
    <AbsoluteFill style={{overflow: 'hidden', background: '#000'}}>
      <OffthreadVideo src={clipSrc(id)} startFrom={Math.round(at * fps)} muted style={st} />
      <AbsoluteFill style={{transform: `translateY(${dy}px)`}}>{children}</AbsoluteFill>
      <AbsoluteFill>
        <OffthreadVideo src={matte(`${matteName}.webm`)} transparent muted style={st} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** Velocity edit: plays fast, then eases into slow motion (time-remapped with <Freeze>). */
export const RampClip: React.FC<{id: string; at: number; dur: number; grade: Grade; fast?: number; slow?: number; knee?: number; z?: [number, number]}> = ({
  id, at, dur, grade, fast = 2.6, slow = 0.38, knee = 0.42, z = [1.06, 1.14],
}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  // integrate the rate curve up to f
  const rate = (t: number) => slow + (fast - slow) * (1 - interpolate(t, [knee - 0.12, knee + 0.12], [0, 1], {...CL, easing: Easing.inOut(Easing.cubic)}));
  let src = 0;
  for (let i = 0; i < f; i++) src += rate(i / dur);
  const r = rate(f / dur);
  const sc = interpolate(f, [0, dur], z, CL) * (1 + 0.025 * Math.max(0, r - 1));
  const blur = r > 1.6 ? ` blur(${(r - 1.6) * 0.9}px)` : '';
  return (
    <AbsoluteFill style={{overflow: 'hidden', background: '#000'}}>
      <Freeze frame={Math.round(src)}>
        <OffthreadVideo src={clipSrc(id)} startFrom={Math.round(at * fps)} muted
          style={{width: '100%', height: '100%', objectFit: 'cover', transformOrigin: '50% 45%', transform: `scale(${sc})`, filter: gradeFilter(grade) + blur}} />
      </Freeze>
    </AbsoluteFill>
  );
};

export type FreezeLook = 'serif' | 'bebas' | 'soft' | 'tape' | 'led' | 'cine';

/** Freeze-frame character intro: plays `pre` frames, freezes, background goes mono, the person pops out with a white outline,
 *  and a name tag lands ABOVE the head (never on the face) with a hand-drawn arrow. */
export const FreezeIntro: React.FC<{id: string; T: number; pre: number; dur: number; grade: Grade; cut: string; bbox: [number, number, number, number];
  name: string; sub: string; look: FreezeLook; accent?: string; px?: number}> = ({id, T, pre, dur, grade, cut, bbox, name, sub, look, accent = '#FFD45C', px}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const at = (Math.round(T * fps) - pre) / fps;
  const fz = f - pre;
  const frozen = fz >= 0;
  const k = interpolate(fz, [0, 5], [0, 1], CL);
  const pop = spring({frame: fz, fps, config: {damping: 12, mass: 0.5}});
  const tag = spring({frame: fz - 4, fps, config: {damping: 13, mass: 0.6}});
  const out = interpolate(f, [dur - 5, dur], [1, 0], CL);
  const [x0, y0, x1] = bbox;
  const cx = (px ?? (x0 + x1) / 2) * 1080;
  const headY = y0 * 1920;
  const tagTop = Math.max(170, headY - 330);
  const tagX = Math.min(Math.max(cx, 430), 650);
  const outline = 'drop-shadow(4px 0 0 #fff) drop-shadow(-4px 0 0 #fff) drop-shadow(0 4px 0 #fff) drop-shadow(0 -4px 0 #fff) drop-shadow(0 18px 30px rgba(0,0,0,0.55))';
  const nameEl = (() => {
    if (look === 'bebas') return <div style={{fontFamily: BEBAS, fontSize: 120, color: '#fff', letterSpacing: 3, lineHeight: 0.95, textShadow: '0 6px 24px rgba(0,0,0,0.7)'}}>{name}</div>;
    if (look === 'tape') return <div style={{background: 'rgba(255,214,90,0.96)', padding: '8px 30px 12px', fontFamily: CAVEAT2, fontWeight: 700, fontSize: 82, color: '#1b1b1b', transform: 'rotate(-3deg)', boxShadow: '0 10px 24px rgba(0,0,0,0.35)'}}>{name}</div>;
    if (look === 'soft') return <div style={{background: 'rgba(250,244,232,0.96)', borderRadius: 999, padding: '14px 40px', fontFamily: PLAY, fontStyle: 'italic', fontWeight: 900, fontSize: 70, color: '#1d1d1d', boxShadow: '0 14px 40px rgba(0,0,0,0.35)'}}>{name}</div>;
    if (look === 'led') return <Led text={name} size={name.length > 10 ? 72 : 86} />;
    if (look === 'cine') return <div style={{fontFamily: MONT, fontWeight: 700, fontSize: 42, letterSpacing: 10, color: '#fff', borderTop: '2px solid rgba(255,255,255,0.7)', borderBottom: '2px solid rgba(255,255,255,0.7)', padding: '14px 10px'}}>{name}</div>;
    return <div style={{fontFamily: PLAY, fontStyle: 'italic', fontWeight: 900, fontSize: 104, color: '#fff', lineHeight: 1, textShadow: '0 6px 26px rgba(0,0,0,0.75)'}}>{name}</div>;
  })();
  const subEl = look === 'cine'
    ? <div style={{fontFamily: MONT, fontWeight: 600, fontSize: 26, letterSpacing: 8, color: accent, marginTop: 14}}>{sub}</div>
    : <div style={{fontFamily: look === 'tape' ? CAVEAT2 : MONT, fontWeight: 800, fontSize: look === 'tape' ? 54 : 36, color: accent, marginTop: 10, textShadow: '0 3px 14px rgba(0,0,0,0.8)'}}>{sub}</div>;
  // hand-drawn arrow from the tag down toward the head
  const ay0 = tagTop + 190, ay1 = headY - 30;
  const arrowLen = interpolate(fz, [6, 14], [0, 1], {...CL, easing: easeOut});
  return (
    <AbsoluteFill style={{opacity: out}}>
      <AbsoluteFill style={{filter: frozen ? `grayscale(${k}) brightness(${1 - 0.45 * k}) blur(${k * 3}px)` : undefined}}>
        {frozen ? <Freeze frame={pre}><Clip id={id} at={at} dur={dur} grade={grade} z={[1, 1]} /></Freeze> : <Clip id={id} at={at} dur={dur} grade={grade} z={[1, 1]} />}
      </AbsoluteFill>
      {frozen && (
        <>
          <AbsoluteFill style={{transformOrigin: `${cx}px ${headY + 300}px`, transform: `scale(${1 + 0.05 * pop})`, filter: `${gradeFilter(grade)} ${outline}`}}>
            <Img src={matte(`${cut}.png`)} style={{width: 1080, height: 1920}} />
          </AbsoluteFill>
          <AbsoluteFill style={{background: '#fff', opacity: interpolate(fz, [0, 3], [0.85, 0], CL)}} />
          <svg width={1080} height={1920} style={{position: 'absolute', inset: 0}}>
            <path d={`M ${tagX} ${ay0} Q ${tagX + 70} ${(ay0 + ay1) / 2} ${cx + 20} ${ay1}`} fill="none" stroke="#fff" strokeWidth={7} strokeLinecap="round"
              pathLength={1} strokeDasharray={1} strokeDashoffset={1 - arrowLen} style={{filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.6))'}} />
          </svg>
          <div style={{position: 'absolute', top: tagTop, left: tagX, transform: `translate(-50%, 0) scale(${0.6 + 0.4 * tag}) rotate(${(1 - tag) * -8}deg)`, opacity: Math.min(1, tag * 2),
            display: 'flex', flexDirection: 'column', alignItems: 'center', whiteSpace: 'nowrap'}}>
            {nameEl}
            {subEl}
          </div>
        </>
      )}
    </AbsoluteFill>
  );
};

/** Camera shake + RGB split on impact frames (wraps the whole picture). */
export const Impact: React.FC<{frames: number[]; children: React.ReactNode}> = ({frames, children}) => {
  const f = useCurrentFrame();
  let dx = 0, dy = 0, split = 0;
  for (const s of frames) {
    const t = f - s;
    if (t >= 0 && t < 10) {
      const amp = 22 * Math.exp(-t / 3);
      dx += amp * Math.sin(t * 2.7 + s);
      dy += amp * 0.6 * Math.cos(t * 3.3 + s);
      split = Math.max(split, 14 * Math.exp(-t / 2));
    }
  }
  const filter = split > 0.6 ? `drop-shadow(${split}px 0 0 rgba(255,0,70,0.55)) drop-shadow(${-split}px 0 0 rgba(0,220,255,0.55))` : undefined;
  return <AbsoluteFill style={{transform: `translate(${dx}px, ${dy}px) scale(${1 + (Math.abs(dx) + Math.abs(dy)) / 1400})`, filter}}>{children}</AbsoluteFill>;
};

/** Kinetic version of the face-safe text line: words pop in one after another, the *highlight* gets a marker swipe. */
export const KineticLine: React.FC<{text: string; style: LineStyle; dur: number; top?: number}> = ({text, style, dur, top}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const out = interpolate(f, [dur - 6, dur], [1, 0], CL);
  const tokens: {w: string; hl: boolean}[] = [];
  text.split(/(\*[^*]+\*)/g).filter(Boolean).forEach((p) => {
    const hl = p.startsWith('*');
    (hl ? p.slice(1, -1) : p).split(/\s+/).filter(Boolean).forEach((w) => tokens.push({w, hl}));
  });
  const cfg: Record<LineStyle, {y: number; font: React.CSSProperties; hlColor: string; swipe: string; wrap?: React.CSSProperties}> = {
    serif: {y: 1450, font: {fontFamily: PLAY, fontStyle: 'italic', fontWeight: 700, fontSize: 70, color: '#fff', textShadow: '0 4px 24px rgba(0,0,0,0.85)'}, hlColor: '#1b1b1b', swipe: '#FFD45C'},
    bebas: {y: 1440, font: {fontFamily: BEBAS, fontSize: 108, letterSpacing: 3, color: '#fff', textShadow: '0 6px 26px rgba(0,0,0,0.8)'}, hlColor: '#0b2530', swipe: '#5CE1FF'},
    soft: {y: 1450, font: {fontFamily: PLAY, fontStyle: 'italic', fontWeight: 700, fontSize: 54, color: '#1d1d1d'}, hlColor: '#fff', swipe: '#B8821F',
      wrap: {background: 'rgba(250,244,232,0.95)', borderRadius: 999, padding: '16px 42px', boxShadow: '0 14px 40px rgba(0,0,0,0.35)'}},
    tape: {y: 1470, font: {fontFamily: CAVEAT2, fontWeight: 700, fontSize: 78, color: '#1b1b1b'}, hlColor: '#fff', swipe: '#C2271B',
      wrap: {background: 'rgba(255,214,90,0.96)', padding: '8px 36px 14px', transform: 'rotate(-2.5deg)', boxShadow: '0 10px 24px rgba(0,0,0,0.35)'}},
    led: {y: 1450, font: {}, hlColor: '', swipe: ''},
    sub: {y: 1772, font: {fontFamily: MONT, fontWeight: 600, fontSize: 32, letterSpacing: 8, color: '#fff'}, hlColor: '#FFB35C', swipe: 'transparent'},
  };
  const c = cfg[style];
  if (style === 'led') {
    const s = spring({frame: f, fps, config: {damping: 15, mass: 0.5}});
    const n = Math.floor(interpolate(f, [0, 10], [0, text.replace(/\*/g, '').length], CL));
    return <div style={{position: 'absolute', left: 40, right: 40, top: top ?? c.y, display: 'flex', justifyContent: 'center', opacity: out}}>
      <Led text={text.replace(/\*/g, '').slice(0, Math.max(1, n)).padEnd(text.replace(/\*/g, '').length, ' ')} on={s} size={88} />
    </div>;
  }
  const gap = style === 'sub' ? 1 : 3;
  const wrapped = !!c.wrap;
  const lag = 0;
  // pill / tape styles: the whole sticker (with its words) wipes in left to right, so it is never empty
  const rev = interpolate(f, [0, 8], [0, 1], {...CL, easing: easeOut});
  const pop = interpolate(f, [0, 8], [0.92, 1], {...CL, easing: easeOut});
  return (
    <div style={{position: 'absolute', left: 40, right: 40, top: top ?? c.y, display: 'flex', justifyContent: 'center', opacity: out}}>
      <div style={{display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'baseline', gap: style === 'sub' ? '0 16px' : '0 18px', maxWidth: 1000, ...c.wrap, ...(wrapped ? {transform: `${c.wrap?.transform ?? ''} scale(${pop})`, clipPath: `inset(-20px ${(1 - rev) * 100}% -20px -20px)`} : {})}}>
        {tokens.map((t, i) => {
          const s = spring({frame: f - lag - i * gap, fps, config: {damping: 12, mass: 0.45}});
          const sw = interpolate(f - lag - (wrapped ? 6 : i * gap), [3, 9], [0, 1], {...CL, easing: easeOut});
          const swipeOn = t.hl && style !== 'sub';
          return (
            <span key={i} style={{position: 'relative', display: 'inline-block', ...c.font, color: t.hl && style === 'sub' ? c.hlColor : c.font.color,
              opacity: wrapped ? 1 : Math.min(1, s * 1.8), transform: wrapped ? undefined : `translateY(${(1 - s) * 34}px) scale(${0.85 + 0.15 * s})`, filter: !wrapped && s < 0.6 ? `blur(${(0.6 - s) * 8}px)` : undefined}}>
              {swipeOn && <span style={{position: 'absolute', left: -8, right: -8, top: '18%', bottom: '8%', background: c.swipe, transformOrigin: 'left center',
                transform: `scaleX(${sw}) skewX(-8deg)`, borderRadius: 6, zIndex: 0}} />}
              <span style={{position: 'relative', zIndex: 1, color: swipeOn && sw > 0.45 ? c.hlColor : undefined, textShadow: swipeOn && sw > 0.45 ? 'none' : undefined}}>{t.w}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
};

/** Follow call-to-action that pops under the end logo. */
export const FollowCTA: React.FC<{ink?: string}> = ({ink = '#fff'}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: f - 16, fps, config: {damping: 11, mass: 0.5}});
  const tap = f > 34 && f < 40 ? 0.92 : 1;
  const done = f >= 38;
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top: 1290, display: 'flex', justifyContent: 'center', opacity: Math.min(1, s * 2)}}>
      <div style={{transform: `scale(${(0.7 + 0.3 * s) * tap})`, background: done ? 'transparent' : '#E3261B', border: `3px solid ${done ? ink : '#E3261B'}`, borderRadius: 999,
        padding: '14px 40px', fontFamily: MONT, fontWeight: 800, fontSize: 32, letterSpacing: 2, color: done ? ink : '#fff'}}>
        {done ? '✓ Following @topgrillsindia' : 'Follow @topgrillsindia'}
      </div>
    </div>
  );
};
