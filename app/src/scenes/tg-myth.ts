// TEMPLATE myth: a MYTH card shows a common belief; on `busted` a red strike-through + stamp slam it; on `fact`
// the myth slides up and dims while a FACT card with a tick takes the stage.
// params: chapter, bg, myth, fact, mythLabel, factLabel, bustedStamp, at: { myth, busted, fact }
import type { Frame } from '../engine/scene';
import { TgPlate, stamp, wrap, ringBurst, prog, ease, W, HEX, rgba, F, font, TAU } from './tg-kit';

export default class TgMyth extends TgPlate {
  tMyth = 0; tBust = 0; tFact = 0;

  override setup() {
    this.chapter = this.p('chapter', 'MYTH vs FACT');
    this.useBg({ src: 'tg/residential.jpg', dark: 0.86 });
    this.tMyth = this.ctx.params?.at?.myth ? this.at('myth', '') : this.ctx.start + 0.2;
    this.tBust = this.at('busted', 'nahi');
    this.tFact = this.ctx.params?.at?.fact ? this.at('fact', '') : this.tBust + 0.8;
  }

  card(c: CanvasRenderingContext2D, label: string, text: string, y: number, color: string, alpha: number, scale: number) {
    c.save(); c.globalAlpha = alpha; c.translate(W / 2, y); c.scale(scale, scale);
    c.font = font(F.archivo(100, 800), 64);
    const lines = wrap(c, text, W - 220), lh = 76, h = lines.length * lh + 120;
    c.fillStyle = rgba('ink2', 0.92); c.beginPath(); c.roundRect(-(W - 140) / 2, -h / 2, W - 140, h, 30); c.fill();
    c.strokeStyle = color; c.lineWidth = 4; c.stroke();
    c.font = font(F.mono(700), 24); c.fillStyle = color; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(label, -(W - 140) / 2 + 36, -h / 2 + 42);
    c.font = font(F.archivo(100, 800), 64); c.fillStyle = HEX.bone; c.textAlign = 'center';
    lines.forEach((l, i) => c.fillText(l, 0, -h / 2 + 100 + i * lh + 6));
    c.restore();
    return { h, lines: lines.length };
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    const ap = prog(t, this.tMyth - 0.1, this.tMyth + 0.35, ease.outBack);
    const up = prog(t, this.tFact - 0.1, this.tFact + 0.45, ease.inOutCubic);
    const my = 720 - 290 * up;
    if (ap > 0) {
      const { h } = this.card(c, this.p('mythLabel', 'MYTH'), this.p('myth', 'Patli cable kamzor hoti hai'), my, '#F87171', Math.min(1, ap * 1.5) * (1 - 0.55 * up), (0.85 + 0.15 * ap) * (1 - 0.15 * up));
      const s = prog(t, this.tBust, this.tBust + 0.25, ease.outCubic);
      if (s > 0) {
        c.save(); c.strokeStyle = '#F87171'; c.lineWidth = 12; c.lineCap = 'round'; c.globalAlpha = 1 - 0.5 * up;
        const x0 = 120, x1 = W - 120, yy = my + 10;
        c.beginPath(); c.moveTo(x0, yy - h * 0.2); c.lineTo(lerpN(x0, x1, s), yy - h * 0.2 + (h * 0.4) * s); c.stroke(); c.restore();
      }
      if (up < 0.6) stamp(c, this.p('bustedStamp', 'GALAT!'), W / 2 + 230, my - 150, t, this.tBust + 0.1, 54, '#F87171', 0.12);
    }
    const fp = prog(t, this.tFact, this.tFact + 0.4, ease.outBack);
    if (fp > 0) {
      const { h } = this.card(c, this.p('factLabel', 'FACT'), this.p('fact', 'Har line 430+ kgf jhel leti hai'), 980, HEX.signal, Math.min(1, fp * 1.5), 0.8 + 0.2 * fp);
      c.save(); c.translate(W - 150, 980 - h / 2); c.scale(fp, fp);
      c.fillStyle = '#34D399'; c.beginPath(); c.arc(0, 0, 40, 0, TAU); c.fill();
      c.strokeStyle = '#04130D'; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.moveTo(-15, 2); c.lineTo(-3, 14); c.lineTo(17, -12); c.stroke(); c.restore();
      ringBurst(c, W / 2, 980, t, this.tFact, 60, 520);
    }
    const hit = t >= this.tBust && t - this.tBust < 0.3 ? 1 - (t - this.tBust) / 0.3 : 0;
    return { shake: [hit * 12, hit * -8] as [number, number] };
  }
}
const lerpN = (a: number, b: number, t: number) => a + (b - a) * t;
