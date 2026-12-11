// Drawn settings for the cartoon story scene: flat warm backgrounds in the same style as _people.ts.
// Sets: balcony (looking out through the balcony opening), living (room with a window), building (tower outside),
// city (skyline from a terrace), kitchen. Time: day | sunset | night. Grill on the balcony / window: none | iron |
// invisible (thin steel cables that glint). All drawn in panel space (0..w, 0..h), a pure function of time.
import { TAU } from '../engine/util';

export type SetName = 'balcony' | 'living' | 'building' | 'city' | 'kitchen';
export type Time = 'day' | 'sunset' | 'night';
export type Grill = 'none' | 'iron' | 'invisible';
export const SETS: SetName[] = ['balcony', 'living', 'building', 'city', 'kitchen'];
const INK = '#2B2118';

const PAL: Record<Time, { sky: string[]; city: string; city2: string; wall: string; wall2: string; floor: string; light: string; win: string }> = {
  day: { sky: ['#8FCBE6', '#CFE9F0', '#F3EEDC'], city: '#9DB2BE', city2: '#B9C8CF', wall: '#EAD9BE', wall2: '#D9C3A2', floor: '#B88A5E', light: 'rgba(255,240,200,0.10)', win: '#DDEAF0' },
  sunset: { sky: ['#6C4A86', '#E8835A', '#F7C978'], city: '#5E4258', city2: '#86596A', wall: '#E2BE96', wall2: '#C99C73', floor: '#9C6B48', light: 'rgba(255,170,90,0.16)', win: '#F7C873' },
  night: { sky: ['#121B36', '#24305A', '#3B4677'], city: '#0F1528', city2: '#1D2542', wall: '#5B4E66', wall2: '#463B53', floor: '#4A3A3A', light: 'rgba(120,140,255,0.08)', win: '#F7C873' },
};

const hash = (n: number) => { const s = Math.sin(n * 91.7) * 43758.5453; return s - Math.floor(s); };
function outlineRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, lw = 4) {
  c.fillStyle = fill; c.fillRect(x, y, w, h); c.strokeStyle = INK; c.lineWidth = lw; c.strokeRect(x, y, w, h);
}

function sky(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, time: Time, t: number) {
  const P = PAL[time], g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, P.sky[0]!); g.addColorStop(0.6, P.sky[1]!); g.addColorStop(1, P.sky[2]!);
  c.fillStyle = g; c.fillRect(x, y, w, h);
  if (time === 'night') {
    for (let i = 0; i < 40; i++) { const sx = x + hash(i) * w, sy = y + hash(i + 50) * h * 0.6, tw = 0.5 + 0.5 * Math.sin(t * 2 + i); c.fillStyle = `rgba(255,255,230,${0.3 + 0.6 * tw})`; c.fillRect(sx, sy, 2.5, 2.5); }
    c.fillStyle = '#F4EBC8'; c.beginPath(); c.arc(x + w * 0.78, y + h * 0.2, Math.min(w, h) * 0.07, 0, TAU); c.fill();
  } else {
    const sx = x + w * (time === 'sunset' ? 0.3 : 0.75), sy = y + h * (time === 'sunset' ? 0.72 : 0.2), r = Math.min(w, h) * (time === 'sunset' ? 0.11 : 0.07);
    const sg = c.createRadialGradient(sx, sy, 0, sx, sy, r * 3); sg.addColorStop(0, time === 'sunset' ? 'rgba(255,220,140,0.9)' : 'rgba(255,250,220,0.9)'); sg.addColorStop(1, 'rgba(255,220,140,0)');
    c.fillStyle = sg; c.fillRect(x, y, w, h);
    c.fillStyle = time === 'sunset' ? '#FFD27A' : '#FFF6D8'; c.beginPath(); c.arc(sx, sy, r, 0, TAU); c.fill();
    // drifting clouds
    c.fillStyle = time === 'sunset' ? 'rgba(255,200,170,0.55)' : 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 3; i++) { const cx = x + ((hash(i + 9) * w + t * (8 + i * 4)) % (w + 300)) - 150, cy = y + h * (0.15 + 0.12 * i); for (let k = 0; k < 3; k++) { c.beginPath(); c.ellipse(cx + k * 50, cy - (k === 1 ? 14 : 0), 60, 24, 0, 0, TAU); c.fill(); } }
  }
}

