// The Top Grills cartoon family, drawn in code (owner, 5 Dec 2026: story reels with characters drawn in code).
// Flat warm cartoon: big round heads, dot eyes, thick dark outline. Five people who look the same in every reel:
//   dad (teal shirt), mom (pink saree), child (yellow tee), grandpa (white kurta, glasses), grandma (maroon saree).
// A person = who + pose + face, drawn standing on its feet at (x, y). Poses blend smoothly when they change; people
// breathe, blink and (talk: true) move their mouth. Everything is a pure function of time.
import { clamp, TAU } from '../engine/util';

export type Who = 'dad' | 'mom' | 'child' | 'grandpa' | 'grandma';
export type Face = 'happy' | 'smile' | 'worried' | 'scared' | 'surprised' | 'calm' | 'sad' | 'proud' | 'think';
export type PoseName = 'stand' | 'wave' | 'point' | 'cheer' | 'worry' | 'think' | 'shrug' | 'hold' | 'walk' | 'sit' | 'hug' | 'stop';
export type Pose = { la: number; le: number; ra: number; re: number; ll: number; rl: number; lean: number; tilt: number; sit: number };

const INK = '#2B2118';
type Look = { h: number; skin: string; hair: string; top: string; top2: string; bottom: string; shoe: string; dress: 'shirt' | 'saree' | 'tee' | 'kurta' };
export const PEOPLE: Record<Who, Look> = {
  dad: { h: 440, skin: '#D9A272', hair: '#1E1A17', top: '#3E8E7E', top2: '#2F6F62', bottom: '#5B5246', shoe: '#2B2118', dress: 'shirt' },
  mom: { h: 405, skin: '#E2AE80', hair: '#1E1A17', top: '#C2456B', top2: '#E8B04A', bottom: '#C2456B', shoe: '#7A3B2E', dress: 'saree' },
  child: { h: 265, skin: '#E2AE80', hair: '#1E1A17', top: '#F2C14E', top2: '#E0A82E', bottom: '#3D6FB6', shoe: '#F1EDE4', dress: 'tee' },
  grandpa: { h: 420, skin: '#C99366', hair: '#D9D6CF', top: '#F1EDE4', top2: '#D8D0C2', bottom: '#E7E1D6', shoe: '#5A4632', dress: 'kurta' },
  grandma: { h: 385, skin: '#D6A177', hair: '#CFCBC4', top: '#8E3B46', top2: '#D9A441', bottom: '#8E3B46', shoe: '#5A4632', dress: 'saree' },
};

// joint angles (radians from hanging straight down, positive = away from the body; forearm angle = a + e)
export const POSES: Record<PoseName, Pose> = {
  stand: { la: 0.14, le: 0.1, ra: 0.14, re: 0.1, ll: 0.06, rl: 0.06, lean: 0, tilt: 0, sit: 0 },
  wave: { la: 0.14, le: 0.1, ra: 2.35, re: 0.55, ll: 0.06, rl: 0.06, lean: 0, tilt: 0.08, sit: 0 },
  point: { la: 0.14, le: 0.1, ra: 1.45, re: 0.05, ll: 0.08, rl: 0.04, lean: 0.03, tilt: 0.05, sit: 0 },
  cheer: { la: 2.55, le: 0.25, ra: 2.55, re: 0.25, ll: 0.16, rl: 0.16, lean: 0, tilt: 0, sit: 0 },
  worry: { la: 2.25, le: 1.45, ra: 2.25, re: 1.45, ll: 0.05, rl: 0.05, lean: 0, tilt: -0.06, sit: 0 },
  think: { la: 0.5, le: -1.9, ra: 0.3, re: 2.55, ll: 0.06, rl: 0.06, lean: 0, tilt: 0.12, sit: 0 },
  shrug: { la: 0.55, le: 1.35, ra: 0.55, re: 1.35, ll: 0.08, rl: 0.08, lean: 0, tilt: 0.1, sit: 0 },
  hold: { la: 0.3, le: -1.85, ra: 0.3, re: -1.85, ll: 0.06, rl: 0.06, lean: 0, tilt: 0.04, sit: 0 },
  walk: { la: 0.25, le: 0.15, ra: 0.25, re: 0.15, ll: 0.3, rl: 0.3, lean: 0.02, tilt: 0, sit: 0 },
  sit: { la: 0.35, le: -1.2, ra: 0.35, re: -1.2, ll: 0.5, rl: 0.5, lean: 0, tilt: 0, sit: 1 },
  hug: { la: 1.1, le: -2.2, ra: 1.1, re: -2.2, ll: 0.06, rl: 0.06, lean: 0, tilt: 0.1, sit: 0 },
  stop: { la: 0.14, le: 0.1, ra: 1.25, re: 1.35, ll: 0.1, rl: 0.06, lean: -0.02, tilt: -0.05, sit: 0 },
};
export const POSE_NAMES = Object.keys(POSES) as PoseName[];
export const FACES: Face[] = ['happy', 'smile', 'worried', 'scared', 'surprised', 'calm', 'sad', 'proud', 'think'];
export const WHO: Who[] = ['dad', 'mom', 'child', 'grandpa', 'grandma'];

