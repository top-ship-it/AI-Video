// TEMPLATE checklist: a title, then up to 6 items; each box gets a pen-drawn tick on its cue word and the text
// slides in; a progress bar fills as items are checked.
// params: chapter, bg, title, items: [{ text, at }], at: { title }
import type { Frame } from '../engine/scene';
import type { LineBatch } from '../engine/lines';
import { TgPlate, display, mkPath, penStroke, penHead, spark, itemTimes, prog, ease, W, HEX, rgba, F, font, type Path } from './tg-kit';

type Item = { text: string; at?: string };

export default class TgChecklist extends TgPlate {
  items: Item[] = []; ts: number[] = []; ticks: Path[] = []; tTitle = 0; y0 = 0; step = 0;

  override setup() {
    this.chapter = this.p('chapter', 'CHECKLIST');
    this.useBg({ src: 'tg/balcony.jpg', dark: 0.86 });
    this.items = this.p<Item[]>('items', []).slice(0, 6);
    this.ts = itemTimes(this.ctx.lyrics, this.items, this.ctx.start, this.ctx.end, this.ctx.start + 0.4);
    this.tTitle = this.ctx.params?.at?.title ? this.at('title', '') : this.ctx.start + 0.1;
    const n = Math.max(1, this.items.length);
    this.step = Math.min(150, 760 / n);
    this.y0 = 470 + (760 - this.step * n) / 2;
    this.ticks = this.items.map((_, i) => { const y = this.y0 + i * this.step; return mkPath([{ x: 104, y: y + 2 }, { x: 122, y: y + 22 }, { x: 156, y: y - 22 }]); });
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    display(c, this.p('title', 'CHECKLIST'), W / 2, 340, 92, t, this.tTitle, { width: 112, maxW: W - 120 });
    let done = 0;
    this.items.forEach((it, i) => {
      const y = this.y0 + i * this.step, t0 = this.ts[i]!;
      const appear = prog(f.lt, 0.15 + i * 0.07, 0.45 + i * 0.07, ease.outCubic);
      if (appear <= 0) return;
      const on = t >= t0; if (on) done++;
      c.save(); c.globalAlpha = appear;
      c.fillStyle = on ? rgba('signal', 0.14) : rgba('ink', 0.55); c.beginPath(); c.roundRect(70, y - this.step / 2 + 8, W - 140, this.step - 16, 20); c.fill();
      c.strokeStyle = on ? HEX.signal : rgba('bone', 0.5); c.lineWidth = 4; c.beginPath(); c.roundRect(96, y - 30, 60, 60, 12); c.stroke();
      c.font = font(F.archivo(100, on ? 800 : 600), 50); c.fillStyle = on ? HEX.bone : rgba('bone', 0.55); c.textBaseline = 'middle';
      const dx = (1 - prog(t, t0, t0 + 0.3, ease.outCubic)) * 0;
      c.fillText(it.text, 190 + dx, y + 2);
      c.restore();
      penStroke(c, this.ticks[i]!, prog(t, t0, t0 + 0.25, ease.outCubic), HEX.signal, 7);
    });
    const pr = this.items.length ? done / this.items.length : 0;
    c.fillStyle = rgba('bone', 0.15); c.fillRect(70, 1265, W - 140, 10);
    c.fillStyle = HEX.signal; c.fillRect(70, 1265, (W - 140) * pr, 10);
  }

  override drawGlow(lb: LineBatch, f: Frame) {
    this.ticks.forEach((p, i) => spark(lb, f.t, (tt) => penHead(p, tt, this.ts[i]!, this.ts[i]! + 0.25), 0.8, 60 + i));
  }
}
