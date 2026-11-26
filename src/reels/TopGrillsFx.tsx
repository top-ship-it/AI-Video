import React from 'react';
import {AbsoluteFill, Audio, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ClipInfo, ClipProvider, Fx, useFace} from '../fx/core';
import * as E from '../fx/effects';
import {effectFor as effectForName} from '../fx/registry';
import {ANTON, HYPE, POPPINS} from '../components/Hype';
import {FlashAt, LightLeaks} from '../components/HypeV2';
import edit from '../../reels/top-grill-fx/edit.json';
import faces from '../../reels/top-grill-fx/faces.json';

// Top Grills presenter reel with effects from the "24 Video Effects" pack (ported, Windows pipeline).
// Each segment = a presenter take (its own audio) + one effect + word-synced Hinglish captions.

const BASE = 'reels/top-grill-fx/clips';
const FPS = 30;

type CapWord = {w: string; s: number; e: number; key?: boolean}; // times relative to segment start
// broll: show other footage while this segment's speech (clip/in/out) and captions continue
type Broll = {src: string; in: number; rate?: number; zoom?: [number, number]};
type Seg = {clip: string; in: number; out: number; effect: string; args?: (string | number | E.Card)[]; words: CapWord[]; zoom?: number; broll?: Broll};

const BrollShot: React.FC<{b: Broll; dur: number}> = ({b, dur}) => {
  const f = useCurrentFrame();
  const [z0, z1] = b.zoom ?? [1.05, 1.18];
  const z = interpolate(f, [0, dur], [z0, z1]);
  return (
    <AbsoluteFill style={{overflow: 'hidden'}}>
      <OffthreadVideo src={staticFile(b.src)} startFrom={Math.round(b.in * FPS)} playbackRate={b.rate ?? 1} muted
        style={{width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${z})`, filter: 'contrast(1.08) saturate(1.12)'}} />
    </AbsoluteFill>
  );
};
const SEGS = edit.segments as Seg[];
const facesMap = faces as Record<string, {w: number; h: number; fps: number; frames: number; face: number[][]}>;

const starts: number[] = [];
SEGS.reduce((acc, s) => {
  starts.push(acc);
  return acc + Math.round((s.out - s.in) * FPS);
}, 0);
const BODY = SEGS.reduce((a, s) => a + Math.round((s.out - s.in) * FPS), 0);
export const TOP_GRILLS_FX_FRAMES = BODY;

function effectFor(s: Seg): (c: Fx) => React.ReactNode {
  return effectForName(s.effect, (s.args ?? []) as Parameters<typeof effectForName>[1]);
}

// zoom > 1 pushes in toward the face (for wide takes); the effect is rendered at frame size and scaled,
// so face-tracked overlays stay locked to the face.
const Effect: React.FC<{render: (c: Fx) => React.ReactNode; d: number; zoom?: number}> = ({render, d, zoom = 1}) => {
  const f = useCurrentFrame();
  const face = useFace();
  const z = zoom * (1 + 0.025 * (f / FPS) / Math.max(1, d)); // slow push
  // keep the face around 40% from the top after zooming
  const oy = Math.max(0, Math.min(1920, face.cy));
  return (
    <AbsoluteFill style={{transform: `scale(${z})`, transformOrigin: `${face.cx}px ${oy}px`}}>
      {render({t: f / FPS, d, f, face})}
    </AbsoluteFill>
  );
};

// Word-synced captions: groups of up to 3 words, spoken word in a yellow pill, key words yellow.
const Captions: React.FC<{words: CapWord[]}> = ({words}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = f / fps;
  const groups: CapWord[][] = [];
  let g: CapWord[] = [];
  words.forEach((w, i) => {
    g.push(w);
    const gap = words[i + 1] ? words[i + 1].s - w.e : 1;
    if (g.length >= 3 || /[.!?,]$/.test(w.w) || gap > 0.35) {
      groups.push(g);
      g = [];
    }
  });
  if (g.length) groups.push(g);
  const gi = groups.findIndex((gr, i) => t >= gr[0].s - 0.05 && (groups[i + 1] ? t < groups[i + 1][0].s - 0.05 : t < gr[gr.length - 1].e + 0.5));
  if (gi < 0) return null;
  const gr = groups[gi];
  const pop = spring({frame: f - Math.round(gr[0].s * fps), fps, config: {damping: 12, mass: 0.5}});
  return (
    <div style={{position: 'absolute', left: 50, right: 50, top: 1170, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px 16px',
      transform: `scale(${interpolate(pop, [0, 1], [0.8, 1])})`, fontFamily: POPPINS, fontWeight: 800, fontSize: 70, textTransform: 'uppercase', lineHeight: 1.15}}>
      {gr.map((w, i) => {
        const active = t >= w.s && t < (gr[i + 1] ? gr[i + 1].s : w.e + 0.3);
        return (
          <span key={i} style={{padding: '2px 16px', borderRadius: 14, background: active ? HYPE.yellow : 'transparent',
            color: active ? HYPE.black : w.key ? HYPE.yellow : '#fff',
            textShadow: active ? 'none' : '0 4px 0 #000, 0 0 14px rgba(0,0,0,0.85)', WebkitTextStroke: active ? '0' : '2px #000', paintOrder: 'stroke fill'}}>
            {w.w}
          </span>
        );
      })}
    </div>
  );
};

// Small brand bug, top-left (inside safe zone)
const Bug: React.FC = () => (
  <div style={{position: 'absolute', top: 120, left: 50, fontFamily: ANTON, fontSize: 44, color: '#fff', letterSpacing: 1,
    textShadow: '0 3px 10px rgba(0,0,0,0.6)'}}>
    TOP <span style={{color: HYPE.red}}>GRILLS</span>
  </div>
);

const SFX: React.FC = () => {
  const {durationInFrames} = useVideoConfig();
  return (
    <>
      <Audio src={staticFile('reels/top-grill-bts/v2/music.mp3')} startFrom={Math.round(edit.musicStart * FPS)}
        volume={(fr) => interpolate(fr, [0, 15, durationInFrames - 30, durationInFrames], [0, edit.musicVol, edit.musicVol, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})} />
      {starts.slice(1).map((st, i) => (
        <Sequence key={i} from={Math.max(0, st - 5)} durationInFrames={30}>
          <Audio src={staticFile('reels/top-grill-bts/v2/swoosh.mp3')} volume={0.45} />
        </Sequence>
      ))}
      {(edit.hits as number[]).map((sec, i) => (
        <Sequence key={`h${i}`} from={Math.round(sec * FPS)} durationInFrames={60}>
          <Audio src={staticFile('reels/top-grill-bts/v2/boom.mp3')} volume={0.4} />
        </Sequence>
      ))}
    </>
  );
};

export const TopGrillsFx: React.FC = () => {
  return (
    <AbsoluteFill style={{background: '#000'}}>
      {SEGS.map((s, i) => {
        const fm = facesMap[s.clip];
        const clip: ClipInfo = {id: s.clip, base: `${BASE}/${s.clip}`, w: fm.w, h: fm.h, fps: fm.fps, frames: fm.frames};
        const dur = Math.round((s.out - s.in) * FPS);
        return (
          <Sequence key={i} from={starts[i]} durationInFrames={dur}>
            {s.broll ? (
              <BrollShot b={s.broll} dur={dur} />
            ) : (
              <ClipProvider clip={clip} face={fm.face} inSec={s.in}>
                <Effect render={effectFor(s)} d={s.out - s.in} zoom={s.zoom} />
              </ClipProvider>
            )}
            <Captions words={s.words} />
            <Audio src={staticFile(`${BASE}/${s.clip}/speech.m4a`)} startFrom={Math.round(s.in * FPS)} endAt={Math.round(s.out * FPS)}
              volume={(fr) => edit.speechVol * interpolate(fr, [0, 3, dur - 3, dur], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})} />
          </Sequence>
        );
      })}
      {SEGS.map((s, i) =>
        s.effect === 'digital-zoom' || s.effect === 'pullback' ? null : (
          <Sequence key={`bug${i}`} from={starts[i]} durationInFrames={Math.round((s.out - s.in) * FPS)}>
            <Bug />
          </Sequence>
        ),
      )}
      <FlashAt frames={starts.slice(1)} len={4} strength={0.55} />
      <LightLeaks frames={starts.filter((_, i) => i % 2 === 1)} len={16} />
      <SFX />
    </AbsoluteFill>
  );
};
