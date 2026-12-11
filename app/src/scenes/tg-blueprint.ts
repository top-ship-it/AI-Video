// TEMPLATE blueprint: the plotter pen draws an opening in elevation (slabs, jambs, rail); when it finishes,
// a real photo X-rays in underneath; a TITLE and a chip land on their words.
// params: chapter, bg, photo, title, chip, label, at: { title, chip }
import type { Frame } from '../engine/scene';
import type { LineBatch } from '../engine/lines';
import { TgPlate, loadImg, cover, mkPath, penStroke, penHead, display, mono, chip, spark, prog, ease, W, HEX, rgba, type Path } from './tg-kit';

const X0 = 150, X1 = 930, Y0 = 480, Y1 = 1150;
export const BALCONY = { X0, X1, Y0, Y1 };

export function balconyPaths(): Path[] {
  return [
    mkPath([{ x: X0 - 50, y: Y0 - 34 }, { x: X1 + 50, y: Y0 - 34 }, { x: X1 + 50, y: Y0 }, { x: X0 - 50, y: Y0 }, { x: X0 - 50, y: Y0 - 34 }]),
    mkPath([{ x: X0, y: Y0 }, { x: X0, y: Y1 }]),
    mkPath([{ x: X1, y: Y0 }, { x: X1, y: Y1 }]),
    mkPath([{ x: X0 - 50, y: Y1 }, { x: X1 + 50, y: Y1 }, { x: X1 + 50, y: Y1 + 36 }, { x: X0 - 50, y: Y1 + 36 }, { x: X0 - 50, y: Y1 }]),
    mkPath([{ x: X0, y: Y1 - 260 }, { x: X1, y: Y1 - 260 }]),
  ];
}

export function drawBalcony(c: CanvasRenderingContext2D, paths: Path[], t: number, t0: number, t1: number, color: string = HEX.bone) {
  const n = paths.length;
  paths.forEach((p, i) => {
    const a = t0 + ((t1 - t0) * i) / n, b = t0 + ((t1 - t0) * (i + 1)) / n;
    penStroke(c, p, prog(t, a, b, ease.inOutCubic), color, 3);
  });
  const pr = prog(t, t1 - 0.3, t1 + 0.4);
  c.save(); c.strokeStyle = rgba('bone', 0.4 * pr); c.lineWidth = 2;
  for (let x = X0 + 45; x < X1; x += 90) { c.beginPath(); c.moveTo(x, Y1 - 260); c.lineTo(x, Y1); c.stroke(); }
  c.restore();
}

export function balconyHead(paths: Path[], t: number, t0: number, t1: number) {
  const n = paths.length;
  for (let i = 0; i < n; i++) {
    const a = t0 + ((t1 - t0) * i) / n, b = t0 + ((t1 - t0) * (i + 1)) / n;
    const h = penHead(paths[i]!, t, a, b);
    if (h) return h;
  }
  return null;
}

/** Real photo revealed inside the drawn opening (X-ray), alpha a. */
export function xray(c: CanvasRenderingContext2D, img: HTMLImageElement | null, a: number, z = 1.1) {
  if (a <= 0 || !img) return; // photo "none" (motion-graphics-only reels): the drawing stays on its own
  c.save(); c.globalAlpha = a;
  cover(c, img, X0, Y0, X1 - X0, Y1 - Y0, z);
  c.fillStyle = 'rgba(10,10,11,0.25)'; c.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
  c.restore();
}

export default class TgBlueprint extends TgPlate {
  paths = balconyPaths();
  photo: HTMLImageElement | null = null;
  t0 = 0; t1 = 0; tTitle = 0; tChip = 0;

  override async setup() {
    this.chapter = this.p('chapter', '02 / ENGINEERING');
    this.useBg({ src: 'tg/facade.jpg', dark: 0.86 });
    const ph = this.p<string>('photo', 'tg/balcony.jpg');
    this.photo = ph === 'none' ? null : await loadImg(ph);
    this.t0 = this.ctx.start + 0.1;
    this.tTitle = this.at('title', 'invisible');
    this.tChip = this.at('chip', 'engineering');
    this.t1 = Math.max(this.t0 + 1.2, this.tTitle + 0.3);
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    xray(c, this.photo, prog(t, this.t1, this.t1 + 0.6) * 0.9, 1.15 - 0.05 * f.p);
    drawBalcony(c, this.paths, t, this.t0, this.t1);
    const d = prog(t, this.t1 - 0.4, this.t1 + 0.2);
    if (d > 0) {
      c.save(); c.strokeStyle = rgba('signal', d); c.lineWidth = 2;
      c.beginPath(); c.moveTo(X0, 1225); c.lineTo(X0 + (X1 - X0) * d, 1225); c.stroke();
      c.beginPath(); c.moveTo(X0, 1210); c.lineTo(X0, 1240); c.moveTo(X1, 1210); c.lineTo(X1, 1240); c.stroke();
      c.restore();
      mono(c, this.p('label', 'BALCONY OPENING · ELEVATION'), W / 2, 1260, 20, rgba('signal', d), 'center');
    }
    display(c, this.p('title', 'INVISIBLE GRILL'), W / 2, 330, 110, t, this.tTitle, { width: 112, s0: 1.15, maxW: W - 120 });
    const ch = this.p('chip', 'KA ENGINEERING');
    if (ch) chip(c, ch, W / 2 - 150, 400, t, this.tChip);
  }

  override drawGlow(lb: LineBatch, f: Frame) {
    spark(lb, f.t, (tt) => balconyHead(this.paths, tt, this.t0, this.t1), 1.1, 2);
  }
}
