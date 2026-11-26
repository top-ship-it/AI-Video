// Port of the "24 Video Effects" core (Learn with Rock) to this project.
// Differences: multi-clip (each segment brings its own clip + in-point), 30 fps, project fonts.
import React, {createContext, useContext} from 'react';
import {AbsoluteFill, Img, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig, interpolate, Easing} from 'remotion';
import {ANTON, POPPINS} from '../components/Hype';

export const W = 1080;
export const H = 1920;

export type ClipInfo = {id: string; base: string; w: number; h: number; fps: number; frames: number};
export type FaceTrack = {fps: number; w: number; h: number; frames: number; face: number[][]};
export type Box = {x: number; y: number; w: number; h: number; cx: number; cy: number};
export type Fx = {t: number; d: number; f: number; face: Box};

type Ctx = {clip: ClipInfo; face: number[][]; inSec: number};
const ClipCtx = createContext<Ctx | null>(null);
export const ClipProvider: React.FC<{clip: ClipInfo; face: number[][]; inSec: number; children: React.ReactNode}> = ({clip, face, inSec, children}) => (
  <ClipCtx.Provider value={{clip, face, inSec}}>{children}</ClipCtx.Provider>
);
export const useClip = () => useContext(ClipCtx)!;

export const useFit = () => {
  const {clip} = useClip();
  const s = Math.max(W / clip.w, H / clip.h);
  const dw = clip.w * s;
  const dh = clip.h * s;
  return {s, dw, dh, ox: (W - dw) / 2, oy: (H - dh) / 2};
};

/** Face box in frame pixels, for the current frame of the current segment. */
export const useFace = (): Box => {
  const {clip, face, inSec} = useClip();
  const fit = useFit();
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const n = face.length;
  const i = Math.min(n - 1, Math.max(0, Math.floor((inSec + f / fps) * clip.fps)));
  // rolling median over ±7 frames: ignores one-off jumps to crew faces in the foreground
  const med = (k: number) => {
    const vals: number[] = [];
    for (let j = Math.max(0, i - 7); j <= Math.min(n - 1, i + 7); j++) vals.push(face[j][k]);
    vals.sort((a, b) => a - b);
    return vals[Math.floor(vals.length / 2)];
  };
  const [cx, cy, w, h] = n ? [med(0), med(1), med(2), med(3)] : [0.5, 0.33, 0.3, 0.17];
  const bw = w * fit.dw;
  const bh = h * fit.dh;
  const x = fit.ox + cx * fit.dw - bw / 2;
  const y = fit.oy + cy * fit.dh - bh / 2;
  return {x, y, w: bw, h: bh, cx: x + bw / 2, cy: y + bh / 2};
};

const fitStyle = (fit: ReturnType<typeof useFit>): React.CSSProperties => ({
  position: 'absolute', left: fit.ox, top: fit.oy, width: fit.dw, height: fit.dh,
});

export const Bg: React.FC<{style?: React.CSSProperties}> = ({style}) => {
  const {clip, inSec} = useClip();
  const fit = useFit();
  const {fps} = useVideoConfig();
  return (
    <AbsoluteFill style={style}>
      <OffthreadVideo muted src={staticFile(`${clip.base}/src.mp4`)} startFrom={Math.round(inSec * fps)} style={fitStyle(fit)} />
    </AbsoluteFill>
  );
};

export const Person: React.FC<{style?: React.CSSProperties}> = ({style}) => {
  const {clip, inSec} = useClip();
  const fit = useFit();
  const {fps} = useVideoConfig();
  return (
    <AbsoluteFill style={style}>
      <OffthreadVideo muted transparent src={staticFile(`${clip.base}/person.webm`)} startFrom={Math.round(inSec * fps)} style={fitStyle(fit)} />
    </AbsoluteFill>
  );
};

export const Plate: React.FC<{style?: React.CSSProperties}> = ({style}) => {
  const {clip} = useClip();
  const fit = useFit();
  return (
    <AbsoluteFill style={style}>
      <Img src={staticFile(`${clip.base}/plate.jpg`)} style={fitStyle(fit)} />
    </AbsoluteFill>
  );
};

export const Boxed: React.FC<{x: number; y: number; w: number; radius?: number; style?: React.CSSProperties; children: React.ReactNode}> = ({x, y, w, radius = 0, style, children}) => {
  const k = w / W;
  return (
    <div style={{position: 'absolute', left: x, top: y, width: w, height: H * k, overflow: 'hidden', borderRadius: radius, ...style}}>
      <div style={{position: 'absolute', left: 0, top: 0, width: W, height: H, transform: `scale(${k})`, transformOrigin: '0 0'}}>{children}</div>
    </div>
  );
};

/** Standard stack: background, behind-layer, person cut-out, front-layer. */
export const Stack: React.FC<{under?: React.ReactNode; behind?: React.ReactNode; front?: React.ReactNode; personStyle?: React.CSSProperties}> = ({under, behind, front, personStyle}) => (
  <AbsoluteFill>
    {under ?? <Bg />}
    {behind && <AbsoluteFill>{behind}</AbsoluteFill>}
    <Person style={personStyle} />
    {front && <AbsoluteFill>{front}</AbsoluteFill>}
  </AbsoluteFill>
);

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const prog = (t: number, a: number, b: number, ease = Easing.out(Easing.cubic)) =>
  interpolate(t, [a, b], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease});
export const back = Easing.out(Easing.back(1.7));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export const SANS = POPPINS;
export const DISPLAY = ANTON;
export const SERIF = 'Georgia, "Times New Roman", serif';
export const MONO = 'Consolas, "Courier New", monospace';
