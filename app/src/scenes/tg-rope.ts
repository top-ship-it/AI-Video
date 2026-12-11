// TEMPLATE rope: a hairline grows into an engraved 3D wire rope (6 strands) that rotates; a magnifier lens on a
// real photo links to it; a BIG label (+ sub), a dimension (+ arrows), a chip and a stamp land on their words.
// Any text left empty ("") is skipped.
// params: chapter, bg, photo, lens, big, bigSub, dim, chip, stamp,
//         at: { grow, big, bigSub, dim, chip, stamp }
import type * as THREE from 'three';
import type { Frame } from '../engine/scene';
import { Rope3D } from './tg-3d';
import { TgPlate, loadImg, cover, display, mono, chip, stamp, ringBurst, prog, ease, lerp, W, HEX, rgba, TAU } from './tg-kit';

const YC = 860, XA = 30, XB = W - 30;

/** Side view of a 6-strand wire rope: each strand's front half is one smooth diagonal band. */
export function wireRope(c: CanvasRenderingContext2D, R: number, phase: number, xa = XA, xb = XB, yc = YC) {
  if (R < 3) {
    c.save(); c.strokeStyle = HEX.bone; c.lineWidth = Math.max(1.5, R); c.beginPath(); c.moveTo(xa, yc); c.lineTo(xb, yc); c.stroke(); c.restore();
    return;
  }
  const freq = TAU / (R * 7.5), A = R * 0.62;
  const passes: { x0: number; pts: { x: number; y: number }[] }[] = [];
  for (let k = 0; k < 6; k++) {
    const base = phase + (k * TAU) / 6;
    const m0 = Math.floor((xa * freq + base) / TAU) - 1, m1 = Math.ceil((xb * freq + base) / TAU) + 1;
    for (let m = m0; m <= m1; m++) {
      const pts = [];
      for (let i = 0; i <= 16; i++) {
        const phi = -Math.PI / 2 + (i / 16) * Math.PI;
        pts.push({ x: (phi + TAU * m - base) / freq, y: yc + A * Math.sin(phi) });
      }
      if (pts[16]!.x < xa - R || pts[0]!.x > xb + R) continue;
      passes.push({ x0: pts[0]!.x, pts });
    }
  }
  passes.sort((a, b) => a.x0 - b.x0);
  c.save();
  c.beginPath(); c.rect(xa, yc - R * 1.2, xb - xa, R * 2.4); c.clip();
  c.fillStyle = 'rgb(12,12,13)'; c.fillRect(xa, yc - R * 0.86, xb - xa, R * 1.72);
  const g = c.createLinearGradient(0, yc - R, 0, yc + R);
  g.addColorStop(0, 'rgb(70,68,65)'); g.addColorStop(0.3, 'rgb(205,200,192)'); g.addColorStop(0.42, 'rgb(240,236,228)');
  g.addColorStop(0.7, 'rgb(150,146,140)'); g.addColorStop(1, 'rgb(45,44,42)');
  c.lineCap = 'round'; c.lineJoin = 'round';
  const path = (pts: { x: number; y: number }[], dy = 0) => { c.beginPath(); c.moveTo(pts[0]!.x, pts[0]!.y + dy); for (const p of pts) c.lineTo(p.x, p.y + dy); };
  for (const { pts } of passes) {
    c.strokeStyle = 'rgba(6,6,7,1)'; c.lineWidth = R * 0.5; path(pts); c.stroke();
    c.strokeStyle = g; c.lineWidth = R * 0.38; path(pts); c.stroke();
    c.strokeStyle = 'rgba(20,20,22,0.45)'; c.lineWidth = 1.3;
    for (const o of [-0.11, 0, 0.11]) { path(pts, o * R); c.stroke(); }
    c.strokeStyle = 'rgba(255,252,245,0.55)'; c.lineWidth = Math.max(1.5, R * 0.05); path(pts, -R * 0.1); c.stroke();
  }
  c.restore();
}