export function blendPose(a: Pose, b: Pose, k: number): Pose {
  const o = {} as Pose;
  for (const key of Object.keys(a) as (keyof Pose)[]) o[key] = a[key] + (b[key] - a[key]) * k;
  return o;
}

export type DrawPerson = { who: Who; x: number; y: number; scale?: number; pose: Pose; face: Face; flip?: boolean; t: number; talk?: boolean; seed?: number; walking?: boolean; hold?: string };

const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

function limb(c: CanvasRenderingContext2D, pts: [number, number][], w: number, fill: string, lw: number) {
  // a thick rounded limb: outline pass then colour pass
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(pts[0]![0], pts[0]![1]); for (const p of pts.slice(1)) c.lineTo(p[0], p[1]);
  c.strokeStyle = INK; c.lineWidth = w + lw * 2; c.stroke();
  c.strokeStyle = fill; c.lineWidth = w; c.stroke();
}
function blob(c: CanvasRenderingContext2D, fill: string, lw: number, path: () => void) {
  c.beginPath(); path(); c.fillStyle = fill; c.fill(); c.strokeStyle = INK; c.lineWidth = lw; c.lineJoin = 'round'; c.stroke();
}
function ball(c: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, lw: number) {
  blob(c, fill, lw, () => c.arc(x, y, r, 0, TAU));
}

/** Where the person's right hand is (screen coords), for props they hold. */
export function handPos(d: DrawPerson): { x: number; y: number } {
  return geometry(d).rh;
}

function geometry(d: DrawPerson) {
  const L = PEOPLE[d.who], s = d.scale ?? 1, h = L.h * s, P = d.pose;
  const breathe = Math.sin(d.t * 2.1 + (d.seed ?? 0)) * 0.006;
  const sitDrop = P.sit * h * 0.22;
  const R = h * 0.165;
  const feetY = d.y;
  const hipY = feetY - h * 0.36 - sitDrop * 0.2 + (d.walking ? Math.abs(Math.sin(d.t * 7)) * -h * 0.012 : 0);
  const shY = hipY - h * 0.29 * (1 + breathe);
  const neckY = shY - h * 0.025;
  const headY = neckY - R * 0.92;
  const cx = d.x + P.lean * h, sw = h * 0.115, hw = h * 0.08;
  const arm = h * 0.14, fore = h * 0.135, legU = h * 0.18, legL = h * 0.18;
  const swing = d.walking ? Math.sin(d.t * 7 + (d.seed ?? 0)) * 0.35 : 0;
  const wave = P.ra > 2 && P.re > 0.3 ? Math.sin(d.t * 9) * 0.35 : 0;
  const armPts = (side: -1 | 1, a: number, e: number) => {
    const sx = cx + side * sw, sy = shY + h * 0.02;
    const ex = sx + side * Math.sin(a) * arm, ey = sy + Math.cos(a) * arm;
    const b = a + e;
    return { s: [sx, sy] as [number, number], e: [ex, ey] as [number, number], h: [ex + side * Math.sin(b) * fore, ey + Math.cos(b) * fore] as [number, number] };
  };
  const la = armPts(-1, P.la + swing, P.le), ra = armPts(1, P.ra - swing, P.re + wave);
  const legPts = (side: -1 | 1, a: number) => {
    const hx = cx + side * hw * 0.55, hy = hipY;
    if (P.sit > 0.5) { // knees forward (foreshortened): thigh short and outward, shin straight down
      const kx = hx + side * h * 0.05, ky = hy + h * 0.06;
      return { h: [hx, hy] as [number, number], k: [kx, ky] as [number, number], f: [kx, ky + legL] as [number, number] };
    }
    const kx = hx + side * Math.sin(a) * legU, ky = hy + Math.cos(a) * legU;
    return { h: [hx, hy] as [number, number], k: [kx, ky] as [number, number], f: [kx - side * Math.sin(a) * legL * 0.4, feetY] as [number, number] };
  };
  const ll = legPts(-1, P.ll + swing * 0.8), rl = legPts(1, P.rl - swing * 0.8);
  return { L, h, R, cx, shY, neckY, headY, hipY, sw, hw, la, ra, ll, rl, rh: { x: ra.h[0], y: ra.h[1] }, feetY };
}

