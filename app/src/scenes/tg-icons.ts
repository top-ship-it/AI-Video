// TEMPLATE icons: animated line-art that SHOWS what the voice is saying. 1–4 objects (balcony, pigeon, child, kite,
// drill, anchor, grill, shield …, see _icons.ts) draw themselves with the plotter pen on their cue words, then keep
// moving (a pigeon flaps, a kite sways, a drill buzzes, a clock ticks). Optional tick / cross marks ("pigeons: no").
// Use it whenever a line names a thing, a person or a situation: show the thing, not a heading.
// params: chapter, bg ("none" default), title, kicker, link ('arrow' | 'plus' | 'vs' | 'none'),
//         items: [{ icon, label?, at, mark?: 'yes' | 'no' }] (1–4), at: { title }
import type { Frame } from '../engine/scene';
import type { LineBatch } from '../engine/lines';
import { TgPlate, display, chip, ringBurst, itemTimes, mkPath, penStroke, penHead, spark, prog, ease, clamp, W, HEX, rgba, TAU, type Path } from './tg-kit';
import { ICONS, type IconDef } from './_icons';

type Item = { icon: string; label?: string; at?: string; mark?: 'yes' | 'no' };
type Slot = { cx: number; cy: number; size: number; ly: number; ls: number };
const YES = '#3DDC84', NO = '#FF3B30';

function layout(n: number, titled: boolean): Slot[] {
  const dy = titled ? 40 : 0;
  if (n <= 1) return [{ cx: W / 2, cy: 760 + dy, size: 560, ly: 1110 + dy, ls: 104 }];
  if (n === 2) return [290, 790].map((cx) => ({ cx, cy: 760 + dy, size: 380, ly: 1010 + dy, ls: 70 }));
  if (n === 3) return [185, 540, 895].map((cx) => ({ cx, cy: 760 + dy, size: 250, ly: 945 + dy, ls: 50 }));
  return [[290, 600], [790, 600], [290, 1010], [790, 1010]].map(([cx, cy]) => ({ cx: cx!, cy: cy! + dy * 0.5, size: 300, ly: cy! + dy * 0.5 + 205, ls: 54 }));
}

export default class TgIcons extends TgPlate {
  items: Item[] = [];
  defs: IconDef[] = [];
  slots: Slot[] = [];
  lines: Path[][] = [];
  accent: Path[][] = [];
  ts: number[] = [];
  durs: number[] = [];
  tTitle = 1e9;

  override setup() {
    this.chapter = this.p('chapter', '');
    if (this.ctx.params?.bg === undefined) { this.bg = null; this.drawnBg = true; } else this.useBg({ src: 'tg/view.jpg', dark: 0.85 });
    this.items = this.p<Item[]>('items', [{ icon: 'balcony', label: 'BALCONY' }]).slice(0, 4);
    const title = this.p<string>('title', '');
    this.tTitle = title ? (this.ctx.params?.at?.title ? this.at('title', '') : this.ctx.start + 0.1) : 1e9;
    this.slots = layout(this.items.length, !!title);
    this.ts = itemTimes(this.ctx.lyrics, this.items, this.ctx.start, this.ctx.end, this.ctx.start + 0.05);
    this.items.forEach((it, i) => {
      const d = ICONS[it.icon] ?? ICONS.check!;
      if (!ICONS[it.icon]) console.warn(`icons: unknown icon "${it.icon}"`);
      this.defs.push(d);
      const s = this.slots[i]!, k = s.size / 100, x0 = s.cx - s.size / 2, y0 = s.cy - s.size / 2;
      const map = (ps: { x: number; y: number }[][]) => ps.map((pp) => mkPath(pp.map((q) => ({ x: x0 + q.x * k, y: y0 + q.y * k }))));
      this.lines.push(map(d.lines)); this.accent.push(map(d.accent));
      const next = this.ts[i + 1] ?? this.ctx.end;
      this.durs.push(clamp(next - this.ts[i]! - 0.1, 0.55, 1.1));
    });
  }

  /** stroke j of item i draws over [a, b] */
  win(i: number, j: number, n: number): [number, number] {
    const d = this.durs[i]!, len = Math.min(0.4, d * 0.6), step = n > 1 ? (d - len) / (n - 1) : 0;
    return [this.ts[i]! + j * step, this.ts[i]! + j * step + len];
  }