/** Close-up of a twisted steel cable, drawn (photo "none"): bright and dark strands on a dark field, slowly turning. */
function drawnCable(c: CanvasRenderingContext2D, cx: number, cy: number, r: number, p: number) {
  c.save();
  const g = c.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
  g.addColorStop(0, HEX.ink2 ?? '#17171B'); g.addColorStop(1, '#050506');
  c.fillStyle = g; c.fillRect(cx - r, cy - r, r * 2, r * 2);
  c.translate(cx, cy); c.rotate(-0.5);
  const band = r * 0.55, step = 26, off = (p * 260) % (step * 2);
  // cable body
  c.fillStyle = 'rgba(160,160,170,0.18)'; c.fillRect(-r * 1.5, -band / 2, r * 3, band);
  for (let x = -r * 1.6 - step * 2 + off; x < r * 1.6; x += step) {
    const lg = c.createLinearGradient(x, -band / 2, x + step, band / 2);
    lg.addColorStop(0, '#5A5A62'); lg.addColorStop(0.45, '#F2F2F5'); lg.addColorStop(0.6, '#B9B9C2'); lg.addColorStop(1, '#3A3A40');
    c.fillStyle = lg; c.beginPath();
    c.moveTo(x, -band / 2); c.lineTo(x + step * 0.8, -band / 2); c.lineTo(x + step * 0.8 + band * 0.55, band / 2); c.lineTo(x + band * 0.55, band / 2); c.closePath(); c.fill();
  }
  c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 3; c.strokeRect(-r * 1.5, -band / 2, r * 3, band);
  c.restore();
}

