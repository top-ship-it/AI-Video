// TEMPLATE statement: kinetic typography. Up to 4 big lines slam in on their cue words over a photo; accent lines
// get a sliding underline. Good for hooks, punchlines and "the point" of a reel.
// params: chapter, bg, kicker, align ('center' | 'left'), lines: [{ text, at, accent? }], at: { kicker }
import type { Frame } from '../engine/scene';
import { TgPlate, display, chip, ringBurst, itemTimes, prog, ease, W, HEX, F, font } from './tg-kit';

type Line = { text: string; at?: string; accent?: boolean };

export default class TgStatement extends TgPlate {
  lines: Line[] = [];
  ts: number[] = [];
  tKicker = 1e9;

  override setup() {
    this.chapter = this.p('chapter', '');
    this.useBg({ src: 'tg/view.jpg', dark: 0.78 });
    this.lines = this.p<Line[]>('lines', [{ text: 'SAFETY', at: 'safety', accent: true }]).slice(0, 4);
    this.ts = itemTimes(this.ctx.lyrics, this.lines, this.ctx.start, this.ctx.end);
    this.tKicker = this.p('kicker', '') ? this.ctx.start + 0.15 : 1e9;
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t, n = this.lines.length;
    const left = this.p<string>('align', 'center') === 'left';
    const size = n <= 2 ? 190 : n === 3 ? 160 : 135, step = size * 1.08;
    const y0 = 790 - ((n - 1) * step) / 2;
    const x = left ? 80 : W / 2;
    const k = this.p('kicker', '');
    if (k) chip(c, k, left ? 80 : W / 2 - 160, y0 - size * 0.95, t, this.tKicker, HEX.signal);
    // one hero line in 3D: the accent line, else the first
    const hero = Math.max(0, this.lines.findIndex((l) => l.accent));
    this.lines.forEach((l, i) => {
      const y = y0 + i * step, t0 = this.ts[i]!;
      display(c, l.text, x, y, size, t, t0, { hero: hero === i, width: 125, color: l.accent ? HEX.signal : HEX.bone, align: left ? 'left' : 'center', s0: 1.35, dur: 0.28, maxW: W - 140 });
      if (l.accent) {
        const u = prog(t, t0 + 0.15, t0 + 0.5, ease.outCubic);
        if (u > 0) {
          c.save(); c.font = font(F.archivo(125, 900), size);
          const tw = Math.min(W - 140, c.measureText(l.text).width);
          c.fillStyle = HEX.signal; c.fillRect(left ? x : x - tw / 2, y + size * 0.5, tw * u, 10); c.restore();
        }
        ringBurst(c, x + (left ? 200 : 0), y, t, t0, 30, 420);
      }
    });
    const last = Math.max(...this.ts.filter((v) => v < 1e8));
    const hit = this.ts.some((v, i) => this.lines[i]!.accent && t >= v && t - v < 0.25) ? 1 : 0;
    return { shake: [hit * 6, hit * -4] as [number, number], bloom: 0.7, zoom: 1 + 0.02 * prog(t, last, this.ctx.end) };
  }
}