export function drawPerson(c: CanvasRenderingContext2D, d: DrawPerson) {
  const G = geometry(d), { L, h, R, cx, shY, headY, hipY, sw, hw } = G;
  const lw = Math.max(2.5, h * 0.009);
  c.save();
  if (d.flip) { c.translate(d.x * 2, 0); c.scale(-1, 1); }
  // ground shadow
  c.fillStyle = 'rgba(30,20,10,0.22)'; c.beginPath(); c.ellipse(d.x, G.feetY + 2, h * 0.17, h * 0.025, 0, 0, TAU); c.fill();
  // a simple wooden chair under a sitting person
  if (d.pose.sit > 0.5) {
    const cw = h * 0.3, seatY = hipY + h * 0.05;
    c.fillStyle = '#8A5A3C'; c.strokeStyle = INK; c.lineWidth = lw;
    c.beginPath(); c.roundRect(cx - cw * 0.55, seatY - h * 0.38, cw * 1.1, h * 0.36, 10); c.fill(); c.stroke(); // back rest
    for (const sx of [-0.48, 0.42]) { c.beginPath(); c.rect(cx + cw * sx, seatY, cw * 0.06, G.feetY - seatY); c.fill(); c.stroke(); }
    c.beginPath(); c.roundRect(cx - cw * 0.6, seatY - h * 0.02, cw * 1.2, h * 0.05, 6); c.fillStyle = '#A06C48'; c.fill(); c.stroke();
  }
  // long hair behind (mom)
  if (d.who === 'mom') blob(c, L.hair, lw, () => c.ellipse(cx, headY + R * 0.35, R * 1.02, R * 1.15, 0, 0, TAU));
  // legs
  const legW = h * 0.068;
  const saree = L.dress === 'saree', kurta = L.dress === 'kurta';
  for (const g of [G.ll, G.rl]) {
    if (!saree) limb(c, [g.h, g.k, g.f], legW, L.dress === 'tee' ? L.skin : L.bottom, lw);
    // shoe
    blob(c, L.shoe, lw, () => c.ellipse(g.f[0] + (g === G.ll ? -1 : 1) * legW * 0.25, g.f[1] - legW * 0.18, legW * 0.75, legW * 0.42, 0, 0, TAU));
  }
  if (L.dress === 'tee') for (const g of [G.ll, G.rl]) { // shorts over the thighs
    const mx = (g.h[0] + g.k[0]) / 2, my = (g.h[1] + g.k[1]) / 2;
    limb(c, [g.h, [mx, my + h * 0.02]], legW * 1.35, L.bottom, lw);
  }
  // torso / dress
  const tw = sw * 1.05;
  if (saree) {
    const hem = G.feetY - legW * 0.3;
    blob(c, L.bottom, lw, () => { c.moveTo(cx - tw, shY + h * 0.02); c.quadraticCurveTo(cx - tw * 1.05, hipY, cx - tw * 1.35, hem); c.lineTo(cx + tw * 1.35, hem); c.quadraticCurveTo(cx + tw * 1.05, hipY, cx + tw, shY + h * 0.02); c.closePath(); });
    // golden border + pleats
    c.strokeStyle = L.top2; c.lineWidth = lw * 2.2; c.beginPath(); c.moveTo(cx - tw * 1.3, hem - lw * 2); c.lineTo(cx + tw * 1.3, hem - lw * 2); c.stroke();
    c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = lw; for (const k of [-0.3, 0, 0.3]) { c.beginPath(); c.moveTo(cx + tw * k, hipY + h * 0.05); c.lineTo(cx + tw * k * 1.3, hem - lw * 3); c.stroke(); }
    // pallu over the left shoulder
    blob(c, L.top2, lw, () => { c.moveTo(cx + tw * 0.9, shY); c.lineTo(cx + tw * 0.2, shY); c.lineTo(cx - tw * 0.95, hipY + h * 0.03); c.lineTo(cx - tw * 0.55, hipY + h * 0.08); c.closePath(); });
  } else {
    const bot = kurta ? hipY + h * 0.17 : hipY + h * 0.02;
    blob(c, L.top, lw, () => { c.moveTo(cx - tw, shY + h * 0.01); c.quadraticCurveTo(cx, shY - h * 0.02, cx + tw, shY + h * 0.01); c.lineTo(cx + tw * (kurta ? 1.12 : 0.92), bot); c.quadraticCurveTo(cx, bot + h * 0.01, cx - tw * (kurta ? 1.12 : 0.92), bot); c.closePath(); });
    if (L.dress === 'shirt') { // collar + buttons
      c.strokeStyle = INK; c.lineWidth = lw * 0.8;
      c.beginPath(); c.moveTo(cx - tw * 0.35, shY); c.lineTo(cx, shY + h * 0.05); c.lineTo(cx + tw * 0.35, shY); c.stroke();
      c.fillStyle = L.top2; for (let i = 1; i < 4; i++) { c.beginPath(); c.arc(cx, shY + h * 0.05 + i * h * 0.05, lw * 0.9, 0, TAU); c.fill(); }
    } else if (kurta) { c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = lw * 0.8; c.beginPath(); c.moveTo(cx, shY + h * 0.01); c.lineTo(cx, shY + h * 0.12); c.stroke(); }
    else { c.fillStyle = L.top2; c.beginPath(); c.arc(cx, shY + h * 0.11, h * 0.035, 0, TAU); c.fill(); } // tee: a star patch
  }
  // arms
  const armW = h * 0.055;
  const sleeve = saree ? L.skin : L.top;
  for (const a of [G.la, G.ra]) {
    limb(c, [a.s, a.e], armW * (saree ? 0.95 : 1.12), sleeve, lw);
    limb(c, [a.e, a.h], armW * 0.95, L.dress === 'kurta' || L.dress === 'shirt' ? (L.dress === 'kurta' ? L.top : L.skin) : L.skin, lw);
    ball(c, a.h[0], a.h[1], armW * 0.62, L.skin, lw);
  }
  // neck + head
  limb(c, [[cx, shY + h * 0.01], [cx, headY + R * 0.7]], R * 0.5, L.skin, lw);
  c.save(); c.translate(cx, headY); c.rotate(d.pose.tilt + Math.sin(d.t * 1.3 + (d.seed ?? 0)) * 0.025);
  blob(c, L.skin, lw, () => c.ellipse(0, 0, R * 1.0, R * 0.98, 0, 0, TAU));
  ball(c, -R * 0.98, R * 0.08, R * 0.16, L.skin, lw); ball(c, R * 0.98, R * 0.08, R * 0.16, L.skin, lw);
  blob(c, L.skin, 0.01, () => c.ellipse(0, 0, R * 0.96, R * 0.94, 0, 0, TAU)); // cover the ear joins
  hair(c, d.who, R, L.hair, lw);
  face(c, d, R, lw);
  if (d.who === 'grandpa' || d.who === 'grandma') { // glasses
    c.strokeStyle = INK; c.lineWidth = lw * 0.8;
    for (const s of [-1, 1]) { c.beginPath(); c.arc(s * R * 0.36, -R * 0.02, R * 0.21, 0, TAU); c.stroke(); }
    c.beginPath(); c.moveTo(-R * 0.15, -R * 0.04); c.lineTo(R * 0.15, -R * 0.04); c.stroke();
  }
  if (d.who === 'mom' || d.who === 'grandma') { c.fillStyle = '#C8102E'; c.beginPath(); c.arc(0, -R * 0.42, R * 0.07, 0, TAU); c.fill(); } // bindi
  c.restore();
  c.restore();
}