/** Dark lens background behind the 3D close-up. */
function lensField(c: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const g = c.createRadialGradient(cx, cy - r * 0.3, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#26262C'); g.addColorStop(1, '#050506');
  c.fillStyle = g; c.fillRect(cx - r, cy - r, r * 2, r * 2);
}

export default class TgRope extends TgPlate {
  photo: HTMLImageElement | null = null;
  t: Record<string, number> = {};
  /** Real 3D steel rope (params.rope3d: false = the old drawn one). */
  rope3d: Rope3D | null = null;
  r3 = { R: 0, enter: 0, lp: 0 };

  override draw3D(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, f: Frame) {
    const rp = this.rope3d;
    if (!rp) return;
    const { R, enter, lp } = this.r3;
    if (lp > 0 && !this.photo) // close-up in the magnifier: a thick rope across the lens, slowly rolling
      rp.render(renderer, out, { cx: 540, cy: 520, r: 70, phase: f.t * 0.9, angle: -0.5, yaw: 0.25, circle: [540, 520, Math.max(0, 190 * lp - 4)] });
    if (R >= 6) rp.render(renderer, out, { cx: W / 2, cy: YC, r: R, phase: f.t * 1.1, yaw: 0.06, span: XB - XA + 200, xRange: [XA, lerp(XA, XB, enter)] });
  }

  override async setup() {
    this.chapter = this.p('chapter', '03 / CABLE');
    this.useBg({ src: 'tg/residential.jpg', dark: 0.84 });
    if (this.p<boolean>('rope3d', true) !== false) this.rope3d = new Rope3D(30);
    const ph = this.p<string>('photo', 'tg/sunset.jpg');
    this.photo = ph === 'none' ? null : await loadImg(ph);
    const opt = (key: string, word: string, text: string) => (text ? this.at(key, word) : 1e9);
    this.t = {
      grow: this.at('grow', 'cable'),
      big: opt('big', 'ss', this.p('big', 'SS 316')),
      bigSub: opt('bigSub', 'stainless', this.p('bigSub', 'STAINLESS STEEL')),
      dim: opt('dim', 'do', this.p('dim', 'Ø 2.5 MM')),
      chip: opt('chip', 'marine', this.p('chip', 'MARINE GRADE')),
      stamp: opt('stamp', 'jung', this.p('stamp', 'NO RUST')),
    };
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t, T = this.t;
    const lp = prog(t, this.ctx.start + 0.1, this.ctx.start + 0.6, ease.outBack);
    const LX = 540, LYc = 520, LR = 190;
    if (lp > 0) {
      c.save();
      c.globalAlpha = Math.min(1, lp);
      c.beginPath(); c.arc(LX, LYc, LR * lp, 0, TAU); c.clip();
      if (this.photo) cover(c, this.photo, LX - LR, LYc - LR, LR * 2, LR * 2, 2.4 + 0.3 * f.p, 0.2, 0);
      else if (!this.rope3d) drawnCable(c, LX, LYc, LR, f.p);
      else lensField(c, LX, LYc, LR); // the close-up rope itself is 3D (draw3D)
      c.restore();
      c.save(); c.strokeStyle = HEX.bone; c.lineWidth = 6; c.beginPath(); c.arc(LX, LYc, LR * lp, 0, TAU); c.stroke();
      c.strokeStyle = rgba('signal', 0.9); c.lineWidth = 2; c.setLineDash([8, 10]); c.lineDashOffset = -t * 40;
      c.beginPath(); c.arc(LX, LYc, LR * lp + 18, 0, TAU); c.stroke();
      c.setLineDash([]); c.beginPath(); c.moveTo(LX, LYc + LR); c.lineTo(LX, YC - 90); c.stroke();
      c.restore();
      mono(c, this.p('lens', 'CLOSE-UP'), LX + LR + 10, LYc - LR + 20, 18, rgba('signal', lp), 'left');
    }
    const grow = prog(t, T.grow! - 0.2, T.grow! + 0.9, ease.inOutCubic);
    const R = lerp(1.5, 82, grow);
    const enter = prog(t, this.ctx.start, this.ctx.start + 0.7, ease.outCubic);
    if (!this.rope3d || R < 6) wireRope(c, R, t * 1.1, XA, lerp(XA, XB, enter));
    this.r3 = { R, enter, lp };
    display(c, this.p('big', 'SS 316'), 300, 1040, 130, t, T.big!, { hero: true, width: 112, color: HEX.signal, s0: 1.3, maxW: 520 });
    ringBurst(c, 300, 1040, t, T.big!, 40, 300);
    if (t > T.bigSub!) mono(c, this.p('bigSub', 'STAINLESS STEEL'), 300, 1120, 24, rgba('bone', prog(t, T.bigSub!, T.bigSub! + 0.3)), 'center', 6);
    const a2 = prog(t, T.dim! - 0.1, T.dim! + 0.3);
    if (a2 > 0) {
      const x = 900;
      c.save(); c.strokeStyle = rgba('signal', a2); c.fillStyle = rgba('signal', a2); c.lineWidth = 2;
      c.beginPath(); c.moveTo(x - 30, YC - R); c.lineTo(x + 30, YC - R); c.moveTo(x - 30, YC + R); c.lineTo(x + 30, YC + R);
      c.moveTo(x, YC - R - 60); c.lineTo(x, YC - R); c.moveTo(x, YC + R); c.lineTo(x, YC + R + 60); c.stroke();
      for (const [y, d] of [[YC - R, 1], [YC + R, -1]] as const) { c.beginPath(); c.moveTo(x, y); c.lineTo(x - 9, y - 16 * d); c.lineTo(x + 9, y - 16 * d); c.fill(); }
      c.restore();
    }
    display(c, this.p('dim', 'Ø 2.5 MM'), 800, 1040, 84, t, T.dim!, { width: 100, maxW: 420 });
    chip(c, this.p('chip', 'MARINE GRADE'), 70, 1210, t, T.chip!, HEX.bone);
    stamp(c, this.p('stamp', 'NO RUST'), 780, 1215, t, T.stamp!, 46, HEX.signal, 0.05);
    const s = (t >= T.stamp! ? Math.max(0, 1 - (t - T.stamp!) / 0.2) : 0) + (t >= T.big! ? Math.max(0, 1 - (t - T.big!) / 0.2) : 0);
    return { shake: [s * 6, s * -4] as [number, number], flash: s * 0.06 };
  }
}
