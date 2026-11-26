// Effects ported from "24 Video Effects" (Learn with Rock), made parametric for brand copy.
import React from 'react';
import {AbsoluteFill, random} from 'remotion';
import {Bg, Boxed, Fx, Person, Plate, Stack, back, lerp, prog, W, H, SANS, DISPLAY, MONO} from './core';

const YEL = '#FFE14D';
const RED = '#FF3B3B';

// glass-widgets (behind): frosted cards fly in around the speaker
export type Card = {k: string; v: string; d?: string};
export const glassWidgets = (cards: Card[]) => ({t, face}: Fx) => {
  // fixed slots in the upper half, clear of the captions (y ~1170) and of each other
  const slots = [
    {x: 40, y: 290, from: -1},
    {x: W - 370, y: 330, from: 1},
    {x: 40, y: 600, from: -1},
    {x: W - 370, y: 640, from: 1},
  ];
  void face;
  return (
    <Stack
      behind={cards.slice(0, 4).map((c, i) => {
        const s = slots[i];
        const k = prog(t, 0.1 * i, 0.1 * i + 0.55, back);
        const bob = Math.sin((t + i) * 2.2) * 8;
        return (
          <div key={i} style={{
            position: 'absolute', left: s.x + (1 - k) * 600 * s.from, top: s.y + bob, width: 330, padding: '22px 28px', boxSizing: 'border-box',
            borderRadius: 34, background: 'rgba(255,255,255,0.16)', border: '2px solid rgba(255,255,255,0.45)',
            backdropFilter: 'blur(22px) saturate(160%)', boxShadow: '0 20px 60px rgba(0,0,0,0.25)', color: '#fff', fontFamily: SANS,
            opacity: k, transform: `rotate(${(1 - k) * 12 * s.from}deg)`,
          }}>
            <div style={{fontSize: 30, opacity: 0.9, fontWeight: 600}}>{c.k}</div>
            <div style={{fontFamily: DISPLAY, fontSize: 92, lineHeight: 1.05}}>{c.v}</div>
            {c.d && <div style={{fontSize: 28, color: YEL, fontWeight: 700}}>{c.d}</div>}
          </div>
        );
      })}
    />
  );
};

// vertigo: empty-room plate dolly-zooms while the speaker stays put
export const vertigo = ({t, d, face}: Fx) => {
  const k = prog(t, 0, Math.min(d, 2.4), (x) => x * x * (3 - 2 * x));
  const s = lerp(1, 1.5, k);
  return <Stack under={<Plate style={{transform: `scale(${s})`, transformOrigin: `${face.cx}px ${face.cy}px`, filter: `blur(${k * 1.5}px)`}} />} />;
};

// locked-on: brackets snap onto the face and track it, with a tag
export const lockedOn = (tag: string) => ({t, face}: Fx) => {
  const k = prog(t, 0, 0.35, back);
  const pad = lerp(260, 40, k);
  const x = face.x - pad, y = face.y - pad * 1.1, w = face.w + pad * 2, h = face.h + pad * 2.2;
  const L = 70, T = 9;
  const corner = (cx: number, cy: number, sx: number, sy: number) => (
    <div style={{position: 'absolute', left: cx, top: cy, width: L, height: L,
      borderLeft: sx > 0 ? `${T}px solid #fff` : undefined, borderRight: sx < 0 ? `${T}px solid #fff` : undefined,
      borderTop: sy > 0 ? `${T}px solid #fff` : undefined, borderBottom: sy < 0 ? `${T}px solid #fff` : undefined,
      transform: `translate(${sx > 0 ? 0 : -L}px, ${sy > 0 ? 0 : -L}px)`, filter: 'drop-shadow(0 0 8px rgba(0,0,0,0.5))'}} />
  );
  const blink = t > 0.35 && Math.floor(t * 4) % 2 === 0;
  return (
    <Stack front={<>
      <div style={{position: 'absolute', inset: 0, opacity: k}}>
        {corner(x, y, 1, 1)}{corner(x + w, y, -1, 1)}{corner(x, y + h, 1, -1)}{corner(x + w, y + h, -1, -1)}
      </div>
      <div style={{position: 'absolute', left: Math.max(40, Math.min(W - 560, x)), top: Math.max(260, y - 80), fontFamily: MONO, fontWeight: 700, fontSize: 38, color: '#111',
        background: '#fff', padding: '8px 18px', letterSpacing: 3, opacity: t > 0.3 ? 1 : 0, whiteSpace: 'nowrap'}}>
        <span style={{color: '#e11', opacity: blink ? 1 : 0.3}}>●</span> {tag}
      </div>
    </>} />
  );
};