  /** the icon's whole-body and accent transforms once it is drawn (m = 0..1 blend in) */
  idle(c: CanvasRenderingContext2D, d: IconDef, s: Slot, t: number, m: number, part: 'body' | 'accent'): number {
    const k = s.size / 100, x0 = s.cx - s.size / 2, y0 = s.cy - s.size / 2;
    const at = (p: [number, number] | undefined): [number, number] => (p ? [x0 + p[0] * k, y0 + p[1] * k] : [s.cx, s.cy]);
    const rot = (p: [number, number], a: number) => { c.translate(p[0], p[1]); c.rotate(a); c.translate(-p[0], -p[1]); };
    let alpha = 1;
    if (part === 'body') {
      if (d.motion === 'bob' || d.motion === 'rise') c.translate(0, Math.sin(t * 2.4) * s.size * (d.motion === 'bob' ? 0.022 : 0.008) * m);
      else if (d.motion === 'sway') rot(at(d.pivot), Math.sin(t * 1.7) * 0.075 * m);
      else if (d.motion === 'buzz') c.translate((Math.sin(t * 71) + Math.sin(t * 43)) * s.size * 0.003 * m * (Math.sin(t * 2.2) > 0 ? 1 : 0.2), 0);
      else if (d.motion === 'pulse') { const z = 1 + 0.035 * Math.sin(t * 3.4) * m; c.translate(s.cx, s.cy); c.scale(z, z); c.translate(-s.cx, -s.cy); }
    } else {
      if (d.motion === 'flap') rot(at(d.apivot), Math.sin(t * 11) * 0.32 * m);
      else if (d.motion === 'spin') rot(at(d.apivot), t * 0.9 * m);
      else if (d.motion === 'tick') { const q = t * 1.4; rot(at(d.apivot), (Math.floor(q) + ease.outBack(clamp((q % 1) / 0.25))) * (TAU / 12) * m); }
      else if (d.motion === 'drift') c.translate(Math.sin(t * 2.1) * s.size * 0.035 * m, 0);
      else if (d.motion === 'shimmer') alpha = 1 - 0.4 * m * (0.5 + 0.5 * Math.sin(t * 5.2));
    }
    return alpha;
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t, n = this.items.length;
    const title = this.p<string>('title', ''), kicker = this.p<string>('kicker', '');
    if (kicker) chip(c, kicker, 80, 250, t, this.ctx.start + 0.1, HEX.signal);
    if (title) display(c, title, W / 2, 360, n === 1 ? 92 : 84, t, this.tTitle, { width: 125, color: HEX.bone, s0: 1.2, dur: 0.3, maxW: W - 140 });
    const link = this.p<string>('link', n === 2 ? 'arrow' : 'none');
    let hit = 0;
    this.items.forEach((it, i) => {
      const s = this.slots[i]!, d = this.defs[i]!, t0 = this.ts[i]!;
      const L = this.lines[i]!, A = this.accent[i]!, all = L.length + A.length;
      const tEnd = this.win(i, all - 1, all)[1];
      const m = prog(t, tEnd, tEnd + 0.5, ease.inOutCubic);
      // disc + ring behind the icon
      const pd = prog(t, t0 - 0.12, t0 + 0.3, ease.outBack);
      if (pd <= 0) return;
      const R = s.size * 0.56;
      c.save();
      c.fillStyle = rgba('ink2', 0.88 * clamp(pd)); c.beginPath(); c.arc(s.cx, s.cy, R * pd, 0, TAU); c.fill();
      c.strokeStyle = rgba('signal', 0.9); c.lineWidth = 3; c.beginPath(); c.arc(s.cx, s.cy, R * pd, -Math.PI / 2, -Math.PI / 2 + TAU * prog(t, t0, t0 + 0.7, ease.inOutCubic)); c.stroke();
      c.setLineDash([6, 14]); c.lineDashOffset = -t * 30; c.strokeStyle = rgba('bone', 0.22); c.lineWidth = 2;
      c.beginPath(); c.arc(s.cx, s.cy, R * pd + 16, 0, TAU); c.stroke(); c.setLineDash([]);
      c.restore();
      ringBurst(c, s.cx, s.cy, t, t0, R * 0.6, R * 1.5);
      // the icon: pen-drawn, then alive
      const dim = it.mark === 'no' ? 1 - 0.5 * prog(t, tEnd + 0.1, tEnd + 0.4) : 1;
      const w = Math.max(3, s.size * 0.011);
      c.save(); c.globalAlpha = dim;
      this.idle(c, d, s, t, m, 'body');
      L.forEach((p, j) => { const [a, b] = this.win(i, j, all); penStroke(c, p, (t - a) / (b - a), HEX.bone, w); });
      c.save();
      c.globalAlpha = dim * this.idle(c, d, s, t, m, 'accent');
      A.forEach((p, j) => { const [a, b] = this.win(i, L.length + j, all); penStroke(c, p, (t - a) / (b - a), HEX.signal, w * 0.85); });
      c.restore(); c.restore();
      // tick / cross
      if (it.mark) {
        const tm = tEnd + 0.1, pm = prog(t, tm, tm + 0.3, ease.outCubic);
        if (t >= tm && t - tm < 0.25) hit = 1;
        if (pm > 0) {
          c.save(); c.lineCap = 'round';
          if (it.mark === 'no') {
            c.strokeStyle = NO; c.lineWidth = Math.max(8, s.size * 0.025);
            const r = R * 0.72, a = -Math.PI * 0.75;
            c.beginPath(); c.moveTo(s.cx + Math.cos(a) * r, s.cy + Math.sin(a) * r); c.lineTo(s.cx + Math.cos(a) * r * (1 - 2 * pm), s.cy + Math.sin(a) * r * (1 - 2 * pm)); c.stroke();
          }
          const bx = s.cx + R * 0.72, by = s.cy - R * 0.72, br = s.size * 0.1 * ease.outBack(pm);
          c.fillStyle = it.mark === 'yes' ? YES : NO; c.beginPath(); c.arc(bx, by, br, 0, TAU); c.fill();
          c.strokeStyle = HEX.ink; c.lineWidth = Math.max(4, s.size * 0.016); c.beginPath();
          if (it.mark === 'yes') { c.moveTo(bx - br * 0.45, by); c.lineTo(bx - br * 0.1, by + br * 0.35); c.lineTo(bx + br * 0.5, by - br * 0.35); }
          else { c.moveTo(bx - br * 0.35, by - br * 0.35); c.lineTo(bx + br * 0.35, by + br * 0.35); c.moveTo(bx + br * 0.35, by - br * 0.35); c.lineTo(bx - br * 0.35, by + br * 0.35); }
          c.stroke(); c.restore();
        }
      }
      if (it.label) display(c, it.label, s.cx, s.ly, s.ls, t, t0 + 0.2, { width: 115, color: it.mark === 'no' ? HEX.ash : HEX.bone, s0: 1.15, dur: 0.25, maxW: s.size + 120 });
      // link symbol between this item and the next one
      const nx = this.slots[i + 1];
      if (link !== 'none' && nx && Math.abs(nx.cy - s.cy) < 1) {
        const pl = prog(t, this.ts[i + 1]! - 0.15, this.ts[i + 1]! + 0.15, ease.outBack);
        if (pl > 0) {
          const mx = (s.cx + nx.cx) / 2, my = s.cy, z = s.size * 0.1 * pl;
          c.save(); c.strokeStyle = HEX.signal; c.fillStyle = HEX.signal; c.lineWidth = 6; c.lineCap = 'round';
          if (link === 'arrow') { c.beginPath(); c.moveTo(mx - z, my); c.lineTo(mx + z, my); c.moveTo(mx + z * 0.4, my - z * 0.6); c.lineTo(mx + z, my); c.lineTo(mx + z * 0.4, my + z * 0.6); c.stroke(); }
          else if (link === 'plus') { c.beginPath(); c.moveTo(mx - z * 0.7, my); c.lineTo(mx + z * 0.7, my); c.moveTo(mx, my - z * 0.7); c.lineTo(mx, my + z * 0.7); c.stroke(); }
          else display(c, 'VS', mx, my, 48 * pl, t, this.ts[i + 1]! - 0.15, { width: 125, color: HEX.signal, dur: 0.2 });
          c.restore();
        }
      }
    });
    return { shake: [hit * 6, hit * -4] as [number, number], bloom: 0.75, zoom: 1 + 0.025 * prog(t, this.ctx.start, this.ctx.end, ease.inOutQuad) };
  }

  override drawGlow(lb: LineBatch, f: Frame) {
    this.items.forEach((_, i) => {
      const L = this.lines[i]!, A = this.accent[i]!, all = [...L, ...A];
      spark(lb, f.t, (tt) => { for (let j = 0; j < all.length; j++) { const [a, b] = this.win(i, j, all.length); const h = penHead(all[j]!, tt, a, b); if (h) return h; } return null; }, this.slots[i]!.size / 600 + 0.4, 40 + i);
    });
  }
}
