import React from 'react';
import {AbsoluteFill, OffthreadVideo, Sequence, interpolate, random, spring, staticFile, useCurrentFrame, useVideoConfig, Easing} from 'remotion';
import {loadFont as loadCaveat} from '@remotion/google-fonts/Caveat';
import {loadFont as loadMarker} from '@remotion/google-fonts/PermanentMarker';
import {loadFont as loadMono} from '@remotion/google-fonts/JetBrainsMono';
import {ANTON, HYPE, POPPINS} from './Hype';

// New animations for the long-form Top Grills BTS film (mini-documentary style).
export const CAVEAT = loadCaveat('normal', {weights: ['700'], subsets: ['latin']}).fontFamily;
export const MARKER = loadMarker('normal', {weights: ['400'], subsets: ['latin']}).fontFamily;
export const JMONO = loadMono('normal', {weights: ['500', '700'], subsets: ['latin']}).fontFamily;

const CL = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.out(Easing.cubic);

// ---------- footage ----------
/** Plain shot with a slow push and optional grade; speed via playbackRate. */
export const Shot: React.FC<{src: string; at: number; rate?: number; zoom?: [number, number]; dur: number; origin?: string; grade?: string}> = ({
  src, at, rate = 1, zoom = [1.04, 1.12], dur, origin = '50% 45%', grade,
}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const z = interpolate(f, [0, dur], zoom, CL);
  return (
    <AbsoluteFill style={{overflow: 'hidden', background: '#000'}}>
      <OffthreadVideo src={staticFile(src)} startFrom={Math.round(at * fps)} playbackRate={rate} muted
        style={{width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${z})`, transformOrigin: origin, filter: grade}} />
    </AbsoluteFill>
  );
};

/** Speed ramp: frame-accurate time remap. points = [[outSec, srcSec], ...] (piecewise linear, eased). */
export const RampShot: React.FC<{src: string; points: [number, number][]; zoom?: [number, number]; dur: number}> = ({src, points, zoom = [1.05, 1.15], dur}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = f / fps;
  const srcT = interpolate(t, points.map((p) => p[0]), points.map((p) => p[1]), {...CL, easing: Easing.inOut(Easing.sin)});
  const z = interpolate(f, [0, dur], zoom, CL);
  return (
    <AbsoluteFill style={{overflow: 'hidden', background: '#000'}}>
      <Sequence from={f} durationInFrames={1} layout="none">
        <OffthreadVideo src={staticFile(src)} startFrom={Math.max(0, Math.round(srcT * fps))} muted
          style={{width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${z})`}} />
      </Sequence>
    </AbsoluteFill>
  );
};