// backdrop-word (behind): huge glowing words behind the head
export const backdropWord = (lines: string[]) => ({t}: Fx) => {
  const k = prog(t, 0, 0.5, back);
  const glow = 0.8 + Math.sin(t * 5) * 0.2;
  const st: React.CSSProperties = {fontFamily: DISPLAY, fontSize: 250, lineHeight: 0.95, color: YEL,
    textShadow: `0 0 ${40 * glow}px rgba(255,220,40,0.9), 0 0 ${110 * glow}px rgba(255,190,0,0.6)`, whiteSpace: 'nowrap'};
  return (
    <Stack behind={
      <div style={{position: 'absolute', left: 0, right: 0, top: 260, textAlign: 'center', transform: `scale(${lerp(1.4, 1, k)})`, opacity: k}}>
        {lines.map((l) => <div key={l} style={st}>{l}</div>)}
      </div>
    } />
  );
};

// digital-zoom: camera viewfinder punches into the face
export const digitalZoom = ({t, f, face}: Fx) => {
  const z = 1 + prog(t, 0.1, 0.45, back) * 0.6 + prog(t, 0.9, 1.2, back) * 0.4;
  const blink = Math.floor(t * 2) % 2 === 0;
  const secs = Math.floor(f / 30);
  const tc = `00:${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}:${String(f % 30).padStart(2, '0')}`;
  const m = 60, L = 90, T = 6;
  const c = (st: React.CSSProperties) => <div style={{position: 'absolute', width: L, height: L, ...st}} />;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{transform: `scale(${z})`, transformOrigin: `${face.cx}px ${face.cy}px`}}><Bg /></AbsoluteFill>
      <AbsoluteFill style={{fontFamily: MONO, color: '#fff', fontSize: 40, fontWeight: 700, textShadow: '0 2px 6px rgba(0,0,0,0.6)'}}>
        {c({left: m, top: m + 160, borderLeft: `${T}px solid #fff`, borderTop: `${T}px solid #fff`})}
        {c({right: m, top: m + 160, borderRight: `${T}px solid #fff`, borderTop: `${T}px solid #fff`})}
        {c({left: m, bottom: m + 560, borderLeft: `${T}px solid #fff`, borderBottom: `${T}px solid #fff`})}
        {c({right: m, bottom: m + 560, borderRight: `${T}px solid #fff`, borderBottom: `${T}px solid #fff`})}
        <div style={{position: 'absolute', left: m + 30, top: m + 190}}><span style={{color: '#ff2d2d', opacity: blink ? 1 : 0.15}}>●</span> REC</div>
        <div style={{position: 'absolute', right: m + 30, top: m + 190}}>{tc}</div>
        <div style={{position: 'absolute', right: m + 30, bottom: m + 590}}>{z.toFixed(1)}x</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// giant-captions: giant word behind the head, script word on the chest
export const giantCaptions = (big: string, small: string) => ({t, face}: Fx) => {
  const a = prog(t, 0, 0.35, back);
  const b = prog(t, 0.2, 0.55, back);
  return (
    <Stack
      behind={<div style={{position: 'absolute', left: -40, right: -40, top: face.y - 300, textAlign: 'center', fontFamily: DISPLAY, fontSize: 300,
        color: YEL, transform: `scale(${a})`, textShadow: '0 12px 0 rgba(0,0,0,0.25)', whiteSpace: 'nowrap'}}>{big}</div>}
      front={<div style={{position: 'absolute', left: 0, right: 0, top: face.y + face.h * 2.1, textAlign: 'center', fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: 130, color: '#fff',
        textShadow: '0 6px 26px rgba(0,0,0,0.6)', opacity: b, transform: `translateY(${(1 - b) * 60}px)`}}>{small}</div>}
    />
  );
};

// dot-reveal: frame turns into orange halftone growing from the face
export const dotReveal = ({t, face}: Fx) => {
  const k = prog(t, 0, 1.0, (x) => x * (2 - x));
  const R = lerp(0, 1500, k);
  const r = lerp(2, 9, k);
  const mask = `radial-gradient(circle at ${face.cx}px ${face.cy}px, #000 ${R}px, transparent ${R + 160}px)`;
  const dots = `radial-gradient(circle, #000 ${r}px, transparent ${r + 1}px)`;
  return (
    <AbsoluteFill>
      <Bg />
      <AbsoluteFill style={{WebkitMaskImage: mask, maskImage: mask}}>
        <AbsoluteFill style={{background: '#1b0d04'}} />
        <AbsoluteFill style={{WebkitMaskImage: dots, maskImage: dots, WebkitMaskSize: '22px 22px', maskSize: '22px 22px'}}>
          <Bg style={{filter: 'grayscale(1) contrast(1.6) brightness(1.15)'}} />
          <AbsoluteFill style={{background: '#ff7a1a', mixBlendMode: 'multiply'}} />
        </AbsoluteFill>
      </AbsoluteFill>
      <Person />
    </AbsoluteFill>
  );
};