function skyline(c: CanvasRenderingContext2D, x: number, w: number, base: number, time: Time, scale = 1, seed = 1) {
  const P = PAL[time];
  for (const [col, hs, off] of [[P.city2, 0.7, 13], [P.city, 1, 0]] as [string, number, number][]) {
    let bx = x - 20;
    let i = 0;
    while (bx < x + w + 20) {
      const bw = (60 + hash(i + seed + off) * 90) * scale, bh = (120 + hash(i * 3 + seed + off) * 260) * scale * hs;
      c.fillStyle = col; c.fillRect(bx, base - bh, bw, bh);
      if (time !== 'day' || hs === 1) { // windows
        c.fillStyle = time === 'day' ? 'rgba(255,255,255,0.25)' : P.win;
        for (let wy = base - bh + 14 * scale; wy < base - 10; wy += 22 * scale) for (let wx = bx + 10 * scale; wx < bx + bw - 12 * scale; wx += 18 * scale) if (hash(wx * 0.37 + wy * 0.11) > (time === 'night' ? 0.55 : 0.7)) c.fillRect(wx, wy, 7 * scale, 10 * scale);
      }
      bx += bw + 6 * scale; i++;
    }
  }
}

function plant(c: CanvasRenderingContext2D, x: number, y: number, s: number, t: number) {
  const sway = Math.sin(t * 1.4 + x) * 0.05;
  c.save(); c.translate(x, y);
  c.fillStyle = '#B5603B'; c.strokeStyle = INK; c.lineWidth = 3.5;
  c.beginPath(); c.moveTo(-s * 0.35, -s * 0.45); c.lineTo(s * 0.35, -s * 0.45); c.lineTo(s * 0.27, 0); c.lineTo(-s * 0.27, 0); c.closePath(); c.fill(); c.stroke();
  c.rotate(sway);
  for (const [a, l] of [[-0.6, 0.9], [0, 1.1], [0.6, 0.9], [-0.3, 1.0], [0.3, 1.0]] as [number, number][]) {
    c.save(); c.translate(0, -s * 0.45); c.rotate(a); c.fillStyle = '#4F8A4B';
    c.beginPath(); c.ellipse(0, -s * 0.45 * l, s * 0.13, s * 0.45 * l, 0, 0, TAU); c.fill(); c.stroke(); c.restore();
  }
  c.restore();
}

/** Grill across an opening (x0..x1, y0..y1). */
export function drawGrill(c: CanvasRenderingContext2D, g: Grill, x0: number, y0: number, x1: number, y1: number, t: number) {
  if (g === 'iron') {
    c.fillStyle = 'rgba(20,16,14,0.28)'; c.fillRect(x0, y0, x1 - x0, y1 - y0);
    c.strokeStyle = '#2E2723'; c.lineWidth = 12;
    for (let x = x0; x <= x1 + 1; x += 70) { c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke(); }
    for (const k of [0.02, 0.35, 0.68, 0.98]) { c.beginPath(); c.moveTo(x0, y0 + (y1 - y0) * k); c.lineTo(x1, y0 + (y1 - y0) * k); c.stroke(); }
    c.lineWidth = 6; // decorative curls (the "cage")
    for (let x = x0 + 35; x < x1; x += 70) for (const k of [0.18, 0.52, 0.84]) { c.beginPath(); c.arc(x, y0 + (y1 - y0) * k, 18, 0, TAU); c.stroke(); }
    c.fillStyle = 'rgba(150,70,30,0.55)'; for (let i = 0; i < 18; i++) { c.beginPath(); c.arc(x0 + hash(i) * (x1 - x0), y0 + hash(i + 7) * (y1 - y0), 4 + hash(i + 3) * 5, 0, TAU); c.fill(); } // rust
  } else if (g === 'invisible') {
    const n = Math.round((x1 - x0) / 52);
    const sweep = x0 - 200 + ((t * 420) % ((x1 - x0) + 900)); // one soft shine passes across the cables now and then (not falling streaks)
    for (let i = 1; i < n; i++) {
      const x = x0 + (i * (x1 - x0)) / n;
      c.fillStyle = 'rgba(60,66,72,0.35)'; c.fillRect(x - 2, y0, 4, y1 - y0);        // a thin shadow edge so the cable reads as steel
      c.fillStyle = 'rgba(232,238,243,0.92)'; c.fillRect(x - 1.2, y0, 2.4, y1 - y0); // the cable
      const k = Math.max(0, 1 - Math.abs(x - sweep) / 160);
      if (k > 0) { c.fillStyle = `rgba(255,255,255,${0.9 * k})`; c.fillRect(x - 2, y0, 4, y1 - y0); }
      c.fillStyle = '#9AA1A8'; c.strokeStyle = INK; c.lineWidth = 2;               // anchor caps
      for (const yy of [y0 + 4, y1 - 6]) { c.beginPath(); c.arc(x, yy, 5, 0, TAU); c.fill(); c.stroke(); }
    }
    c.fillStyle = '#B8BEC4'; c.strokeStyle = INK; c.lineWidth = 3; c.fillRect(x0, y0 - 8, x1 - x0, 12); c.strokeRect(x0, y0 - 8, x1 - x0, 12); // top track
  }
}

