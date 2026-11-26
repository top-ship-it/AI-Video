// TEMPLATE cards: three stacked cards land on their cue words. Each card is a real photo, or a pen drawing
// (draw: "stair" | "window"); a stamp lands at the end.
// params: chapter, bg, cards: [{ label, photo?, draw?, at, px?, z? }] (3 cards), stamp, at: { stamp }
import type { Frame } from '../engine/scene';
import type { LineBatch } from '../engine/lines';
import { TgPlate, loadImg, photoCard, mkPath, penStroke, penHead, spark, stamp, wordAt, prog, ease, HEX, rgba, F, font, type Path } from './tg-kit';

const CX = 60, CW = 960, CH = 300, YS = [300, 640, 980];
type Card = { label: string; photo?: string; draw?: 'stair' | 'window'; at: string; px?: number; z?: number };
const DEFAULT_CARDS: Card[] = [
  { label: 'BALCONY', photo: 'tg/balcony.jpg', at: 'balcony' },
  { label: 'KHIDKI', photo: 'tg/residential.jpg', at: 'khidki', px: 0.3, z: 1.15 },
  { label: 'STAIRCASE', draw: 'stair', at: 'staircase' },
];

function stairPaths(y0: number): Path[] {
  const sx = CX + 360, sy = y0 + CH - 40, n = 7, sw = 72, sh = 22, rail = 88;
  const pts = [{ x: sx, y: sy }];
  for (let i = 0; i < n; i++) { pts.push({ x: sx + i * sw, y: sy - (i + 1) * sh }); pts.push({ x: sx + (i + 1) * sw, y: sy - (i + 1) * sh }); }
  const ps = [mkPath(pts), mkPath([{ x: sx, y: sy - rail }, { x: sx + n * sw, y: sy - n * sh - rail }])];
  for (let i = 0; i < n; i++) {
    const xx = sx + i * sw + sw / 2, yy = sy - (i + 1) * sh, yt = sy - rail - ((xx - sx) / (n * sw)) * n * sh;
    ps.push(mkPath([{ x: xx, y: yt }, { x: xx, y: yy }]));
  }
  return ps;
}
function windowPaths(y0: number): Path[] {
  const fx = CX + 420, fy = y0 + 30, fw = 440, fh = CH - 60;
  const ps = [mkPath([{ x: fx, y: fy }, { x: fx + fw, y: fy }, { x: fx + fw, y: fy + fh }, { x: fx, y: fy + fh }, { x: fx, y: fy }]),
    mkPath([{ x: fx + fw / 2, y: fy }, { x: fx + fw / 2, y: fy + fh }])];
  for (let i = 1; i < 10; i++) ps.push(mkPath([{ x: fx + (fw * i) / 10, y: fy }, { x: fx + (fw * i) / 10, y: fy + fh }]));
  return ps;
}

export default class TgCards extends TgPlate {
  cards: Card[] = [];
  imgs: (HTMLImageElement | null)[] = [];
  draws: (Path[] | null)[] = [];
  ts: number[] = [];
  tStamp = 1e9;

  override async setup() {
    this.chapter = this.p('chapter', '07 / HAR JAGAH');
    this.useBg({ src: 'tg/institution.jpg', dark: 0.88 });
    this.cards = this.p('cards', DEFAULT_CARDS).slice(0, 3);
    let from = this.ctx.start;
    for (const [i, k] of this.cards.entries()) {
      this.imgs.push(k.photo ? await loadImg(k.photo) : null);
      this.draws.push(k.draw === 'stair' ? stairPaths(YS[i]!) : k.draw === 'window' ? windowPaths(YS[i]!) : null);
      const t = wordAt(this.ctx.lyrics, k.at, from);
      this.ts.push(t); from = t + 0.01;
    }
    if (this.p('stamp', 'PERFECT FIT')) this.tStamp = this.at('stamp', 'perfect');
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    this.cards.forEach((k, i) => {
      const y = YS[i]!, t0 = this.ts[i]!, num = `0${i + 1}`;
      const img = this.imgs[i];
      if (img) { photoCard(c, img, CX, y, CW, CH, t, t0, { label: k.label, num, from: i % 2 ? 300 : -300, z: (k.z ?? 1.1) + 0.05 * f.p, px: k.px ?? 0 }); return; }
      const p = prog(t, t0 - 0.05, t0 + 0.35, ease.outBack);
      if (p <= 0) return;
      c.save(); c.globalAlpha = Math.min(1, p * 1.6);
      c.translate(0, (1 - p) * 140);
      c.fillStyle = HEX.bone; c.fillRect(CX - 8, y - 8, CW + 16, CH + 16);
      c.fillStyle = HEX.ink2; c.fillRect(CX, y, CW, CH);
      c.font = font(F.archivo(112, 900), 52); c.fillStyle = HEX.bone; c.textBaseline = 'middle'; c.fillText(k.label, CX + 28, y + CH - 44);
      c.font = font(F.mono(600), 22); c.fillStyle = HEX.signal; c.fillText(num, CX + 28, y + CH - 92);
      (this.draws[i] ?? []).forEach((s, j) => penStroke(c, s, prog(t, t0 + j * 0.06, t0 + j * 0.06 + 0.4), j < 2 ? HEX.bone : rgba('ember', 0.95), j < 2 ? 4 : 2.5));
      c.restore();
    });
    stamp(c, this.p('stamp', 'PERFECT FIT'), 760, 1250, t, this.tStamp, 46, HEX.signal, -0.04);
  }

  override drawGlow(lb: LineBatch, f: Frame) {
    this.draws.forEach((d, i) => { if (d) spark(lb, f.t, (tt) => penHead(d[0]!, tt, this.ts[i]!, this.ts[i]! + 0.4), 0.9, 22 + i); });
  }
}