// red-collage: black-and-white frame, giant red word behind the speaker
export const redCollage = (word: string) => ({t}: Fx) => {
  const k = prog(t, 0, 0.35, back);
  const bw = 'grayscale(1) contrast(1.35)';
  return (
    <Stack
      under={<Bg style={{filter: bw}} />}
      behind={<>
        <div style={{position: 'absolute', left: -60, top: 560, width: W + 120, height: 120, background: '#e2231a', transform: `rotate(-6deg) scaleX(${k})`}} />
        <div style={{position: 'absolute', left: -100, right: -100, top: 330, textAlign: 'center', fontFamily: DISPLAY, fontSize: 250, color: '#e2231a',
          transform: `scale(${lerp(1.5, 1, k)}) rotate(-4deg)`, opacity: k, whiteSpace: 'nowrap'}}>{word}</div>
      </>}
      personStyle={{filter: bw}}
    />
  );
};

// scribble: hand-drawn circle around the face, crown, cheek hearts, sparkles
export const scribble = ({t, face}: Fx) => {
  const draw = (t0: number, t1: number) => 1 - prog(t, t0, t1, (x) => x);
  const rx = face.w * 0.95, ry = face.h * 0.9;
  const pts = Array.from({length: 60}, (_, i) => {
    const a = (i / 56) * Math.PI * 2 - 1.8;
    const j = 1 + Math.sin(i * 1.7) * 0.03;
    return `${(face.cx + Math.cos(a) * rx * j).toFixed(1)},${(face.cy + Math.sin(a) * ry * j).toFixed(1)}`;
  });
  const cw = face.w * 0.9, cx0 = face.cx - cw / 2, cy0 = face.cy - ry - face.h * 0.15;
  const crown = `M${cx0},${cy0} L${cx0 + cw * 0.12},${cy0 - cw * 0.45} L${cx0 + cw * 0.32},${cy0 - cw * 0.12} L${cx0 + cw * 0.5},${cy0 - cw * 0.55} L${cx0 + cw * 0.68},${cy0 - cw * 0.12} L${cx0 + cw * 0.88},${cy0 - cw * 0.45} L${cx0 + cw},${cy0} Z`;
  const stroke = {fill: 'none', stroke: YEL, strokeWidth: 12, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, pathLength: 1, strokeDasharray: 1};
  return (
    <Stack front={
      <svg width={W} height={H} style={{position: 'absolute', inset: 0, filter: 'drop-shadow(0 3px 4px rgba(0,0,0,0.35))'}}>
        <polyline points={pts.join(' ')} {...stroke} strokeDashoffset={draw(0, 0.5)} />
        <path d={crown} {...stroke} strokeDashoffset={draw(0.4, 0.8)} />
        {Array.from({length: 6}, (_, i) => {
          const a = i * 1.05 + 0.3, r = rx * 1.35;
          const x = face.cx + Math.cos(a) * r, y = face.cy + Math.sin(a) * r * 0.9;
          const s = 26 * prog(t, 0.9 + i * 0.05, 1.2 + i * 0.05, back) * (1 + 0.2 * Math.sin(t * 9 + i));
          return <path key={i} d={`M${x},${y - s} L${x + s * 0.25},${y - s * 0.25} L${x + s},${y} L${x + s * 0.25},${y + s * 0.25} L${x},${y + s} L${x - s * 0.25},${y + s * 0.25} L${x - s},${y} L${x - s * 0.25},${y - s * 0.25} Z`} fill="#fff6a6" />;
        })}
      </svg>
    } />
  );
};

// moody: teal-and-orange grade, vignette, cinema bars
export const moody = ({t, face}: Fx) => {
  const k = prog(t, 0, 0.6);
  const bar = lerp(0, 190, k);
  return (
    <AbsoluteFill>
      <Bg style={{filter: `contrast(${lerp(1, 1.18, k)}) saturate(${lerp(1, 1.25, k)}) brightness(${lerp(1, 0.9, k)})`}} />
      <AbsoluteFill style={{background: '#0c5563', mixBlendMode: 'soft-light', opacity: 0.8 * k}} />
      <AbsoluteFill style={{background: `radial-gradient(ellipse 420px 520px at ${face.cx}px ${face.cy + 60}px, rgba(255,140,60,0.75), rgba(255,140,60,0) 70%)`, mixBlendMode: 'soft-light', opacity: k}} />
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 45%, rgba(0,0,0,0.7) 100%)', opacity: k}} />
      <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: bar, background: '#000'}} />
      <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: bar, background: '#000'}} />
    </AbsoluteFill>
  );
};

// orbit: cards orbit the head, back half passes behind the speaker
export const orbit = (labels: string[]) => ({t, face}: Fx) => {
  const n = labels.length;
  const k = prog(t, 0, 0.6, back);
  const rx = face.w * 2.0 * k;
  const ry = face.h * 0.45 * k;
  const items = labels.map((l, i) => {
    const a = t * 1.4 + (i / n) * Math.PI * 2;
    const z = Math.sin(a);
    return {i, l, x: face.cx + Math.cos(a) * rx, y: face.cy - face.h * 0.2 + z * ry, z, s: 0.75 + 0.25 * (z + 1) / 2};
  });
  const card = (o: typeof items[0]) => (
    <div key={o.i} style={{position: 'absolute', left: o.x - 130, top: o.y - 45, width: 260, transform: `scale(${o.s})`, opacity: k,
      filter: o.z < 0 ? 'brightness(0.75)' : undefined, background: YEL, color: '#111', borderRadius: 18, padding: '14px 10px', textAlign: 'center',
      fontFamily: DISPLAY, fontSize: 52, boxShadow: '0 10px 0 #111'}}>{o.l}</div>
  );
  return <Stack behind={items.filter((o) => o.z < 0).map(card)} front={items.filter((o) => o.z >= 0).map(card)} />;
};