export function drawSet(c: CanvasRenderingContext2D, set: SetName, time: Time, grill: Grill, w: number, h: number, t: number) {
  const P = PAL[time];
  if (set === 'balcony') {
    const oy0 = 0, oy1 = h * 0.74; // the opening: sky + city through it
    sky(c, 0, oy0, w, oy1, time, t);
    skyline(c, 0, w, oy1, time, 1, 3);
    // side walls + ceiling (we stand inside the balcony)
    c.fillStyle = P.wall2; c.beginPath(); c.moveTo(0, 0); c.lineTo(110, 60); c.lineTo(110, h * 0.78); c.lineTo(0, h); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(w, 0); c.lineTo(w - 110, 60); c.lineTo(w - 110, h * 0.78); c.lineTo(w, h); c.closePath(); c.fill();
    c.fillStyle = P.wall; c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); c.lineTo(w - 110, 60); c.lineTo(110, 60); c.closePath(); c.fill();
    c.strokeStyle = INK; c.lineWidth = 4; c.strokeRect(110, 60, w - 220, h * 0.78 - 60);
    // floor tiles
    c.fillStyle = P.floor; c.beginPath(); c.moveTo(110, h * 0.78); c.lineTo(w - 110, h * 0.78); c.lineTo(w, h); c.lineTo(0, h); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 2; for (let i = 0; i <= 8; i++) { const x = 110 + (i / 8) * (w - 220); c.beginPath(); c.moveTo(x, h * 0.78); c.lineTo(w / 2 + (x - w / 2) * 1.35, h); c.stroke(); }
    // low parapet wall
    outlineRect(c, 110, h * 0.62, w - 220, h * 0.16, P.wall, 4);
    drawGrill(c, grill, 112, 62, w - 112, h * 0.62, t);
    plant(c, 170, h * 0.86, 120, t); plant(c, w - 180, h * 0.88, 100, t);
  } else if (set === 'living' || set === 'kitchen') {
    c.fillStyle = P.wall; c.fillRect(0, 0, w, h);
    c.fillStyle = P.floor; c.fillRect(0, h * 0.76, w, h * 0.24);
    c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.moveTo(0, h * 0.76); c.lineTo(w, h * 0.76); c.stroke();
    // window with city
    const wx = set === 'living' ? w * 0.08 : w * 0.55, wy = h * 0.1, ww = w * 0.38, wh = h * 0.42;
    c.save(); c.beginPath(); c.rect(wx, wy, ww, wh); c.clip(); sky(c, wx, wy, ww, wh, time, t); skyline(c, wx, ww, wy + wh, time, 0.6, 7); c.restore();
    drawGrill(c, grill, wx, wy, wx + ww, wy + wh, t);
    c.strokeStyle = INK; c.lineWidth = 8; c.strokeRect(wx, wy, ww, wh); c.lineWidth = 5; c.beginPath(); c.moveTo(wx + ww / 2, wy); c.lineTo(wx + ww / 2, wy + wh); c.stroke();
    if (set === 'living') {
      // sofa
      c.fillStyle = '#7C5A8C'; c.strokeStyle = INK; c.lineWidth = 4;
      c.beginPath(); c.roundRect(w * 0.52, h * 0.5, w * 0.42, h * 0.2, 18); c.fill(); c.stroke();
      c.beginPath(); c.roundRect(w * 0.5, h * 0.6, w * 0.46, h * 0.16, 14); c.fill(); c.stroke();
      // lamp + frame
      outlineRect(c, w * 0.66, h * 0.16, w * 0.14, h * 0.15, '#C9A46A'); c.fillStyle = '#8FB3A5'; c.fillRect(w * 0.68, h * 0.18, w * 0.1, h * 0.11);
      plant(c, w * 0.47, h * 0.8, 110, t);
    } else {
      outlineRect(c, 0, h * 0.5, w * 0.5, h * 0.26, '#A87A52'); outlineRect(c, 0, h * 0.47, w * 0.52, h * 0.04, '#D8CFC2');
      c.fillStyle = '#3B3B3B'; c.fillRect(w * 0.12, h * 0.44, w * 0.12, h * 0.03); // stove
    }
    const lg = c.createRadialGradient(w * 0.7, h * 0.2, 0, w * 0.7, h * 0.2, w * 0.8); lg.addColorStop(0, P.light); lg.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = lg; c.fillRect(0, 0, w, h);
  } else if (set === 'building') {
    sky(c, 0, 0, w, h, time, t);
    skyline(c, 0, w, h * 0.92, time, 0.8, 11);
    const bx = w * 0.3, bw = w * 0.4, top = h * 0.05;
    outlineRect(c, bx, top, bw, h - top, P.wall, 5);
    const floors = 12, fh = (h * 0.95 - top) / floors;
    for (let f = 0; f < floors; f++) for (let k = 0; k < 2; k++) {
      const x = bx + 20 + k * (bw / 2), y = top + 12 + f * fh;
      outlineRect(c, x, y, bw / 2 - 40, fh - 22, time === 'day' ? '#BFD6E0' : hash(f * 3 + k) > 0.4 ? P.win : '#2A2F45', 3);
      c.fillStyle = P.wall2; c.fillRect(x - 6, y + fh - 26, bw / 2 - 28, 8); // balcony slab
    }
    c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(bx + bw * 0.75, top, bw * 0.25, h - top);
  } else { // city terrace
    sky(c, 0, 0, w, h, time, t);
    skyline(c, 0, w, h * 0.78, time, 1.2, 5);
    c.fillStyle = P.wall2; c.fillRect(0, h * 0.78, w, h * 0.22);
    outlineRect(c, 0, h * 0.74, w, h * 0.05, P.wall, 4);
  }
}