function hair(c: CanvasRenderingContext2D, who: Who, R: number, col: string, lw: number) {
  c.save();
  if (who === 'dad' || who === 'child') {
    blob(c, col, lw, () => {
      c.moveTo(-R * 1.0, -R * 0.05);
      c.quadraticCurveTo(-R * 1.1, -R * 1.05, 0, -R * 1.12);
      c.quadraticCurveTo(R * 1.1, -R * 1.05, R * 1.0, -R * 0.05);
      // fringe: spiky tufts
      const n = who === 'child' ? 5 : 4;
      for (let i = n; i >= 0; i--) { const x = -R * 0.95 + (i / n) * R * 1.9; c.lineTo(x + R * 0.12, -R * (0.42 + (i % 2) * 0.12)); c.lineTo(x - R * 0.05, -R * 0.62); }
      c.closePath();
    });
    if (who === 'child') blob(c, col, lw, () => { c.moveTo(-R * 0.1, -R * 1.08); c.quadraticCurveTo(R * 0.1, -R * 1.5, R * 0.3, -R * 1.3); c.quadraticCurveTo(R * 0.1, -R * 1.2, R * 0.15, -R * 1.05); c.closePath(); });
  } else if (who === 'mom' || who === 'grandma') {
    blob(c, col, lw, () => { c.moveTo(-R * 1.0, R * 0.05); c.quadraticCurveTo(-R * 1.05, -R * 1.1, 0, -R * 1.08); c.quadraticCurveTo(R * 1.05, -R * 1.1, R * 1.0, R * 0.05); c.quadraticCurveTo(R * 0.6, -R * 0.65, 0, -R * 0.62); c.quadraticCurveTo(-R * 0.6, -R * 0.65, -R * 1.0, R * 0.05); c.closePath(); });
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = lw * 0.6; c.beginPath(); c.moveTo(0, -R * 1.06); c.lineTo(0, -R * 0.66); c.stroke(); // parting
    ball(c, R * 0.0, -R * 1.18, R * 0.3, col, lw); // bun on top
  } else { // grandpa: bald top, grey sides, moustache
    for (const s of [-1, 1]) blob(c, col, lw, () => c.ellipse(s * R * 0.86, -R * 0.2, R * 0.22, R * 0.38, 0, 0, TAU));
  }
  c.restore();
}

