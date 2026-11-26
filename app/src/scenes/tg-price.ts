// TEMPLATE price: a big price tag swings in on its string at the `price` cue (damped pendulum), ring bursts,
// then up to 3 chips land on their cue words.
// params: chapter, bg, kicker, price ("₹150"), unit ("/ SQ FT"), note, chips: [{ text, at }], at: { price }
import type { Frame } from '../engine/scene';
import { TgPlate, chip, mono, ringBurst, itemTimes, prog, ease, W, HEX, rgba, F, font, TAU } from './tg-kit';

type Chip = { text: string; at?: string };
const AX = W / 2, AY = 300; // string anchor

export default class TgPrice extends TgPlate {
  tPrice = 0; chips: Chip[] = []; ts: number[] = [];

  override setup() {
    this.chapter = this.p('chapter', 'PRICE');
    this.useBg({ src: 'tg/villa.jpg', dark: 0.86 });
    this.tPrice = this.at('price', 'sau');
    this.chips = this.p<Chip[]>('chips', []).slice(0, 3);
    this.ts = itemTimes(this.ctx.lyrics, this.chips, this.tPrice, this.ctx.end, this.tPrice + 0.3);
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    const k = this.p('kicker', 'EK HI RATE, SABKE LIYE');
    if (k) mono(c, k, W / 2, 300, 26, rgba('bone', prog(f.lt, 0.1, 0.5)), 'center', 8);
    const p = prog(t, this.tPrice - 0.35, this.tPrice, ease.outCubic);
    if (p > 0) {
      const dt = Math.max(0, t - this.tPrice);
      const ang = (1 - p) * -0.9 + Math.sin(dt * 7) * Math.exp(-dt * 2.2) * 0.22;
      const len = 260;
      c.save(); c.translate(AX, AY + 40); c.rotate(ang);
      c.strokeStyle = rgba('bone', 0.7); c.lineWidth = 3; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, len); c.stroke();
      // tag body
      const tw = 700, th = 440, ty = len;
      c.fillStyle = HEX.signal; c.beginPath();
      c.moveTo(-tw / 2 + 90, ty); c.lineTo(tw / 2 - 90, ty); c.lineTo(tw / 2, ty + 90); c.lineTo(tw / 2, ty + th); c.lineTo(-tw / 2, ty + th); c.lineTo(-tw / 2, ty + 90); c.closePath(); c.fill();
      c.fillStyle = HEX.ink; c.beginPath(); c.arc(0, ty + 52, 18, 0, TAU); c.fill();
      c.strokeStyle = rgba('ink', 0.35); c.lineWidth = 3; c.setLineDash([10, 10]); c.strokeRect(-tw / 2 + 24, ty + 110, tw - 48, th - 134); c.setLineDash([]);
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = HEX.ink;
      let size = 200; c.font = font(F.archivo(112, 900), size);
      const price = this.p('price', '₹150'); const pw = c.measureText(price).width; if (pw > tw - 80) { size = Math.floor((size * (tw - 80)) / pw); c.font = font(F.archivo(112, 900), size); }
      c.fillText(price, 0, ty + 245);
      c.font = font(F.mono(700), 34); c.fillText(this.p('unit', '/ SQ FT'), 0, ty + 370);
      c.restore();
      ringBurst(c, AX, AY + 40 + len + 240, t, this.tPrice, 80, 560);
    }
    const note = this.p('note', '');
    if (note && t > this.tPrice + 0.4) mono(c, note, W / 2, 1100, 24, rgba('bone', prog(t, this.tPrice + 0.4, this.tPrice + 0.8)), 'center', 4);
    this.chips.forEach((ch, i) => chip(c, ch.text, 80 + (i % 2) * 470, 1180 + Math.floor(i / 2) * 70, t, this.ts[i]!, i === 0 ? HEX.signal : HEX.bone));
    const hit = t >= this.tPrice && t - this.tPrice < 0.3 ? 1 - (t - this.tPrice) / 0.3 : 0;
    return { shake: [hit * 10, hit * -6] as [number, number], bloom: 0.7 };
  }
}