// ------------------------------------------------------------------ props
export type PropName = 'phone' | 'kite' | 'ball' | 'tea' | 'pigeon' | 'money' | 'bag' | 'toy' | 'laptop';
export const PROPS: PropName[] = ['phone', 'kite', 'ball', 'tea', 'pigeon', 'money', 'bag', 'toy', 'laptop'];

export function drawProp(c: CanvasRenderingContext2D, p: PropName, x: number, y: number, s: number, t: number) {
  c.save(); c.translate(x, y); c.strokeStyle = INK; c.lineWidth = Math.max(2.5, s * 0.05); c.lineJoin = 'round';
  const fillStroke = (col: string) => { c.fillStyle = col; c.fill(); c.stroke(); };
  if (p === 'phone') { c.beginPath(); c.roundRect(-s * 0.22, -s * 0.4, s * 0.44, s * 0.8, s * 0.06); fillStroke('#2C2C34'); c.fillStyle = '#7FD1E8'; c.fillRect(-s * 0.17, -s * 0.32, s * 0.34, s * 0.6); }
  else if (p === 'kite') { c.rotate(Math.sin(t * 2) * 0.15); c.beginPath(); c.moveTo(0, -s * 0.5); c.lineTo(s * 0.35, 0); c.lineTo(0, s * 0.5); c.lineTo(-s * 0.35, 0); c.closePath(); fillStroke('#E94F37'); c.beginPath(); c.moveTo(0, -s * 0.5); c.lineTo(0, s * 0.5); c.moveTo(-s * 0.35, 0); c.lineTo(s * 0.35, 0); c.stroke(); c.beginPath(); c.moveTo(0, s * 0.5); c.quadraticCurveTo(s * 0.2, s * 0.8, -s * 0.1, s * 1.0); c.stroke(); }
  else if (p === 'ball') { c.translate(0, -Math.abs(Math.sin(t * 5)) * s * 0.6); c.beginPath(); c.arc(0, 0, s * 0.3, 0, TAU); fillStroke('#E94F37'); c.beginPath(); c.arc(0, 0, s * 0.3, -0.6, 0.6); c.stroke(); }
  else if (p === 'tea') { c.beginPath(); c.roundRect(-s * 0.22, -s * 0.25, s * 0.44, s * 0.45, s * 0.06); fillStroke('#F1EDE4'); c.beginPath(); c.arc(s * 0.26, -s * 0.03, s * 0.1, -1.4, 1.4); c.stroke(); c.strokeStyle = 'rgba(255,255,255,0.7)'; for (const k of [-0.08, 0.08]) { c.beginPath(); c.moveTo(s * k, -s * 0.3); c.quadraticCurveTo(s * (k + 0.08), -s * (0.45 + 0.05 * Math.sin(t * 3)), s * k, -s * 0.6); c.stroke(); } }
  else if (p === 'pigeon') { const f = Math.sin(t * 12) * 0.5; c.beginPath(); c.ellipse(0, 0, s * 0.35, s * 0.2, 0, 0, TAU); fillStroke('#8D94A3'); c.beginPath(); c.arc(s * 0.32, -s * 0.15, s * 0.13, 0, TAU); fillStroke('#8D94A3'); c.fillStyle = INK; c.beginPath(); c.arc(s * 0.36, -s * 0.17, s * 0.03, 0, TAU); c.fill(); c.fillStyle = '#E8A33D'; c.beginPath(); c.moveTo(s * 0.44, -s * 0.15); c.lineTo(s * 0.55, -s * 0.12); c.lineTo(s * 0.44, -s * 0.1); c.fill(); c.save(); c.rotate(-0.4 - f); c.beginPath(); c.ellipse(-s * 0.05, -s * 0.18, s * 0.28, s * 0.1, -0.3, 0, TAU); fillStroke('#A3AAB8'); c.restore(); }
  else if (p === 'money') { for (let i = 0; i < 3; i++) { c.beginPath(); c.rect(-s * 0.35, -s * 0.12 - i * s * 0.1, s * 0.7, s * 0.22); fillStroke('#7CB36A'); } c.fillStyle = INK; c.font = `bold ${s * 0.18}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('₹', 0, -s * 0.21); }
  else if (p === 'bag') { c.beginPath(); c.roundRect(-s * 0.35, -s * 0.2, s * 0.7, s * 0.45, s * 0.05); fillStroke('#6B4A32'); c.beginPath(); c.moveTo(-s * 0.12, -s * 0.2); c.lineTo(-s * 0.12, -s * 0.32); c.lineTo(s * 0.12, -s * 0.32); c.lineTo(s * 0.12, -s * 0.2); c.stroke(); }
  else if (p === 'toy') { c.beginPath(); c.roundRect(-s * 0.3, -s * 0.15, s * 0.6, s * 0.25, s * 0.05); fillStroke('#3D6FB6'); for (const k of [-0.18, 0.18]) { c.beginPath(); c.arc(s * k, s * 0.12, s * 0.08, 0, TAU); fillStroke('#2B2118'); } }
  else if (p === 'laptop') { c.beginPath(); c.rect(-s * 0.35, -s * 0.4, s * 0.7, s * 0.42); fillStroke('#3A3F4B'); c.fillStyle = '#9FD3E8'; c.fillRect(-s * 0.3, -s * 0.35, s * 0.6, s * 0.32); c.beginPath(); c.moveTo(-s * 0.45, s * 0.02); c.lineTo(s * 0.45, s * 0.02); c.lineTo(s * 0.38, s * 0.1); c.lineTo(-s * 0.38, s * 0.1); c.closePath(); fillStroke('#5A606C'); }
  c.restore();
}
