// TEMPLATE seal: the pen draws a seal ring over a photo; a giant number/word slams into it with a ring burst and a
// rotating dashed rim; a serif line follows.
// params: chapter, bg, kicker, big, sub, at: { big, sub }
import type { Frame } from '../engine/scene';
import type { LineBatch } from '../engine/lines';
import { TgPlate, mkPath, penStroke, penHead, spark, display, mono, ringBurst, prog, ease, W, HEX, rgba, F, font, TAU } from './tg-kit';

const CX = W / 2, CY = 760, R = 330;
const ring = mkPath(Array.from({ length: 121 }, (_, i) => ({ x: CX + Math.cos(-Math.PI / 2 + (i / 120) * TAU) * R, y: CY + Math.sin(-Math.PI / 2 + (i / 120) * TAU) * R })));

export default class TgSeal extends TgPlate {
  t0 = 0; tBig = 0; tSub = 1e9;

  override setup() {
    this.chapter = this.p('chapter', '09 / WARRANTY');
    this.useBg({ src: 'tg/sunset.jpg', dark: 0.8 });
    this.t0 = this.ctx.start + 0.1;
    this.tBig = this.at('big', 'saat');
    if (this.p('sub', 'saal ki warranty')) this.tSub = this.at('sub', 'warranty');
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    c.fillStyle = 'rgba(10,10,11,0.55)'; c.beginPath(); c.arc(CX, CY, R, 0, TAU); c.fill();
    penStroke(c, ring, prog(t, this.t0, this.tBig - 0.05, ease.inOutCubic), HEX.bone, 5);
    if (t > this.tBig) {
      c.save(); c.translate(CX, CY); c.rotate(t * 0.4); c.strokeStyle = rgba('signal', 0.85); c.lineWidth = 3; c.setLineDash([10, 14]);
      c.beginPath(); c.arc(0, 0, R + 30, 0, TAU); c.stroke(); c.restore();
      c.save(); c.strokeStyle = rgba('bone', 0.5); c.lineWidth = 2;
      for (let k = 0; k < 60; k++) { const a = (k / 60) * TAU; c.beginPath(); c.moveTo(CX + Math.cos(a) * (R - 16), CY + Math.sin(a) * (R - 16)); c.lineTo(CX + Math.cos(a) * (R - (k % 5 ? 28 : 40)), CY + Math.sin(a) * (R - (k % 5 ? 28 : 40))); c.stroke(); }
      c.restore();
    }
    mono(c, this.p('kicker', 'SAATH MEIN MILTI HAI'), CX, 360, 26, rgba('bone', prog(t, this.t0, this.t0 + 0.4)), 'center', 8);
    const big = this.p('big', '7');
    display(c, big, CX, CY + 20, big.length <= 2 ? 440 : big.length <= 4 ? 240 : 150, t, this.tBig, { hero: true, width: 125, color: HEX.signal, s0: 1.7, dur: 0.25, maxW: R * 1.7 });
    ringBurst(c, CX, CY, t, this.tBig, R, R + 260);
    const p = prog(t, this.tSub - 0.6, this.tSub, ease.outCubic);
    if (p > 0) {
      c.save(); c.globalAlpha = p; c.font = font(F.serif(600, true), 90); c.fillStyle = HEX.bone; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.shadowColor = 'rgba(0,0,0,0.7)'; c.shadowBlur = 20;
      c.fillText(this.p('sub', 'saal ki warranty'), CX, CY + R + 110); c.restore();
    }
    const hit = t >= this.tBig ? Math.max(0, 1 - (t - this.tBig) / 0.3) : 0;
    return { flash: hit * 0.1, shake: [hit * 12, hit * -8] as [number, number], bloom: 0.75 };
  }

  override drawGlow(lb: LineBatch, f: Frame) {
    spark(lb, f.t, (tt) => penHead(ring, tt, this.t0, this.tBig - 0.05), 1.2, 40);
  }
}