function face(c: CanvasRenderingContext2D, d: DrawPerson, R: number, lw: number) {
  const f = d.face, seed = d.seed ?? 0;
  const blinkT = (d.t + hash(seed) * 3) % 3.2, blink = blinkT < 0.12;
  const ey = R * 0.02, ex = R * 0.36, er = R * 0.095;
  c.fillStyle = INK; c.strokeStyle = INK; c.lineCap = 'round';
  // eyes
  for (const s of [-1, 1]) {
    if (blink || f === 'happy' || f === 'proud') { // closed / smiling eyes
      c.lineWidth = lw * 1.1; c.beginPath();
      if (blink) { c.moveTo(s * ex - er, ey); c.lineTo(s * ex + er, ey); }
      else c.arc(s * ex, ey + er * 0.6, er * 1.1, Math.PI * 1.15, Math.PI * 1.85);
      c.stroke();
    } else {
      const big = f === 'surprised' || f === 'scared' ? 1.35 : 1;
      c.beginPath(); c.ellipse(s * ex, ey, er * big, er * 1.15 * big, 0, 0, TAU); c.fill();
      c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(s * ex + er * 0.3, ey - er * 0.35, er * 0.32, 0, TAU); c.fill(); c.fillStyle = INK;
    }
  }
  // brows
  c.lineWidth = lw * 1.05;
  const innerUp: Record<Face, number> = { happy: 0.2, smile: 0.1, worried: 1, scared: 1.2, surprised: 0.4, calm: 0, sad: 1, proud: -0.3, think: 0 };
  const by = ey - R * (f === 'surprised' || f === 'scared' ? 0.36 : 0.28), u = innerUp[f];
  for (const s of [-1, 1]) {
    const raise = f === 'think' && s > 0 ? R * 0.08 : 0; // one brow up when thinking
    c.beginPath(); c.moveTo(s * ex - s * R * 0.14, by - u * R * 0.07 - raise); c.lineTo(s * ex + s * R * 0.14, by + u * R * 0.07 - raise); c.stroke();
  }
  // cheeks
  if (f === 'happy' || f === 'smile' || f === 'proud' || d.who === 'child') {
    c.fillStyle = 'rgba(232,110,110,0.35)'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * R * 0.55, R * 0.3, R * 0.14, R * 0.09, 0, 0, TAU); c.fill(); }
  }
  // grandpa moustache
  if (d.who === 'grandpa') { c.fillStyle = '#EDEBE6'; c.strokeStyle = INK; c.lineWidth = lw * 0.7; c.beginPath(); c.ellipse(-R * 0.15, R * 0.32, R * 0.2, R * 0.08, 0.2, 0, TAU); c.ellipse(R * 0.15, R * 0.32, R * 0.2, R * 0.08, -0.2, 0, TAU); c.fill(); c.stroke(); }
  // mouth
  const my = R * 0.45, talking = d.talk && Math.sin(d.t * 22 + seed) > -0.1;
  c.strokeStyle = INK; c.fillStyle = '#7A2E2E'; c.lineWidth = lw * 1.05;
  const open = (w: number, hh: number) => { c.beginPath(); c.ellipse(0, my, w, hh, 0, 0, TAU); c.fill(); c.stroke(); };
  if (talking) open(R * 0.13, R * (0.07 + 0.05 * Math.abs(Math.sin(d.t * 17 + seed))));
  else if (f === 'happy' || f === 'proud') { c.beginPath(); c.moveTo(-R * 0.22, my - R * 0.04); c.quadraticCurveTo(0, my + R * 0.3, R * 0.22, my - R * 0.04); c.closePath(); c.fill(); c.stroke(); }
  else if (f === 'smile' || f === 'calm') { c.beginPath(); c.arc(0, my - R * 0.12, R * (f === 'smile' ? 0.17 : 0.12), Math.PI * 0.2, Math.PI * 0.8); c.stroke(); }
  else if (f === 'surprised' || f === 'scared') open(R * 0.1, R * 0.13);
  else if (f === 'worried' || f === 'sad') { c.beginPath(); c.arc(0, my + R * 0.12, R * 0.14, Math.PI * 1.2, Math.PI * 1.8); c.stroke(); }
  else { c.beginPath(); c.moveTo(-R * 0.1, my); c.lineTo(R * 0.12, my - R * 0.03); c.stroke(); } // think
  // sweat drop when scared / worried
  if (f === 'scared' || f === 'worried') {
    const k = clamp(((d.t * 0.8 + hash(seed + 3)) % 1.6) / 1.6);
    c.fillStyle = '#7FC8F0'; c.strokeStyle = INK; c.lineWidth = lw * 0.6;
    const sx = R * 0.85, sy = -R * 0.35 + k * R * 0.4;
    c.beginPath(); c.moveTo(sx, sy - R * 0.16); c.quadraticCurveTo(sx + R * 0.1, sy, sx, sy + R * 0.05); c.quadraticCurveTo(sx - R * 0.1, sy, sx, sy - R * 0.16); c.fill(); c.stroke();
  }
}
