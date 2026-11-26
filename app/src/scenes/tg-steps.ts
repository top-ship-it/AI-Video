// TEMPLATE steps: a title, then three stacked steps land on their cue words; each has a photo thumbnail or an
// animated measuring tape (tape: true); a spark runs the connector; the active step glows.
// params: chapter, bg, title, steps: [{ n, a, b, sub, at, thumb?, tape? }] (3), at: { title }
import type { Frame } from '../engine/scene';
import type { LineBatch } from '../engine/lines';
import { TgPlate, loadImg, cover, mkPath, penStroke, penHead, spark, display, wordAt, prog, ease, W, HEX, rgba, F, font } from './tg-kit';

const BX = 70, BW = 940, BH = 240, BYS = [420, 720, 1020];
type Step = { n: string; a: string; b: string; sub: string; at: string; thumb?: string; tape?: boolean };
const DEFAULT_STEPS: Step[] = [
  { n: '01', a: 'FREE', b: 'SITE VISIT', sub: 'Ghar aakar dekhte hain', at: 'free', thumb: 'tg/villa.jpg' },
  { n: '02', a: 'SAHI', b: 'MEASUREMENT', sub: 'Har opening ka naap', at: 'measurement', tape: true },
  { n: '03', a: 'EXPERT', b: 'INSTALLATION', sub: 'Trained team, clean fit', at: 'expert', thumb: 'tg/balcony.jpg' },
];
const conns = [0, 1].map((i) => mkPath([{ x: W / 2, y: BYS[i]! + BH }, { x: W / 2, y: BYS[i + 1]! }]));

export default class TgSteps extends TgPlate {
  steps: Step[] = [];
  thumbs: (HTMLImageElement | null)[] = [];
  ts: number[] = [];
  tTitle = 0;

  override async setup() {
    this.chapter = this.p('chapter', '08 / PROCESS');
    this.useBg({ src: 'tg/hospital.jpg', dark: 0.86 });
    this.steps = this.p('steps', DEFAULT_STEPS).slice(0, 3);
    this.tTitle = this.p('title', 'PROCESS SIMPLE HAI') ? this.at('title', 'process') : 1e9;
    let from = this.ctx.start;
    for (const s of this.steps) {
      this.thumbs.push(s.thumb ? await loadImg(s.thumb) : null);
      const t = wordAt(this.ctx.lyrics, s.at, from);
      this.ts.push(t); from = t + 0.01;
    }
  }
  active(t: number) { let k = -1; this.ts.forEach((x, i) => { if (t >= x) k = i; }); return k; }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    display(c, this.p('title', 'PROCESS SIMPLE HAI'), W / 2, 335, 84, t, this.tTitle, { width: 112, maxW: W - 120 });
    this.steps.forEach((s, i) => {
      const t0 = this.ts[i]!, y = BYS[i]!;
      const p = prog(t, t0 - 0.05, t0 + 0.3, ease.outBack);
      if (p <= 0) return;
      const on = i === this.active(t);
      c.save();
      c.globalAlpha = Math.min(1, p * 1.5);
      c.translate((1 - p) * (i % 2 ? 300 : -300), 0);
      c.fillStyle = 'rgba(21,21,23,0.92)'; c.fillRect(BX, y, BW, BH);
      c.strokeStyle = on ? HEX.signal : rgba('bone', 0.6); c.lineWidth = on ? 4 : 2; c.strokeRect(BX, y, BW, BH);
      c.textAlign = 'left'; c.textBaseline = 'middle';
      c.font = font(F.mono(600), 28); c.fillStyle = HEX.signal; c.fillText(s.n, BX + 34, y + 46);
      c.font = font(F.archivo(112, 900), 62); c.fillStyle = HEX.bone; c.fillText(s.a, BX + 34, y + 110);
      c.font = font(F.archivo(100, 700), 40); c.fillText(s.b, BX + 34, y + 165);
      c.font = font(F.mono(400), 20); c.fillStyle = HEX.ash; c.fillText(s.sub, BX + 34, y + 210);
      const tx = BX + BW - 340, tw = 310, th = BH - 40;
      const img = this.thumbs[i];
      if (img) { c.fillStyle = HEX.bone; c.fillRect(tx - 4, y + 16, tw + 8, th + 8); cover(c, img, tx, y + 20, tw, th, 1.2 + 0.1 * f.p); }
      else if (s.tape) {
        const m = prog(t, t0, t0 + 1.2, ease.outCubic);
        c.fillStyle = '#E8B23A'; c.fillRect(tx, y + 95, tw * m, 50);
        c.strokeStyle = HEX.ink; c.lineWidth = 2; c.fillStyle = HEX.ink; c.font = font(F.mono(600), 16);
        for (let k = 0; k * 20 < tw * m; k++) { const xx = tx + k * 20; c.beginPath(); c.moveTo(xx, y + 95); c.lineTo(xx, y + 95 + (k % 5 === 0 ? 24 : 12)); c.stroke(); if (k % 5 === 0 && k) c.fillText(String(k * 2), xx + 3, y + 132); }
        c.fillStyle = HEX.graphite; c.fillRect(tx - 30, y + 80, 40, 80);
        c.font = font(F.mono(600), 22); c.fillStyle = HEX.signal; c.fillText(`${(m * 2.4).toFixed(2)} M`, tx + 90, y + 60);
      }
      c.restore();
    });
    conns.forEach((p, i) => { if (this.ts[i + 1] !== undefined) penStroke(c, p, prog(t, this.ts[i + 1]! - 0.45, this.ts[i + 1]! - 0.05, ease.inOutCubic), HEX.signal, 4); });
  }

  override drawGlow(lb: LineBatch, f: Frame) {
    conns.forEach((p, i) => { const t1 = this.ts[i + 1]; if (t1 !== undefined) spark(lb, f.t, (tt) => penHead(p, tt, t1 - 0.45, t1 - 0.05), 1, 30 + i); });
  }
}
