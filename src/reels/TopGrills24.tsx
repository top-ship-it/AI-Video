import React from 'react';
import {AbsoluteFill, Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ClipInfo, ClipProvider, Fx, useFace} from '../fx/core';
import {EFFECT_LABELS, effectFor} from '../fx/registry';
import {ANTON, HYPE, POPPINS} from '../components/Hype';
import {FlashAt, LightLeaks} from '../components/HypeV2';
import edit from '../../reels/top-grill-fx24/edit.json';
import faces from '../../reels/top-grill-fx24/faces.json';

// "1 Shoot, 24 Effects": every effect of the 24-effects pack on a different Top Grills BTS clip, cut on the beat.

const BASE = 'reels/top-grill-fx/clips';
const FPS = 30;
const BEAT = edit.beatSeconds;
type Seg = {clip: string; in: number; beats: number; effect: string; args?: unknown[]; zoom?: number};
const SEGS = edit.segments as Seg[];
const facesMap = faces as Record<string, {w: number; h: number; fps: number; frames: number; face: number[][]}>;

const b2f = (b: number) => Math.round(b * BEAT * FPS);
const startBeats: number[] = [];
SEGS.reduce((acc, s) => {
  startBeats.push(acc);
  return acc + s.beats;
}, 0);
const TOTAL_BEATS = SEGS.reduce((a, s) => a + s.beats, 0);
const starts = startBeats.map(b2f);
export const TOP_GRILLS_24_FRAMES = b2f(TOTAL_BEATS);

const Effect: React.FC<{render: (c: Fx) => React.ReactNode; d: number; zoom?: number}> = ({render, d, zoom = 1}) => {
  const f = useCurrentFrame();
  const face = useFace();
  return (
    <AbsoluteFill style={{transform: `scale(${zoom})`, transformOrigin: `${face.cx}px ${face.cy}px`}}>
      {render({t: f / FPS, d, f, face})}
    </AbsoluteFill>
  );
};

// "07/24 · Paper cut" counter pill + thin progress bar
const Counter: React.FC<{i: number}> = ({i}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const pop = spring({frame: f, fps, config: {damping: 12, mass: 0.5}});
  const label = EFFECT_LABELS[SEGS[i].effect] ?? SEGS[i].effect;
  return (
    <>
      <div style={{position: 'absolute', left: 44, top: 140, padding: '14px 28px', borderRadius: 60, background: 'rgba(0,0,0,0.66)', color: '#fff',
        fontFamily: POPPINS, fontSize: 38, fontWeight: 700, border: '2px solid rgba(255,255,255,0.25)', transform: `scale(${0.85 + 0.15 * pop})`, transformOrigin: 'left center', whiteSpace: 'nowrap'}}>
        <span style={{color: HYPE.yellow, fontFamily: ANTON, letterSpacing: 1}}>{String(i + 1).padStart(2, '0')}/24</span>&nbsp; {label}
      </div>
    </>
  );
};

const Progress: React.FC = () => {
  const f = useCurrentFrame();
  const p = f / TOP_GRILLS_24_FRAMES;
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: 8, background: 'rgba(255,255,255,0.15)'}}>
      <div style={{width: `${p * 100}%`, height: '100%', background: HYPE.yellow}} />
    </div>
  );
};

const Bug: React.FC = () => (
  <div style={{position: 'absolute', top: 150, right: 50, fontFamily: ANTON, fontSize: 44, color: '#fff', textShadow: '0 3px 10px rgba(0,0,0,0.6)'}}>
    TOP <span style={{color: HYPE.red}}>GRILLS</span>
  </div>
);

const Sound: React.FC = () => {
  const {durationInFrames} = useVideoConfig();
  return (
    <>
      <Audio src={staticFile('reels/top-grill-bts/v2/music.mp3')} startFrom={Math.round(edit.musicStart * FPS)}
        volume={(fr) => interpolate(fr, [0, 6, durationInFrames - 40, durationInFrames], [0, edit.musicVol, edit.musicVol, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})} />
      <Sequence from={0} durationInFrames={90}><Audio src={staticFile('reels/top-grill-bts/v2/impact.mp3')} volume={0.7} /></Sequence>
      {starts.slice(1).map((st, i) => (
        <Sequence key={i} from={Math.max(0, st - 4)} durationInFrames={30}>
          <Audio src={staticFile(`reels/top-grill-bts/v2/${i % 2 ? 'sweep' : 'swoosh'}.mp3`)} volume={0.4} />
        </Sequence>
      ))}
      <Sequence from={starts[starts.length - 1]} durationInFrames={90}><Audio src={staticFile('reels/top-grill-bts/v2/boom.mp3')} volume={0.55} /></Sequence>
    </>
  );
};

export const TopGrills24: React.FC = () => (
  <AbsoluteFill style={{background: '#000'}}>
    {SEGS.map((s, i) => {
      const fm = facesMap[s.clip];
      const clip: ClipInfo = {id: s.clip, base: `${BASE}/${s.clip}`, w: fm.w, h: fm.h, fps: fm.fps, frames: fm.frames};
      const dur = (i < SEGS.length - 1 ? starts[i + 1] : TOP_GRILLS_24_FRAMES) - starts[i];
      return (
        <Sequence key={i} from={starts[i]} durationInFrames={dur}>
          <ClipProvider clip={clip} face={fm.face} inSec={s.in}>
            <Effect render={effectFor(s.effect, (s.args ?? []) as Parameters<typeof effectFor>[1])} d={dur / FPS} zoom={s.zoom} />
          </ClipProvider>
          <Counter i={i} />
          {s.effect !== 'pullback' && <Bug />}
        </Sequence>
      );
    })}
    <Progress />
    <FlashAt frames={starts.slice(1)} len={4} strength={0.5} />
    <LightLeaks frames={starts.filter((_, i) => i % 4 === 2)} len={16} />
    <Sound />
  </AbsoluteFill>
);
