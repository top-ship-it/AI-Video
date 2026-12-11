// TEMPLATE lines: the drawn opening is back; the pen fills it with n vertical cables one by one, a dimension label
// appears, the lines flash hot on the `hot` word, then a real photo X-rays in and a stamp lands.
// params: chapter, bg, photo, n, dimLabel, chip, stamp, at: { end, dim, hot, stamp }
import type { Frame } from '../engine/scene';
import type { LineBatch } from '../engine/lines';
import { TgPlate, loadImg, mkPath, penStroke, penHead, spark, hotLine, mono, chip, stamp, prog, ease, HEX, rgba, type Path } from './tg-kit';
import { BALCONY, balconyPaths, drawBalcony, xray } from './tg-blueprint';

const { X0, X1, Y0, Y1 } = BALCONY;

export default class TgLines extends TgPlate {
  paths = balconyPaths();
  XS: number[] = [];
  lines: Path[] = [];
  photo: HTMLImageElement | null = null;
  t0 = 0; t1 = 0; tDim = 1e9; tHot = 1e9; tStamp = 1e9;

  override async setup() {
    this.chapter = this.p('chapter', '05 / SPACING + TENSION');
    this.useBg({ src: 'tg/commercial.jpg', dark: 0.86 });
    const ph = this.p<string>('photo', 'tg/sunset.jpg');
    this.photo = ph === 'none' ? null : await loadImg(ph);
    const n = this.p('n', 9);
    this.XS = Array.from({ length: n }, (_, i) => X0 + ((X1 - X0) * (i + 1)) / (n + 1));
    this.lines = this.XS.map((x) => mkPath([{ x, y: Y0 }, { x, y: Y1 }]));
    this.t0 = this.ctx.start + 0.15;
    this.t1 = Math.max(this.t0 + 1.5, this.at('end', 'jaata'));
    if (this.p('dimLabel', 'SAHI DOORI · EQUAL SPACING')) this.tDim = this.at('dim', 'doori');
    if (this.p('chip', 'POORI TENSION')) this.tHot = this.at('hot', 'tension');
    if (this.p('stamp', 'BACHCHE SAFE')) this.tStamp = this.at('stamp', 'safe');
  }
  win(i: number): [number, number] {
    const n = this.lines.length, d = (this.t1 - this.t0) / n;
    return [this.t0 + i * d, this.t0 + i * d + Math.min(0.5, d * 1.6)];
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    const xrayAt = this.tStamp < 1e8 ? this.tStamp : this.ctx.end - 0.8;
    xray(c, this.photo, prog(t, xrayAt - 0.6, xrayAt) * 0.95, 1.12);
    drawBalcony(c, this.paths, 1e9, 0, 1, rgba('bone', 0.6));
    const hot = t >= this.tHot ? Math.max(0, 1 - (t - this.tHot) / 1.2) : 0;
    this.lines.forEach((p, i) => {
      const [a, b] = this.win(i);
      penStroke(c, p, prog(t, a, b, ease.inOutCubic), hot > 0.05 ? HEX.ember : HEX.bone, 3);
    });
    const d = prog(t, this.tDim - 0.1, this.tDim + 0.3);
    if (d > 0) {
      const mid = Math.floor(this.XS.length / 2) - 1;
      const xa = this.XS[mid]!, xb = this.XS[mid + 1]!, y = Y0 + 150;
      c.fillStyle = rgba('ink', 0.92 * d); c.fillRect((xa + xb) / 2 - 200, y - 60, 400, 42);
      mono(c, this.p('dimLabel', 'SAHI DOORI · EQUAL SPACING'), (xa + xb) / 2, y - 39, 20, rgba('signal', d), 'center');
      c.save(); c.strokeStyle = rgba('signal', d); c.fillStyle = rgba('signal', d); c.lineWidth = 2;
      c.beginPath(); c.moveTo(xa, y); c.lineTo(xb, y); c.stroke();
      for (const [x, s] of [[xa, 1], [xb, -1]] as const) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + 14 * s, y - 7); c.lineTo(x + 14 * s, y + 7); c.fill(); }
      c.restore();
    }
    chip(c, this.p('chip', 'POORI TENSION'), 1010, 380, t, this.tHot, HEX.ember, 'right');
    stamp(c, this.p('stamp', 'BACHCHE SAFE'), 540, 1255, t, this.tStamp, 48, HEX.signal, -0.03);
    return { bloom: 0.6 + hot * 0.4 };
  }

  override drawGlow(lb: LineBatch, f: Frame) {
    const t = f.t;
    this.lines.forEach((p, i) => {
      const [a, b] = this.win(i);
      spark(lb, t, (tt) => penHead(p, tt, a, b), 0.9, 10 + i);
    });
    const hot = t >= this.tHot ? Math.max(0, 1 - (t - this.tHot) / 1.2) : 0;
    for (const x of this.XS) hotLine(lb, x, Y0, x, Y1, hot);
  }
}
