// TEMPLATE timeline: a vertical spine drawn by the pen; milestones (value + label) pop on their cue words.
// params: chapter, bg, title, milestones: [{ value, label, at }] (2–5), at: { title }
import type { Frame } from '../engine/scene';
import type { LineBatch } from '../engine/lines';
import { TgPlate, display, mono, mkPath, penStroke, spark, ringBurst, itemTimes, prog, ease, W, HEX, rgba, F, font, TAU, type Path } from './tg-kit';

type M = { value: string; label: string; at?: string };
const SX = 190, Y0 = 470, Y1 = 1250;

export default class TgTimeline extends TgPlate {
  ms: M[] = []; ts: number[] = []; ys: number[] = []; spine!: Path; tTitle = 0;

  override setup() {
    this.chapter = this.p('chapter', 'TIMELINE');
    this.useBg({ src: 'tg/sunset.jpg', dark: 0.86 });
    this.ms = this.p<M[]>('milestones', []).slice(0, 5);
    const n = Math.max(1, this.ms.length);
    this.ys = this.ms.map((_, i) => (n === 1 ? (Y0 + Y1) / 2 : Y0 + ((Y1 - Y0) * i) / (n - 1)));
    this.ts = itemTimes(this.ctx.lyrics, this.ms, this.ctx.start, this.ctx.end, this.ctx.start + 0.4);
    this.spine = mkPath([{ x: SX, y: Y0 - 40 }, { x: SX, y: Y1 + 20 }]);
    this.tTitle = this.ctx.params?.at?.title ? this.at('title', '') : this.ctx.start + 0.1;
  }
  spineFrac(t: number) {
    // the pen reaches milestone i at its cue time
    const n = this.ms.length, L = Y1 + 20 - (Y0 - 40);
    let y = Y0 - 40 + prog(t, this.ctx.start + 0.1, this.ts[0] ?? this.ctx.start + 0.5) * (this.ys[0]! - (Y0 - 40));
    for (let i = 1; i < n; i++) if (t > this.ts[i - 1]!) y = this.ys[i - 1]! + prog(t, this.ts[i - 1]!, this.ts[i]!, ease.inOutCubic) * (this.ys[i]! - this.ys[i - 1]!);
    if (n && t > this.ts[n - 1]!) y = this.ys[n - 1]! + prog(t, this.ts[n - 1]!, this.ts[n - 1]! + 0.5) * (Y1 + 20 - this.ys[n - 1]!);
    return (y - (Y0 - 40)) / L;
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    const title = this.p('title', '');
    if (title) display(c, title, W / 2, 330, 84, t, this.tTitle, { width: 112, maxW: W - 120 });
    c.strokeStyle = rgba('bone', 0.12); c.lineWidth = 4; c.beginPath(); c.moveTo(SX, Y0 - 40); c.lineTo(SX, Y1 + 20); c.stroke();
    penStroke(c, this.spine, this.spineFrac(t), HEX.signal, 5);
    this.ms.forEach((m, i) => {
      const y = this.ys[i]!, t0 = this.ts[i]!;
      const p = prog(t, t0, t0 + 0.35, ease.outBack);
      c.fillStyle = p > 0 ? HEX.signal : rgba('bone', 0.25); c.beginPath(); c.arc(SX, y, 16 + 8 * Math.min(1, p), 0, TAU); c.fill();
      if (p <= 0) return;
      ringBurst(c, SX, y, t, t0, 20, 120);
      c.save(); c.globalAlpha = Math.min(1, p * 1.5); c.translate((1 - p) * 80, 0);
      c.font = font(F.archivo(125, 900), 96); c.fillStyle = HEX.bone; c.textBaseline = 'middle'; c.fillText(m.value, SX + 60, y - 12);
      c.restore();
      mono(c, m.label.toUpperCase(), SX + 64 + (1 - p) * 80, y + 52, 22, rgba('signal', Math.min(1, p * 1.5)), 'left', 5);
    });
  }

  override drawGlow(lb: LineBatch, f: Frame) {
    const top = Y0 - 40, len = Y1 + 20 - top;
    spark(lb, f.t, (tt) => { const fr = this.spineFrac(tt); return fr > 0 && fr < 1 ? { x: SX, y: top + fr * len } : null; }, 1, 80);
  }
}
