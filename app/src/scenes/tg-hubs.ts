// TEMPLATE hubs: a network map. A centre node (brand), then city nodes pop in one by one between `start` and `end`,
// each linked to the centre by a pen line with a spark; pulse rings breathe on every node.
// params: chapter, bg, title, center, cities: string[], at: { title?, start, end }
import type { Frame } from '../engine/scene';
import type { LineBatch } from '../engine/lines';
import { TgPlate, display, mkPath, penStroke, penHead, spark, prog, ease, W, HEX, rgba, F, font, TAU, type Path } from './tg-kit';

const CX = W / 2, CY = 860, RX = 360, RY = 330;

export default class TgHubs extends TgPlate {
  cities: string[] = []; pos: { x: number; y: number }[] = []; paths: Path[] = []; ts: number[] = []; tTitle = 0;

  override setup() {
    this.chapter = this.p('chapter', 'HAMARE HUBS');
    this.useBg({ src: 'tg/institution.jpg', dark: 0.88 });
    this.cities = this.p<string[]>('cities', ['Surat', 'Ahmedabad', 'Gandhinagar', 'Vadodara', 'Rajkot', 'Morbi', 'Anand', 'Navsari']).slice(0, 10);
    const n = this.cities.length;
    this.pos = this.cities.map((_, i) => { const a = -Math.PI / 2 + (i / n) * TAU; return { x: CX + Math.cos(a) * RX, y: CY + Math.sin(a) * RY }; });
    this.paths = this.pos.map((p) => mkPath([{ x: CX, y: CY }, p]));
    const t0 = this.ctx.params?.at?.start ? this.at('start', '') : this.ctx.start + 0.4;
    const t1 = this.ctx.params?.at?.end ? Math.max(t0 + 1, this.at('end', '')) : Math.max(t0 + 1, this.ctx.end - 0.8);
    this.ts = this.cities.map((_, i) => t0 + ((t1 - t0) * i) / Math.max(1, n - 1));
    this.tTitle = this.ctx.params?.at?.title ? this.at('title', '') : this.ctx.start + 0.1;
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    const title = this.p('title', '');
    if (title) display(c, title, W / 2, 330, 84, t, this.tTitle, { width: 112, maxW: W - 120 });
    this.paths.forEach((p, i) => penStroke(c, p, prog(t, this.ts[i]! - 0.3, this.ts[i]!, ease.inOutCubic), rgba('signal', 0.8), 2.5));
    // centre
    const cp = prog(f.lt, 0.05, 0.45, ease.outBack);
    c.save(); c.translate(CX, CY); c.scale(cp, cp);
    for (let k = 0; k < 2; k++) { const r = 90 + ((t * 40 + k * 40) % 80); c.strokeStyle = rgba('signal', 0.5 * (1 - (r - 90) / 80)); c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); }
    c.fillStyle = HEX.signal; c.beginPath(); c.arc(0, 0, 84, 0, TAU); c.fill();
    c.font = font(F.archivo(112, 900), 30); c.fillStyle = HEX.ink; c.textAlign = 'center'; c.textBaseline = 'middle';
    const ct = this.p('center', 'TOP GRILLS').split(' ');
    ct.forEach((w, i) => c.fillText(w, 0, (i - (ct.length - 1) / 2) * 32));
    c.restore();
    this.cities.forEach((name, i) => {
      const { x, y } = this.pos[i]!; const p = prog(t, this.ts[i]!, this.ts[i]! + 0.35, ease.outBack);
      if (p <= 0) return;
      c.save(); c.translate(x, y); c.scale(p, p);
      const pulse = (t * 1.3 + i * 0.2) % 1;
      c.strokeStyle = rgba('ember', 0.6 * (1 - pulse)); c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 18 + pulse * 30, 0, TAU); c.stroke();
      c.fillStyle = HEX.bone; c.beginPath(); c.arc(0, 0, 14, 0, TAU); c.fill();
      c.font = font(F.archivo(100, 800), 34); const tw = c.measureText(name).width;
      // label above nodes in the top half, below in the bottom half; never sideways (it would leave the frame)
      const ly = y < CY - 1 ? -50 : 52;
      const lx = Math.min(W - 40 - tw / 2 - 14, Math.max(40 + tw / 2 + 14, x)) - x; // keep the label inside the frame
      c.fillStyle = rgba('ink', 0.75); c.beginPath(); c.roundRect(lx - tw / 2 - 14, ly - 24, tw + 28, 48, 14); c.fill();
      c.fillStyle = HEX.bone; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, lx, ly + 2);
      c.restore();
    });
  }

  override drawGlow(lb: LineBatch, f: Frame) {
    this.paths.forEach((p, i) => spark(lb, f.t, (tt) => penHead(p, tt, this.ts[i]! - 0.3, this.ts[i]!), 0.8, 70 + i));
  }
}