/** Freeze frame (exact source time held), with a gentle push and a desaturate-in. */
export const FreezeShot: React.FC<{src: string; at: number; dur: number; bw?: boolean}> = ({src, at, dur, bw = false}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const z = interpolate(f, [0, dur], [1.04, 1.12], CL);
  const g = bw ? interpolate(f, [0, 8], [0, 0.9], CL) : 0;
  return (
    <AbsoluteFill style={{overflow: 'hidden', background: '#000'}}>
      <Sequence from={f} durationInFrames={1} layout="none">
        <OffthreadVideo src={staticFile(src)} startFrom={Math.round(at * fps)} muted
          style={{width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${z})`, filter: `grayscale(${g}) contrast(${1 + g * 0.15})`}} />
      </Sequence>
    </AbsoluteFill>
  );
};

// ---------- titles ----------
/** Chapter card: film-slate look over a dimmed shot. "01" + title with mask wipe + running timecode. */
export const ChapterCard: React.FC<{n: number; title: string; sub: string; dur: number}> = ({n, title, sub, dur}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const inK = spring({frame: f, fps, config: {damping: 16, mass: 0.6}});
  const wipe = interpolate(f, [4, 16], [0, 100], {...CL, easing: ease});
  const out = interpolate(f, [dur - 8, dur], [1, 0], CL);
  const tc = `00:0${n}:${String(Math.floor(f / fps) + 10).padStart(2, '0')}:${String(f % fps).padStart(2, '0')}`;
  return (
    <AbsoluteFill style={{opacity: out}}>
      <AbsoluteFill style={{background: 'linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.72) 26%, rgba(0,0,0,0.72) 66%, rgba(0,0,0,0.5) 100%)'}} />
      {/* film strip edges */}
      {[0, 1].map((side) => (
        <div key={side} style={{position: 'absolute', top: 0, bottom: 0, [side ? 'right' : 'left']: 0, width: 46, background: '#0b0b0f',
          backgroundImage: 'repeating-linear-gradient(180deg, transparent 0 22px, rgba(255,255,255,0.85) 22px 46px, transparent 46px 68px)',
          backgroundSize: '18px 68px', backgroundRepeat: 'repeat-y', backgroundPosition: `14px ${(f * 6) % 68}px`, opacity: inK}} />
      ))}
      <div style={{position: 'absolute', left: 90, right: 90, top: 560, transform: `translateY(${(1 - inK) * 60}px)`, opacity: inK}}>
        <div style={{fontFamily: JMONO, fontWeight: 700, fontSize: 34, color: HYPE.yellow, letterSpacing: 6}}>CHAPTER {String(n).padStart(2, '0')}</div>
        <div style={{height: 6, width: `${wipe}%`, background: HYPE.yellow, margin: '18px 0 22px'}} />
        <div style={{fontFamily: ANTON, fontSize: 150, lineHeight: 0.98, color: '#fff', clipPath: `inset(0 ${100 - wipe}% 0 0)`, textShadow: '0 8px 30px rgba(0,0,0,0.5)'}}>{title}</div>
        <div style={{fontFamily: POPPINS, fontWeight: 700, fontSize: 44, color: '#fff', marginTop: 18, opacity: interpolate(f, [12, 22], [0, 1], CL), textShadow: '0 3px 12px rgba(0,0,0,0.9)'}}>{sub}</div>
      </div>
      <div style={{position: 'absolute', left: 90, top: 1180, fontFamily: JMONO, fontSize: 30, color: 'rgba(255,255,255,0.75)', letterSpacing: 3}}>
        TC {tc} &nbsp;·&nbsp; TOP GRILLS / BTS
      </div>
    </AbsoluteFill>
  );
};

/** Big opening title: letters scale in with blur, then a thin line and tagline. */
export const OpenTitle: React.FC<{lines: string[]; tag: string}> = ({lines, tag}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  let k = 0;
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.25), rgba(0,0,0,0.75))'}}>
      <div style={{textAlign: 'center', marginTop: -160}}>
        {lines.map((ln, li) => (
          <div key={li} style={{fontFamily: ANTON, fontSize: li === 0 ? 120 : 210, lineHeight: 1, color: li === 0 ? HYPE.yellow : '#fff', letterSpacing: li === 0 ? 14 : 2}}>
            {[...ln].map((c, ci) => {
              const d = (k++) * 1.6;
              const s = spring({frame: f - d, fps, config: {damping: 14, mass: 0.5}});
              return <span key={ci} style={{display: 'inline-block', opacity: s, filter: `blur(${(1 - s) * 14}px)`, transform: `scale(${interpolate(s, [0, 1], [1.8, 1])})`}}>{c === ' ' ? ' ' : c}</span>;
            })}
          </div>
        ))}
        <div style={{height: 4, background: '#fff', margin: '28px auto 20px', width: interpolate(f, [k * 1.6, k * 1.6 + 14], [0, 520], {...CL, easing: ease})}} />
        <div style={{fontFamily: POPPINS, fontWeight: 600, fontSize: 40, color: '#fff', letterSpacing: 4, opacity: interpolate(f, [k * 1.6 + 8, k * 1.6 + 20], [0, 1], CL)}}>{tag}</div>
      </div>
    </AbsoluteFill>
  );
};

/** Documentary lower third: a line draws, then name and role slide up. */
export const LowerThird: React.FC<{name: string; role: string; top?: number}> = ({name, role, top = 1000}) => {
  const f = useCurrentFrame();
  const line = interpolate(f, [0, 12], [0, 1], {...CL, easing: ease});
  const a = interpolate(f, [8, 18], [0, 1], {...CL, easing: ease});
  const b = interpolate(f, [12, 22], [0, 1], {...CL, easing: ease});
  return (
    <div style={{position: 'absolute', left: 70, top}}>
      <div style={{position: 'absolute', left: 0, top: -8, bottom: -10, width: `calc(${line * 100}% + 40px)`, background: 'rgba(0,0,0,0.32)', backdropFilter: 'blur(8px)', borderRadius: 10}} />
      <div style={{width: 10, height: 120 * line, background: HYPE.yellow, position: 'absolute', left: 0, top: 0}} />
      <div style={{marginLeft: 30, marginRight: 30, overflow: 'hidden', position: 'relative'}}>
        <div style={{fontFamily: ANTON, fontSize: 68, color: '#fff', transform: `translateY(${(1 - a) * 80}px)`, textShadow: '0 4px 16px rgba(0,0,0,0.7)'}}>{name}</div>
        <div style={{fontFamily: JMONO, fontWeight: 700, fontSize: 30, color: HYPE.yellow, letterSpacing: 3, transform: `translateY(${(1 - b) * 50}px)`, opacity: b,
          textShadow: '0 3px 10px rgba(0,0,0,0.8)'}}>{role}</div>
      </div>
    </div>
  );
};

/** Typewriter stamp (location / time). */
export const Stamp: React.FC<{lines: string[]; top?: number}> = ({lines, top = 300}) => {
  const f = useCurrentFrame();
  const total = lines.join('\n');
  const n = Math.floor(f * 1.6);
  let shown = total.slice(0, n);
  const cursor = Math.floor(f / 8) % 2 === 0;
  return (
    <div style={{position: 'absolute', left: 70, top, fontFamily: JMONO, fontWeight: 700, fontSize: 36, color: '#fff', lineHeight: 1.45, whiteSpace: 'pre',
      background: 'rgba(0,0,0,0.55)', padding: '14px 22px', borderLeft: `6px solid ${HYPE.red}`}}>
      {shown}<span style={{opacity: cursor ? 1 : 0, color: HYPE.yellow}}>▌</span>
    </div>
  );
};

/** Hand-drawn callout: an arrow that draws itself to (tx,ty), and a handwritten label. */
export const Callout: React.FC<{tx: number; ty: number; lx: number; ly: number; text: string; color?: string; delay?: number}> = ({tx, ty, lx, ly, text, color = HYPE.yellow, delay = 0}) => {
  const f = useCurrentFrame() - delay;
  if (f < 0) return null;
  const draw = interpolate(f, [0, 12], [1, 0], {...CL, easing: ease});
  const head = interpolate(f, [10, 14], [0, 1], CL);
  const txt = interpolate(f, [6, 16], [0, 1], CL);
  const mx = (lx + tx) / 2 + (ty - ly) * 0.25, my = (ly + ty) / 2 - (tx - lx) * 0.25;
  const ang = Math.atan2(ty - my, tx - mx);
  const hl = 34;
  const p1 = [tx - hl * Math.cos(ang - 0.45), ty - hl * Math.sin(ang - 0.45)];
  const p2 = [tx - hl * Math.cos(ang + 0.45), ty - hl * Math.sin(ang + 0.45)];
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <svg width={1080} height={1920} style={{position: 'absolute', inset: 0, filter: 'drop-shadow(0 3px 4px rgba(0,0,0,0.6))'}}>
        <path d={`M${lx},${ly} Q${mx},${my} ${tx},${ty}`} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={draw} />
        <path d={`M${p1[0]},${p1[1]} L${tx},${ty} L${p2[0]},${p2[1]}`} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" opacity={head} />
      </svg>
      <div style={{position: 'absolute', left: lx - 260, width: 520, top: ly - 90, textAlign: 'center', fontFamily: CAVEAT, fontWeight: 700, fontSize: 76, color,
        opacity: txt, transform: `rotate(-4deg) scale(${0.8 + 0.2 * txt})`, textShadow: '0 3px 8px rgba(0,0,0,0.75)'}}>{text}</div>
    </AbsoluteFill>
  );
};

// ---------- transitions ----------
/** Paper rip: a torn edge sweeps across, revealing the next shot. Place at a cut, 14 frames. */
export const PaperRip: React.FC<{len?: number}> = ({len = 14}) => {
  const f = useCurrentFrame();
  if (f >= len) return null;
  const p = interpolate(f, [0, len], [0, 1], {...CL, easing: Easing.inOut(Easing.cubic)});
  // the torn paper covers everything RIGHT of the tear and is pulled off to the right, revealing the new shot
  const x = interpolate(p, [0, 1], [120, 1320]);
  const pts: string[] = [];
  for (let y = -40; y <= 1960; y += 40) pts.push(`${x + (random(`rip${y}`) - 0.5) * 70},${y}`);
  const torn = `M1600,-40 L${pts.join(' L')} L1600,1960 Z`;
  const edge = `M${pts.join(' L')}`;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <svg width={1080} height={1920} style={{position: 'absolute', inset: 0}}>
        <path d={torn} fill="#f3eee4" opacity={1 - p * 0.0} />
        <path d={edge} fill="none" stroke="#d8cfbf" strokeWidth={22} />
        <path d={edge} fill="none" stroke="rgba(0,0,0,0.25)" strokeWidth={6} transform="translate(10,0)" />
      </svg>
    </AbsoluteFill>
  );
};

/** Blink: two black frames + a white tick, like a camera blink. */
export const Blink: React.FC = () => {
  const f = useCurrentFrame();
  if (f > 3) return null;
  return <AbsoluteFill style={{background: f < 2 ? '#000' : '#fff', opacity: f < 2 ? 1 : 0.5}} />;
};

// ---------- layouts ----------
/** Triptych: three clips stacked vertically with live timecodes and labels. */
export const Triptych: React.FC<{items: {src: string; at: number; label: string}[]; dur: number}> = ({items, dur}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const h = 1920 / 3;
  return (
    <AbsoluteFill style={{background: '#000'}}>
      {items.map((it, i) => {
        const s = spring({frame: f + 12 - i * 2, fps, config: {damping: 16}}); // already mostly in on frame 0: no black flash
        const tc = `${String(Math.floor((it.at * fps + f) / fps / 60)).padStart(2, '0')}:${String(Math.floor((it.at * fps + f) / fps) % 60).padStart(2, '0')}:${String(Math.round(it.at * fps + f) % fps).padStart(2, '0')}`;
        return (
          <div key={i} style={{position: 'absolute', left: 0, right: 0, top: i * h, height: h - 6, overflow: 'hidden', transform: `translateX(${(1 - s) * (i % 2 ? 1080 : -1080)}px)`}}>
            <OffthreadVideo src={staticFile(it.src)} startFrom={Math.round(it.at * fps)} muted
              style={{width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${interpolate(f, [0, dur], [1.05, 1.15], CL)})`}} />
            <div style={{position: 'absolute', left: 30, top: 24, fontFamily: JMONO, fontWeight: 700, fontSize: 28, color: '#fff', background: 'rgba(0,0,0,0.6)', padding: '6px 14px'}}>
              <span style={{color: HYPE.red}}>●</span> CAM {String.fromCharCode(65 + i)} · {tc}
            </div>
            <div style={{position: 'absolute', right: 30, bottom: 24, fontFamily: ANTON, fontSize: 64, color: '#fff', textShadow: '0 4px 14px rgba(0,0,0,0.8)'}}>{it.label}</div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/** Polaroid stack: frozen frames drop in on a flash and stack with rotation. */
export const PolaroidStack: React.FC<{items: {src: string; at: number; caption: string}[]; every?: number}> = ({items, every = 14}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  return (
    <AbsoluteFill style={{background: 'radial-gradient(ellipse at center, #2a2a30 0%, #0b0b0f 80%)'}}>
      {items.map((it, i) => {
        const d = f - i * every;
        if (d < 0) return null;
        const s = spring({frame: d, fps, config: {damping: 12, mass: 0.7}});
        const rot = (random(`pr${i}`) - 0.5) * 16;
        const ox = (random(`px${i}`) - 0.5) * 180, oy = (random(`py${i}`) - 0.5) * 260;
        return (
          <div key={i} style={{position: 'absolute', left: 540 - 330 + ox, top: 960 - 470 + oy, width: 660, padding: '26px 26px 110px', background: '#fafaf7',
            boxShadow: '0 30px 60px rgba(0,0,0,0.55)', transform: `rotate(${rot}deg) scale(${interpolate(s, [0, 1], [1.6, 1])})`, opacity: Math.min(1, s * 1.6)}}>
            <div style={{width: 608, height: 760, overflow: 'hidden', background: '#000'}}>
              <Sequence from={f} durationInFrames={1} layout="none">
                <OffthreadVideo src={staticFile(it.src)} startFrom={Math.round(it.at * fps)} muted style={{width: '100%', height: '100%', objectFit: 'cover'}} />
              </Sequence>
            </div>
            <div style={{fontFamily: CAVEAT, fontWeight: 700, fontSize: 64, color: '#222', textAlign: 'center', marginTop: 18}}>{it.caption}</div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/** Subtitles for natural dialogue (sentence-level, timed). */
export const DialogueSub: React.FC<{lines: {s: number; e: number; t: string}[]; top?: number}> = ({lines, top = 1180}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = f / fps;
  const cur = lines.find((l) => t >= l.s && t < l.e);
  if (!cur) return null;
  const a = interpolate(t, [cur.s, cur.s + 0.15], [0, 1], CL);
  return (
    <div style={{position: 'absolute', left: 60, right: 60, top, display: 'flex', justifyContent: 'center', opacity: a}}>
      <div style={{fontFamily: POPPINS, fontWeight: 700, fontSize: 50, color: '#fff', textAlign: 'center', lineHeight: 1.25, padding: '12px 26px', background: 'rgba(0,0,0,0.55)', borderRadius: 16}}>{cur.t}</div>
    </div>
  );
};

// ======================= v3: modern pieces =======================

/** Modern word-by-word captions: no box, one short line, active word pops in yellow. Times in seconds (relative). */
export type CapWord = {w: string; s: number; e: number};
export const ModernCaptions: React.FC<{words: CapWord[]; top?: number; hand?: boolean}> = ({words, top = 1170, hand = false}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = f / fps;
  const groups: CapWord[][] = [];
  let g: CapWord[] = [];
  let chars = 0;
  words.forEach((w, i) => {
    g.push(w);
    chars += w.w.length + 1;
    const next = words[i + 1];
    const gap = next ? next.s - w.e : 9;
    if (g.length >= 4 || chars > 20 || /[.,!?…]$/.test(w.w) || gap > 0.35) {
      groups.push(g);
      g = [];
      chars = 0;
    }
  });
  if (g.length) groups.push(g);
  const gi = groups.findIndex((gr, i) => t >= gr[0].s - 0.04 && (groups[i + 1] ? t < groups[i + 1][0].s - 0.04 : t < gr[gr.length - 1].e + 0.45));
  if (gi < 0) return null;
  const gr = groups[gi];
  const inF = f - Math.round((gr[0].s - 0.04) * fps);
  const ap = spring({frame: inF, fps, config: {damping: 14, mass: 0.45, stiffness: 220}});
  return (
    <div style={{position: 'absolute', left: 50, right: 50, top, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0 22px',
      opacity: Math.min(1, ap * 1.6), transform: `translateY(${(1 - ap) * 18}px)`}}>
      {gr.map((w, i) => {
        const active = t >= w.s - 0.02 && t < (gr[i + 1] ? gr[i + 1].s : w.e + 0.3);
        const ws = spring({frame: f - Math.round(w.s * fps), fps, config: {damping: 10, mass: 0.35, stiffness: 260}});
        return (
          <span key={i} style={{fontFamily: hand ? CAVEAT : POPPINS, fontWeight: hand ? 700 : 800, fontSize: hand ? 82 : 58, lineHeight: 1.18, letterSpacing: hand ? 0 : -0.5,
            color: active ? HYPE.yellow : '#fff', transform: `scale(${active ? 1 + 0.08 * ws : 1})`, display: 'inline-block',
            WebkitTextStroke: '6px rgba(0,0,0,0.55)', paintOrder: 'stroke fill',
            textShadow: '0 4px 14px rgba(0,0,0,0.55)'}}>{w.w}</span>
        );
      })}
    </div>
  );
};

/** Chapter pop: overlays moving footage (no dead card). Number pill + big title sliding out of a mask + sub line. */
export const ChapterPop: React.FC<{n: number; title: string; sub: string; dur: number; top?: number}> = ({n, title, sub, dur, top = 640}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const pill = spring({frame: f, fps, config: {damping: 12, mass: 0.5}});
  const tt = interpolate(f, [3, 13], [1, 0], {...CL, easing: ease});
  const sb = interpolate(f, [9, 19], [0, 1], {...CL, easing: ease});
  const out = interpolate(f, [dur - 7, dur], [1, 0], CL);
  const outY = interpolate(f, [dur - 7, dur], [0, -40], CL);
  return (
    <AbsoluteFill style={{opacity: out, transform: `translateY(${outY}px)`}}>
      <AbsoluteFill style={{background: top < 500 ? 'linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.4) 22%, rgba(0,0,0,0) 40%)' : 'linear-gradient(180deg, rgba(0,0,0,0) 22%, rgba(0,0,0,0.45) 38%, rgba(0,0,0,0.45) 56%, rgba(0,0,0,0) 72%)'}} />
      <div style={{position: 'absolute', left: 80, right: 80, top}}>
        <div style={{display: 'inline-block', background: HYPE.yellow, color: '#111', fontFamily: JMONO, fontWeight: 700, fontSize: 30, letterSpacing: 4,
          padding: '8px 18px', borderRadius: 8, transform: `scale(${pill})`, transformOrigin: 'left center'}}>{String(n).padStart(2, '0')} / CHAPTER</div>
        <div style={{overflow: 'hidden', marginTop: 14}}>
          <div style={{fontFamily: ANTON, fontSize: 168, lineHeight: 1.0, color: '#fff', transform: `translateY(${tt * 105}%)`, textShadow: '0 10px 40px rgba(0,0,0,0.45)'}}>{title}</div>
        </div>
        <div style={{fontFamily: CAVEAT, fontWeight: 700, fontSize: 66, color: HYPE.yellow, marginTop: 4, opacity: sb, transform: `translateY(${(1 - sb) * 20}px)`,
          textShadow: '0 3px 14px rgba(0,0,0,0.75)'}}>{sub}</div>
      </div>
    </AbsoluteFill>
  );
};

/** Location pin label: pin drops, pill unrolls with the place name. */
export const LocationPin: React.FC<{name: string; sub?: string; top?: number}> = ({name, sub, top = 300}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const drop = spring({frame: f, fps, config: {damping: 9, mass: 0.5}});
  const unroll = interpolate(f, [6, 20], [0, 1], {...CL, easing: ease});
  return (
    <div style={{position: 'absolute', left: 60, top, display: 'flex', alignItems: 'center'}}>
      <div style={{width: 76, height: 76, borderRadius: '50% 50% 50% 0', transform: `rotate(-45deg) translate(${(1 - drop) * 60}px, ${-(1 - drop) * 60}px)`,
        background: HYPE.red, boxShadow: '0 8px 20px rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2}}>
        <div style={{width: 26, height: 26, borderRadius: 13, background: '#fff'}} />
      </div>
      <div style={{marginLeft: -14, overflow: 'hidden', clipPath: `inset(0 ${(1 - unroll) * 100}% 0 0 round 14px)`, background: 'rgba(255,255,255,0.95)',
        borderRadius: 14, padding: '12px 26px 12px 32px', boxShadow: '0 10px 30px rgba(0,0,0,0.35)'}}>
        <div style={{fontFamily: POPPINS, fontWeight: 800, fontSize: 38, color: '#111', whiteSpace: 'nowrap', lineHeight: 1.15}}>{name}</div>
        {sub && <div style={{fontFamily: JMONO, fontWeight: 700, fontSize: 22, color: HYPE.red, letterSpacing: 3, whiteSpace: 'nowrap'}}>{sub}</div>}
      </div>
    </div>
  );
};

/** Whip entrance: the new shot slides in with motion blur over the first frames. */
export const WhipIn: React.FC<{dir?: 1 | -1; frames?: number; children: React.ReactNode}> = ({dir = 1, frames = 7, children}) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [0, frames], [1, 0], {...CL, easing: Easing.out(Easing.cubic)});
  return (
    <AbsoluteFill style={{transform: `translateX(${dir * p * 38}%) scale(${1 + p * 0.12})`, filter: p > 0.02 ? `blur(${p * 26}px)` : undefined}}>
      {children}
    </AbsoluteFill>
  );
};

/** Gentle zoom pulse on every beat (abs frame of the music cue start passed in). */
export const BeatPulse: React.FC<{beatFrames: number; offset: number; amt?: number; children: React.ReactNode}> = ({beatFrames, offset, amt = 0.022, children}) => {
  const f = useCurrentFrame();
  const since = (((f + offset) % beatFrames) + beatFrames) % beatFrames;
  const s = 1 + amt * Math.exp(-since / 3.5);
  return <AbsoluteFill style={{transform: `scale(${s})`}}>{children}</AbsoluteFill>;
};
