// TEMPLATE outro: logo, brand name, a two-line tagline, the glowing line from the hook, then the contact block
// (chip, phone row, Instagram row, website). Contact details come from spec.contact (brand/facts.json).
// params: bg, logo, title, tag1, tag2, chip,
//         at: { logo, tag1, tag2, lineEnd, chip, phone, insta, url }
import type { Frame } from '../engine/scene';
import type { LineBatch } from '../engine/lines';
import { TgPlate, loadImg, mkPath, penStroke, penHead, spark, hotLine, display, chip, prog, ease, W, HEX, rgba, F, font, TAU } from './tg-kit';

const LY = 905;
const line = mkPath([{ x: 200, y: LY }, { x: W - 200, y: LY }]);

function phoneIcon(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
  c.save(); c.translate(x, y); c.fillStyle = HEX.signal; c.beginPath(); c.arc(0, 0, s, 0, TAU); c.fill();
  c.fillStyle = HEX.ink; c.rotate(-0.6);
  c.beginPath(); c.roundRect(-s * 0.18, -s * 0.55, s * 0.36, s * 1.1, s * 0.12); c.fill();
  c.fillRect(-s * 0.36, -s * 0.6, s * 0.72, s * 0.22); c.fillRect(-s * 0.36, s * 0.38, s * 0.72, s * 0.22);
  c.restore();
}
function instaIcon(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
  c.save(); c.translate(x, y);
  const g = c.createLinearGradient(-s, s, s, -s);
  g.addColorStop(0, '#F9CE34'); g.addColorStop(0.5, '#EE2A7B'); g.addColorStop(1, '#6228D7');
  c.fillStyle = g; c.beginPath(); c.roundRect(-s, -s, s * 2, s * 2, s * 0.55); c.fill();
  c.strokeStyle = '#fff'; c.lineWidth = s * 0.16;
  c.beginPath(); c.roundRect(-s * 0.62, -s * 0.62, s * 1.24, s * 1.24, s * 0.36); c.stroke();
  c.beginPath(); c.arc(0, 0, s * 0.3, 0, TAU); c.stroke();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(s * 0.36, -s * 0.36, s * 0.08, 0, TAU); c.fill();
  c.restore();
}
function row(c: CanvasRenderingContext2D, y: number, t: number, t0: number, icon: (c: CanvasRenderingContext2D, x: number, y: number, s: number) => void, label: string, text: string, size: number, color: string) {
  const p = prog(t, t0, t0 + 0.4, ease.outBack);
  if (p <= 0) return;
  c.save(); c.globalAlpha = Math.min(1, p * 1.5); c.translate((1 - p) * -260, 0);
  c.fillStyle = 'rgba(10,10,11,0.78)'; c.beginPath(); c.roundRect(70, y - 70, W - 140, 140, 28); c.fill();
  c.strokeStyle = rgba('bone', 0.25); c.lineWidth = 2; c.stroke();
  icon(c, 150, y, 44);
  c.textAlign = 'left'; c.textBaseline = 'middle';
  c.font = font(F.mono(500), 20); c.fillStyle = HEX.ash; c.fillText(label, 220, y - 36);
  c.font = font(F.archivo(100, 800), size); c.fillStyle = color; c.fillText(text, 220, y + 14);
  c.restore();
}

export default class TgOutro extends TgPlate {
  override caption = false;
  override brackets = false;
  logo!: HTMLImageElement;
  T: Record<string, number> = {};

  override async setup() {
    this.useBg({ src: 'tg/villa.jpg', dark: 0.8, z0: 1.05, z1: 1.18 });
    this.logo = await loadImg(this.p('logo', 'tg/logo.png'));
    const A = (k: string, w: string) => this.at(k, w);
    this.T = {
      logo: A('logo', 'top'), tag1: A('tag1', 'safety'), tag2: A('tag2', 'par'), lineEnd: A('lineEnd', 'hai'),
      chip: A('chip', 'free'), phone: A('phone', 'visit'), insta: A('insta', 'kijiye'), url: A('url', 'topgrills'),
    };
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t, T = this.T;
    const ct = (this.ctx.params?.contact ?? {}) as { phone?: string; phoneLabel?: string; instagram?: string; website?: string };
    const lp = prog(t, T.logo! - 0.3, T.logo! + 0.4, ease.outBack);
    if (lp > 0) {
      const h = 250, w = (h * this.logo.width) / this.logo.height;
      c.save(); c.globalAlpha = Math.min(1, lp); c.translate(W / 2, 430); c.scale(0.7 + 0.3 * lp, 0.7 + 0.3 * lp);
      c.shadowColor = 'rgba(0,0,0,0.7)'; c.shadowBlur = 40;
      c.drawImage(this.logo, -w / 2, -h / 2, w, h); c.restore();
    }
    display(c, this.p('title', 'TOP GRILLS'), W / 2, 650, 130, t, T.logo! + 0.15, { hero: true, width: 125, s0: 1.2, maxW: W - 120 });
    const tp = prog(t, T.tag1! - 0.1, T.tag1! + 0.6, ease.outCubic);
    if (tp > 0) {
      c.save(); c.globalAlpha = tp; c.font = font(F.serif(600, true), 66); c.fillStyle = HEX.bone; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.shadowColor = 'rgba(0,0,0,0.8)'; c.shadowBlur = 18;
      c.fillText(this.p('tag1', 'Safety jo dikhti nahi…'), W / 2, 760);
      c.globalAlpha = prog(t, T.tag2! - 0.1, T.tag2! + 0.5); c.fillStyle = HEX.ember;
      c.fillText(this.p('tag2', 'par hamesha saath hai.'), W / 2, 840); c.restore();
    }
    penStroke(c, line, prog(t, T.tag2!, T.lineEnd!, ease.inOutCubic), rgba('bone', 0.9), 3);
    chip(c, this.p('chip', 'FREE SITE VISIT'), W / 2 - 170, 990, t, T.chip!, HEX.signal);
    row(c, 1120, t, T.phone!, phoneIcon, (ct.phoneLabel ?? 'Call / WhatsApp').toUpperCase(), ct.phone ?? '+91 74879 70605', 68, HEX.bone);
    row(c, 1280, t, T.insta!, instaIcon, 'FOLLOW ON INSTAGRAM', ct.instagram ?? '@topgrillsindia', 62, HEX.bone);
    display(c, ct.website ?? 'topgrills.in', W / 2, 1430, 96, t, T.url!, { width: 100, weight: 700, color: HEX.signal, s0: 1.15 });
    return { bloom: 0.65 };
  }

  override drawGlow(lb: LineBatch, f: Frame) {
    const t = f.t, T = this.T;
    spark(lb, t, (tt) => penHead(line, tt, T.tag2!, T.lineEnd!), 1.1, 50);
    hotLine(lb, 200, LY, W - 200, LY, prog(t, T.lineEnd!, T.lineEnd! + 0.4) * (0.6 + 0.5 * f.a.vocal));
  }
}
