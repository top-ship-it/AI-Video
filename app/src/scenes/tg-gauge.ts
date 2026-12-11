// TEMPLATE gauge: a cable holds a weight; a big dial counts from 0 to `value` while the number is spoken,
// slams on the `slam` word (value+), the cable glows hot, rings burst.
// params: chapter, bg, value, max, unit, weightUnit, plus ("+" after the slam), chip, slam, showWeight,
//         at: { chip, count0, count1, slam }
import type { Frame } from '../engine/scene';
import type { LineBatch } from '../engine/lines';
import { TgPlate, display, mono, chip, ringBurst, hotLine, prog, ease, lerp, HEX, rgba, F, font, TAU, W } from './tg-kit';

const CX = 640, CY = 640, GR = 290, A0 = (-215 * Math.PI) / 180, A1 = (35 * Math.PI) / 180;
const KX = 175, KTOP = 330;

export default class TgGauge extends TgPlate {
  V = 430; VMAX = 500;
  tChip = 1e9; tN0 = 0; tN1 = 0; tSlam = 1e9;

  override setup() {
    this.chapter = this.p('chapter', '04 / LOAD TEST');
    this.useBg({ src: 'tg/facade.jpg', dark: 0.84, px0: 0.4, px1: -0.2 });
    this.V = this.p('value', 430);
    this.VMAX = this.p('max', Math.ceil((this.V * 1.16) / 100) * 100);
    if (this.p('chip', 'LOAD TEST · 1 LINE')) this.tChip = this.at('chip', 'test');
    this.tN0 = this.at('count0', 'chaar');
    this.tN1 = this.at('count1', 'kilo');
    if (this.p('slam', 'ZYADA!')) this.tSlam = this.at('slam', 'zyada');
  }
  angle(v: number) { return lerp(A0, A1, v / this.VMAX); }
  value(t: number) { return this.V * prog(t, this.tN0, this.tN1, ease.outCubic); }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    const v = this.value(t), V = this.V, VMAX = this.VMAX;
    if (this.p('showWeight', true)) {
      const yW = 760 + 22 * (v / V);
      c.save(); c.strokeStyle = HEX.bone; c.lineWidth = 4; c.beginPath(); c.moveTo(KX, KTOP); c.lineTo(KX, yW); c.stroke();
      c.fillStyle = HEX.graphite; c.fillRect(KX - 80, KTOP - 18, 160, 18);
      const bw = 210, bh = 160;
      c.fillStyle = HEX.ink2; c.fillRect(KX - bw / 2, yW, bw, bh);
      c.strokeStyle = HEX.bone; c.lineWidth = 3; c.strokeRect(KX - bw / 2, yW, bw, bh);
      c.beginPath(); c.rect(KX - bw / 2, yW, bw, bh); c.clip();
      c.strokeStyle = rgba('graphite', 0.6); c.lineWidth = 1.5;
      for (let x = -bh; x < bw; x += 14) { c.beginPath(); c.moveTo(KX - bw / 2 + x, yW + bh); c.lineTo(KX - bw / 2 + x + bh, yW); c.stroke(); }
      c.restore();
      c.save(); c.font = font(F.archivo(100, 900), 40); c.fillStyle = HEX.bone; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(`${Math.round(v)} ${this.p('weightUnit', 'KG')}`, KX, yW + bh / 2); c.restore();
    }
    chip(c, this.p('chip', 'LOAD TEST · 1 LINE'), 70, 300, t, this.tChip);

    const ga = prog(t, this.ctx.start, this.ctx.start + 0.6, ease.outBack);
    c.save(); c.globalAlpha = Math.min(1, ga);
    if (!this.p('showWeight', true)) c.translate(W / 2 - CX, 0); // no weight column: the dial sits in the middle
    c.translate(CX, CY); c.scale(0.7 + 0.3 * ga, 0.7 + 0.3 * ga); c.translate(-CX, -CY);
    c.fillStyle = 'rgba(10,10,11,0.7)'; c.beginPath(); c.arc(CX, CY, GR + 20, 0, TAU); c.fill();
    c.strokeStyle = HEX.bone; c.lineWidth = 3; c.beginPath(); c.arc(CX, CY, GR, A0, A1); c.stroke();
    c.strokeStyle = HEX.signal; c.lineWidth = 12; c.beginPath(); c.arc(CX, CY, GR - 14, this.angle(VMAX * 0.8), A1); c.stroke();
    c.strokeStyle = rgba('ember', 0.9); c.lineWidth = 6; c.beginPath(); c.arc(CX, CY, GR + 8, A0, this.angle(v)); c.stroke();
    c.font = font(F.mono(500), 22); c.fillStyle = HEX.ash; c.textAlign = 'center'; c.textBaseline = 'middle';
    const step = VMAX / 20, big = VMAX / 5;
    for (let k = 0; k <= VMAX + 1e-6; k += step) {
      const a = this.angle(k), isBig = Math.abs(k / big - Math.round(k / big)) < 1e-6;
      c.strokeStyle = isBig ? HEX.bone : HEX.graphite; c.lineWidth = isBig ? 3 : 1.5;
      c.beginPath(); c.moveTo(CX + Math.cos(a) * (GR - 30), CY + Math.sin(a) * (GR - 30)); c.lineTo(CX + Math.cos(a) * (GR - (isBig ? 62 : 46)), CY + Math.sin(a) * (GR - (isBig ? 62 : 46))); c.stroke();
      if (isBig) c.fillText(String(Math.round(k)), CX + Math.cos(a) * (GR - 98), CY + Math.sin(a) * (GR - 98));
    }
    const wob = t > this.tSlam ? Math.sin((t - this.tSlam) * 30) * Math.exp(-(t - this.tSlam) * 5) * (VMAX / 60) : 0;
    const na = this.angle(v + wob);
    c.strokeStyle = HEX.signal; c.lineWidth = 7; c.lineCap = 'round';
    c.beginPath(); c.moveTo(CX - Math.cos(na) * 34, CY - Math.sin(na) * 34); c.lineTo(CX + Math.cos(na) * (GR - 44), CY + Math.sin(na) * (GR - 44)); c.stroke();
    c.fillStyle = HEX.bone; c.beginPath(); c.arc(CX, CY, 18, 0, TAU); c.fill();
    c.restore();
    ringBurst(c, this.p('showWeight', true) ? CX : W / 2, CY, t, this.tSlam, 60, 520);
    if (t > this.tN0 - 0.1) {
      c.save(); c.font = font(F.archivo(112, 900), 190); c.fillStyle = HEX.bone; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 24;
      c.fillText(`${Math.round(v)}${t >= this.tSlam ? this.p('plus', '+') : ''}`, W / 2, 1060); c.restore();
      mono(c, this.p('unit', 'KGF PER LINE'), W / 2, 1165, 28, rgba('signal', 1), 'center', 10);
    }
    display(c, this.p('slam', 'ZYADA!'), W / 2, 1265, 96, t, this.tSlam, { hero: true, color: HEX.signal, width: 125, s0: 1.6 });
    const hit = t >= this.tSlam ? Math.max(0, 1 - (t - this.tSlam) / 0.3) : 0;
    return { shake: [hit * 10, hit * -7] as [number, number], flash: hit * 0.08, bloom: 0.7 };
  }

  override drawGlow(lb: LineBatch, f: Frame) {
    if (!this.p('showWeight', true)) return;
    const v = this.value(f.t);
    hotLine(lb, KX, KTOP, KX, 760 + 22 * (v / this.V), (v / this.V) * (0.8 + 0.3 * f.a.vocal), 6);
  }
}