// countdown (behind): flip clock behind the head
const FlipDigit: React.FC<{v: string; prev: string; p: number}> = ({v, prev, p}) => {
  const card: React.CSSProperties = {position: 'absolute', left: 0, width: 190, height: 140, overflow: 'hidden', background: '#1c1c1f', color: '#f2f2f2',
    fontFamily: DISPLAY, fontSize: 230, lineHeight: '280px', textAlign: 'center'};
  const top = (d: string, st?: React.CSSProperties) => <div style={{...card, top: 0, borderRadius: '24px 24px 0 0', ...st}}>{d}</div>;
  const bot = (d: string, st?: React.CSSProperties) => <div style={{...card, top: 142, borderRadius: '0 0 24px 24px', ...st}}><div style={{marginTop: -140}}>{d}</div></div>;
  return (
    <div style={{position: 'relative', width: 190, height: 282, perspective: 900}}>
      {top(v)}{bot(prev)}
      {p < 0.5 ? top(prev, {transform: `rotateX(${-p * 180}deg)`, transformOrigin: '50% 100%'}) : bot(v, {transform: `rotateX(${(1 - p) * 180}deg)`, transformOrigin: '50% 0%'})}
    </div>
  );
};
export const countdown = (startSec: number, label: string) => ({t, face}: Fx) => {
  const sec = Math.floor(t);
  const fmt = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}${String(n % 60).padStart(2, '0')}`;
  const cur = fmt(Math.max(0, startSec - sec)), prev = fmt(Math.max(0, startSec - sec + 1));
  const p = Math.min(1, (t - sec) / 0.35);
  const k = prog(t, 0, 0.4, back);
  const top = 380;
  void face;
  return (
    <Stack behind={<>
      <div style={{position: 'absolute', left: 0, right: 0, top: top - 90, textAlign: 'center', fontFamily: SANS, fontWeight: 800, fontSize: 52, color: YEL, letterSpacing: 6,
        opacity: k, textShadow: '0 4px 12px rgba(0,0,0,0.6)'}}>{label}</div>
      <div style={{position: 'absolute', left: 0, right: 0, top, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 14, transform: `scale(${k})`,
        filter: 'drop-shadow(0 20px 30px rgba(0,0,0,0.5))'}}>
        {[0, 1].map((i) => <FlipDigit key={i} v={cur[i]} prev={sec ? prev[i] : cur[i]} p={sec ? p : 1} />)}
        <div style={{fontFamily: DISPLAY, fontSize: 170, color: '#fff', margin: '0 6px'}}>:</div>
        {[2, 3].map((i) => <FlipDigit key={i} v={cur[i]} prev={sec ? prev[i] : cur[i]} p={sec ? p : 1} />)}
      </div>
    </>} />
  );
};

// pullback: video shrinks into a phone in front of a wall of tiles; reel UI with brand + follow
export const pullback = (handle: string, caption: string) => ({t}: Fx) => {
  const k = prog(t, 0, 0.9, (x) => 1 - Math.pow(1 - x, 3));
  const s = lerp(1, 0.6, k);
  const pw = W * s, ph = H * s;
  const bez = 22 * k;
  const tw = 250;
  return (
    <AbsoluteFill style={{background: '#101012'}}>
      <AbsoluteFill style={{opacity: k, display: 'flex', flexWrap: 'wrap', gap: 14, padding: 10, transform: `scale(${lerp(1.3, 1, k)})`}}>
        {Array.from({length: 28}, (_, i) => (
          <div key={i} style={{width: tw, height: tw * 1.6, borderRadius: 18, background: `linear-gradient(160deg,hsl(${(i * 37) % 360} 55% 45%),hsl(${(i * 37 + 60) % 360} 55% 22%))`, opacity: 0.7}} />
        ))}
      </AbsoluteFill>
      <div style={{position: 'absolute', left: (W - pw) / 2 - bez, top: (H - ph) / 2 - bez, width: pw + bez * 2, height: ph + bez * 2, borderRadius: 80 * k + 1,
        background: '#000', boxShadow: `0 40px 90px rgba(0,0,0,${0.7 * k})`}}>
        <Boxed x={bez} y={bez} w={pw} radius={62 * k}><Bg /></Boxed>
        <div style={{position: 'absolute', left: bez, top: bez, width: pw, height: ph, opacity: k, color: '#fff', fontFamily: SANS, fontWeight: 700}}>
          <div style={{position: 'absolute', top: 30, left: 30, fontSize: 34}}>Reels</div>
          <div style={{position: 'absolute', right: 24, bottom: 160, display: 'flex', flexDirection: 'column', gap: 30, alignItems: 'center', fontSize: 50, textShadow: '0 2px 8px rgba(0,0,0,0.5)'}}>
            <span>♥</span><span>💬</span><span>➤</span>
          </div>
          <div style={{position: 'absolute', left: 30, bottom: 50, fontSize: 30, textShadow: '0 2px 8px rgba(0,0,0,0.5)'}}>
            {handle} · <span style={{background: '#fff', color: '#111', padding: '2px 14px', borderRadius: 8}}>Follow</span>
            <div style={{fontWeight: 500, fontSize: 24, marginTop: 10}}>{caption}</div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// phone-fan (behind): phones fan out behind the head, each showing a label
export const phoneFan = (labels: string[]) => ({t, face}: Fx) => {
  const k = prog(t, 0, 0.6, back);
  const n = labels.length;
  return (
    <Stack behind={labels.map((l, i) => {
      const a = (i - (n - 1) / 2) * 17 * k;
      return (
        <div key={i} style={{position: 'absolute', left: face.cx - 150, top: face.y - 260, width: 300, height: 610, transformOrigin: '50% 140%',
          transform: `rotate(${a}deg)`, borderRadius: 46, background: '#111', padding: 12, boxSizing: 'border-box', boxShadow: '0 20px 40px rgba(0,0,0,0.45)'}}>
          <div style={{width: '100%', height: '100%', borderRadius: 36, overflow: 'hidden', position: 'relative', background: `linear-gradient(170deg,hsl(${i * 51} 70% 55%),hsl(${i * 51 + 70} 70% 28%))`}}>
            <div style={{position: 'absolute', left: 18, right: 18, bottom: 26, color: '#fff', fontFamily: DISPLAY, fontSize: 44, lineHeight: 1}}>{l}</div>
          </div>
        </div>
      );
    })} />
  );
};

// ---------- the remaining 10 effects (ported, brand copy) ----------

// paper-cut: speaker as a white-bordered paper cut-out on a newspaper, stop-motion jitter
export const paperCut = (masthead: string) => ({t, face}: Fx) => {
  const step = Math.floor(t * 8);
  const jr = (random(`r${step}`) - 0.5) * 2;
  const k = prog(t, 0, 0.4, back);
  const lines = Array.from({length: 46}, (_, i) => i);
  const shapes = [
    {x: 60, y: 1080, s: 170, c: '#ff5a4e', r: '50%'}, {x: 850, y: 470, s: 150, c: '#2f7bff', r: '18px'},
    {x: 110, y: 1420, s: 210, c: '#ffd23f', r: '50%'}, {x: 820, y: 1300, s: 190, c: '#2bb673', r: '0'},
  ];
  const outline = [0, 45, 90, 135, 180, 225, 270, 315].map((a) => `drop-shadow(${(Math.cos(a * Math.PI / 180) * 9).toFixed(1)}px ${(Math.sin(a * Math.PI / 180) * 9).toFixed(1)}px 0 #fff)`).join(' ');
  return (
    <AbsoluteFill style={{background: '#efe7d3'}}>
      <div style={{position: 'absolute', left: 50, right: 50, top: 260, fontFamily: 'Georgia, serif', fontWeight: 900, fontSize: 100, color: '#1b1b1b', textAlign: 'center', borderBottom: '6px double #1b1b1b', paddingBottom: 10}}>{masthead}</div>
      <div style={{position: 'absolute', left: 50, right: 50, top: 420, columnCount: 3, columnGap: 40}}>
        {lines.map((i) => <div key={i} style={{height: 16, margin: '0 0 22px', background: '#b9b1a0', width: `${70 + random(`l${i}`) * 30}%`}} />)}
      </div>
      {shapes.map((s, i) => (
        <div key={i} style={{position: 'absolute', left: s.x, top: s.y, width: s.s, height: s.s, background: s.c, borderRadius: s.r,
          boxShadow: '6px 8px 0 rgba(0,0,0,0.18)', transform: `rotate(${(random(`s${i}${step}`) - 0.5) * 8 + i * 13}deg) scale(${k})`}} />
      ))}
      <AbsoluteFill style={{transform: `rotate(${jr * 1.2}deg) translate(${jr * 4}px, 0)`, transformOrigin: `${face.cx}px ${H}px`}}>
        <Person style={{filter: `${outline} drop-shadow(10px 14px 0 rgba(0,0,0,0.28))`}} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// glitter-spotlight (behind): gold word above the head, scene dims, sparkles
export const glitterSpotlight = (word: string) => ({t, face}: Fx) => {
  const k = prog(t, 0, 0.5);
  const sparkles = Array.from({length: 26}, (_, i) => {
    const x = face.cx + (random(`x${i}`) - 0.5) * 700;
    const y = face.y - 330 + (random(`y${i}`) - 0.5) * 260;
    const tw = (Math.sin(t * 7 + i * 1.7) + 1) / 2;
    return <div key={i} style={{position: 'absolute', left: x, top: y, fontSize: 24 + random(`s${i}`) * 40, color: '#fff7c2',
      opacity: tw * k, transform: `scale(${0.5 + tw}) rotate(${t * 90 + i * 20}deg)`, textShadow: '0 0 14px #ffd76a'}}>✦</div>;
  });
  return (
    <Stack
      under={<Bg style={{filter: `brightness(${lerp(1, 0.38, k)})`}} />}
      behind={<>
        <div style={{position: 'absolute', inset: 0, opacity: k, background: `radial-gradient(ellipse 520px 900px at ${face.cx}px ${face.cy + 200}px, rgba(255,236,170,0.35), rgba(0,0,0,0) 70%)`}} />
        <div style={{position: 'absolute', left: -40, right: -40, top: Math.max(300, face.y - 420), textAlign: 'center', fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 700, fontSize: 200,
          background: 'linear-gradient(180deg,#fff6c9 0%,#f7cf55 40%,#b9851c 75%,#ffe9a0 100%)', WebkitBackgroundClip: 'text', color: 'transparent', whiteSpace: 'nowrap',
          filter: 'drop-shadow(0 0 26px rgba(255,205,90,0.6))', opacity: k, transform: `translateY(${(1 - k) * 40}px)`}}>{word}</div>
        {sparkles}
      </>}
    />
  );
};

// rabbit-hole: frame pulls out into a spinning tunnel of nested copies
export const rabbitHole = ({t}: Fx) => {
  const k = prog(t, 0, 0.8);
  const n = 7;
  const outer = lerp(1, 0.78, k);
  return (
    <AbsoluteFill style={{background: '#050505'}}>
      {Array.from({length: n}, (_, i) => {
        const s = outer * Math.pow(0.74, i * k);
        const r = i * k * (12 + t * 18);
        if (i > 0 && k < 0.02) return null;
        return (
          <AbsoluteFill key={i} style={{transform: `scale(${s}) rotate(${r}deg)`, borderRadius: 40 * k, overflow: 'hidden',
            boxShadow: i ? '0 0 80px rgba(0,0,0,0.9)' : undefined, border: k > 0.05 ? '10px solid #fff' : undefined}}>
            <Bg />
          </AbsoluteFill>
        );
      })}
    </AbsoluteFill>
  );
};

// chat-ui: the clip sits in a chat message, the reply types out
export const chatUi = (header: string, ask: string, reply: string) => ({t}: Fx) => {
  const n = Math.floor(lerp(0, reply.length, prog(t, 0.7, 1.7, (x) => x)));
  const inK = prog(t, 0, 0.45, back);
  return (
    <AbsoluteFill style={{background: '#f4efe6', fontFamily: SANS, color: '#2b2520'}}>
      <div style={{position: 'absolute', top: 0, left: 0, right: 0, height: 330, borderBottom: '2px solid #e3dccf', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', padding: '0 60px 34px', fontSize: 44, fontWeight: 700}}>
        <span>{header}</span><span style={{color: RED, fontSize: 58}}>●</span>
      </div>
      <div style={{position: 'absolute', right: 60, top: 380, width: 520, background: '#e9e2d4', borderRadius: 40, padding: 20,
        transform: `translateY(${(1 - inK) * 120}px)`, opacity: inK}}>
        <Boxed x={0} y={0} w={480} radius={26} style={{position: 'relative'}}><Bg /></Boxed>
        <div style={{fontSize: 40, padding: '18px 10px 4px', fontWeight: 600}}>{ask}</div>
      </div>
      <div style={{position: 'absolute', left: 60, right: 80, top: 1360, display: 'flex', gap: 22, opacity: t > 0.6 ? 1 : 0}}>
        <span style={{color: RED, fontSize: 60, lineHeight: 1}}>✦</span>
        <div style={{fontSize: 48, lineHeight: 1.35, fontWeight: 600}}>
          {reply.slice(0, n)}<span style={{opacity: Math.floor(t * 3) % 2 ? 1 : 0}}>▍</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// shadow-puppet (behind): warm orange wall with soft drifting shadows
export const shadowPuppet = ({t, face}: Fx) => {
  const k = prog(t, 0, 0.5);
  const glyphs = ['★', '♥', '▶', '✦', '♪', '✿', '⚙'];
  return (
    <Stack
      under={<AbsoluteFill style={{background: `radial-gradient(ellipse at ${face.cx}px ${face.cy}px, #ffb067 0%, #f07b2c 55%, #b74a14 100%)`}} />}
      behind={<>
        {glyphs.map((g, i) => {
          const x = ((random(`gx${i}`) * W + t * (40 + i * 12) * (i % 2 ? 1 : -1) + W) % (W + 300)) - 150;
          const y = 120 + random(`gy${i}`) * 1500;
          return <div key={i} style={{position: 'absolute', left: x, top: y, fontSize: 260 + random(`gs${i}`) * 180, color: 'rgba(60,20,0,0.32)',
            filter: 'blur(10px)', opacity: k, transform: `rotate(${Math.sin(t + i) * 12}deg)`}}>{g}</div>;
        })}
      </>}
      personStyle={{filter: 'drop-shadow(40px 30px 30px rgba(60,20,0,0.45))'}}
    />
  );
};

// shortcut-rain (behind): keycaps fall and pile up
export const shortcutRain = (keys: string[]) => ({t}: Fx) => {
  const cols = 8, cw = W / cols, ks = 116;
  const height = Array(cols).fill(0);
  const items = Array.from({length: 44}, (_, i) => {
    const col = Math.floor(random(`c${i}`) * cols);
    const stack = height[col]++;
    const delay = i * 0.03;
    const restY = H - 40 - (stack + 1) * (ks + 6);
    const tt = Math.max(0, t - delay);
    const y = Math.min(restY, -ks + 0.5 * 4200 * tt * tt);
    const landed = y >= restY;
    return {i, x: col * cw + (cw - ks) / 2 + (random(`o${i}`) - 0.5) * 20, y, r: landed ? (random(`r${i}`) - 0.5) * 16 : tt * 300 * (random(`d${i}`) - 0.5), label: keys[i % keys.length], vis: t >= delay};
  });
  return (
    <Stack behind={items.filter((o) => o.vis).map((o) => (
      <div key={o.i} style={{position: 'absolute', left: o.x, top: o.y, width: ks, height: ks, borderRadius: 22, background: 'linear-gradient(180deg,#ffffff,#e4e4e8)',
        boxShadow: '0 8px 0 #b9b9c2, 0 14px 24px rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: SANS, fontWeight: 700, fontSize: o.label.length > 1 ? 32 : 54, color: '#222', transform: `rotate(${o.r}deg)`}}>{o.label}</div>
    ))} />
  );
};

// the-bill (behind): a receipt prints line by line
export const theBill = (title: string, sub: string, items: [string, string][], total: [string, string], foot: string) => ({t, face}: Fx) => {
  const full = 1150;
  const shown = lerp(0, full, prog(t, 0, 1.4, (x) => x));
  return (
    <Stack behind={
      <div style={{position: 'absolute', left: Math.max(30, Math.min(W - 590, face.cx - 280)), top: 250, width: 560, height: shown, overflow: 'hidden', filter: 'drop-shadow(0 20px 30px rgba(0,0,0,0.35))'}}>
        <div style={{position: 'absolute', left: 0, top: 0, width: 560, height: full, background: '#fbfaf6', fontFamily: MONO, color: '#222', padding: '46px 44px', boxSizing: 'border-box', fontSize: 31}}>
          <div style={{textAlign: 'center', fontWeight: 800, fontSize: 42}}>{title}</div>
          <div style={{textAlign: 'center', marginBottom: 22}}>{sub}</div>
          <div style={{borderTop: '3px dashed #999', margin: '10px 0 18px'}} />
          {items.map(([a, b]) => <div key={a} style={{display: 'flex', justifyContent: 'space-between', margin: '12px 0'}}><span>{a}</span><span>{b}</span></div>)}
          <div style={{borderTop: '3px dashed #999', margin: '22px 0 14px'}} />
          <div style={{display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 42}}><span>{total[0]}</span><span>{total[1]}</span></div>
          <div style={{textAlign: 'center', marginTop: 36}}>{foot}</div>
        </div>
      </div>
    } />
  );
};

// reject-stamp (behind): an editing timeline gets a red stamp
export const rejectStamp = (stamp: string, file: string) => ({t}: Fx) => {
  const sk = prog(t, 0.45, 0.62, (x) => x);
  const shake = t > 0.62 && t < 0.8 ? Math.sin(t * 120) * 10 : 0;
  const tracks = [['#6c8cff', '#6c8cff', '#a07cff'], ['#3fc1a5', '#3fc1a5'], ['#ff9f43', '#ff6b81', '#ff9f43']];
  return (
    <Stack behind={
      <div style={{position: 'absolute', left: 40, right: 40, top: 280, height: 540, transform: `translateX(${shake}px)`, opacity: prog(t, 0, 0.3)}}>
        <div style={{position: 'absolute', inset: 0, background: '#1e1f24', borderRadius: 26, border: '2px solid #3a3b42', boxShadow: '0 30px 60px rgba(0,0,0,0.5)'}}>
          <div style={{height: 64, borderBottom: '2px solid #33343b', display: 'flex', alignItems: 'center', gap: 14, padding: '0 26px'}}>
            {['#ff5f57', '#febc2e', '#28c840'].map((c) => <div key={c} style={{width: 20, height: 20, borderRadius: 10, background: c}} />)}
            <span style={{fontFamily: SANS, color: '#9a9ba3', fontSize: 26, marginLeft: 18}}>{file}</span>
          </div>
          {tracks.map((row, r) => (
            <div key={r} style={{display: 'flex', gap: 8, margin: '26px 26px 0'}}>
              {row.map((c, i) => <div key={i} style={{flex: 1 + ((r + i) % 3), height: 104, borderRadius: 12, background: c, opacity: 0.85}} />)}
            </div>
          ))}
          <div style={{position: 'absolute', left: 380 + t * 120, top: 64, bottom: 0, width: 4, background: '#ff3b30'}} />
        </div>
        <div style={{position: 'absolute', left: '50%', top: '50%', fontFamily: DISPLAY, fontSize: 150, color: '#e3221a', border: '14px solid #e3221a', borderRadius: 24,
          padding: '6px 40px', letterSpacing: 6, opacity: sk, background: 'rgba(255,255,255,0.06)', whiteSpace: 'nowrap',
          transform: `translate(-50%,-50%) rotate(-12deg) scale(${lerp(3, 1, sk)})`}}>{stamp}</div>
      </div>
    } />
  );
};

// tier-list: two chips land in S and F; the clip plays below
export const tierList = (sLabel: string, fLabel: string) => ({t}: Fx) => {
  const rows = [['S', '#ff7f7f'], ['A', '#ffbf7f'], ['B', '#ffdf7f'], ['C', '#bfff7f'], ['D', '#7fbfff'], ['F', '#bf7fff']];
  const rh = 118, top = 240, left = 50, lw = 140;
  const chip = (label: string, row: number, t0: number, color: string) => {
    const k = prog(t, t0, t0 + 0.45, back);
    const x = lerp(W / 2 - 200, left + lw + 20, k);
    const y = lerp(H, top + row * rh + 16, prog(t, t0, t0 + 0.45));
    return <div style={{position: 'absolute', left: x, top: y, height: rh - 32, maxWidth: W - left - lw - 80, padding: '0 28px', display: 'flex', alignItems: 'center', borderRadius: 16,
      background: color, color: '#111', fontFamily: SANS, fontWeight: 800, fontSize: 38, whiteSpace: 'nowrap', boxShadow: '0 10px 24px rgba(0,0,0,0.35)'}}>{label}</div>;
  };
  return (
    <AbsoluteFill style={{background: '#16171b'}}>
      {rows.map(([l, c], i) => (
        <div key={l} style={{position: 'absolute', left, right: 50, top: top + i * rh, height: rh - 8, display: 'flex', background: '#22242a', borderRadius: 10, overflow: 'hidden'}}>
          <div style={{width: lw, background: c, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: DISPLAY, fontSize: 66, color: '#111'}}>{l}</div>
        </div>
      ))}
      <Boxed x={(W - 420) / 2} y={top + 6 * rh + 40} w={420} radius={30} style={{boxShadow: '0 20px 50px rgba(0,0,0,0.5)', border: '4px solid #fff'}}><Bg /></Boxed>
      {chip(sLabel, 0, 0.25, YEL)}
      {chip(fLabel, 5, 0.75, '#d8d8de')}
    </AbsoluteFill>
  );
};

// profile-wall (behind): profile header with stats + a grid of tiles behind the speaker
export const profileWall = (name: string, stats: [string, number][]) => ({t}: Fx) => {
  const k = prog(t, 0, 0.5);
  const tw = (W - 12) / 3;
  return (
    <Stack
      under={<AbsoluteFill style={{background: '#0b0b0c'}} />}
      behind={<div style={{position: 'absolute', inset: 0, opacity: k, fontFamily: SANS, color: '#fff'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 34, padding: '230px 50px 10px'}}>
          <div style={{width: 160, height: 160, borderRadius: 80, background: 'conic-gradient(#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5,#feda75)', padding: 7, flexShrink: 0}}>
            <div style={{width: '100%', height: '100%', borderRadius: '50%', background: '#151515', border: '6px solid #0b0b0c', display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontFamily: DISPLAY, fontSize: 40, color: '#fff'}}>TG</div>
          </div>
          {stats.map(([a, v]) => (
            <div key={a} style={{textAlign: 'center', flex: 1}}>
              <div style={{fontSize: 52, fontWeight: 800}}>{Math.round(v * prog(t, 0, 1.2))}</div>
              <div style={{fontSize: 28, opacity: 0.8}}>{a}</div>
            </div>
          ))}
        </div>
        <div style={{padding: '0 50px 20px', fontSize: 36, fontWeight: 700}}>{name}</div>
        <div style={{display: 'flex', flexWrap: 'wrap', gap: 6}}>
          {Array.from({length: 12}, (_, i) => (
            <div key={i} style={{width: tw, height: tw * 1.45, background: `linear-gradient(160deg,hsl(${(i * 47) % 360} 55% 45%),hsl(${(i * 47 + 60) % 360} 55% 25%))`,
              transform: `translateY(${(1 - prog(t, i * 0.04, i * 0.04 + 0.5, back)) * 300}px)`}} />
          ))}
        </div>
      </div>}
    />
  );
};
