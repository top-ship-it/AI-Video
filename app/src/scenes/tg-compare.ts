// TEMPLATE compare: A vs B. Two header cards (optional photos), a VS badge, then rows land on their cue words
// with ✓ / ✗ marks (or short text); the winner side lights up on `win`.
// params: chapter, bg, left: { title, sub, photo? }, right: { title, sub, photo? }, rows: [{ label, a, b, at }],
//         winner ('left' | 'right'), winLabel, at: { win }
import type { Frame } from '../engine/scene';
import { TgPlate, loadImg, cover, mono, itemTimes, ringBurst, prog, ease, W, HEX, rgba, F, font, TAU } from './tg-kit';

type Side = { title: string; sub?: string; photo?: string };
type Row = { label: string; a: string; b: string; at?: string };
const CW = 460, CH = 250, LX = 60, RX = W - 60 - CW, CY = 300, RY0 = 640, RH = 118;

function mark(c: CanvasRenderingContext2D, v: string, x: number, y: number, p: number, win: boolean) {
  c.save(); c.globalAlpha = Math.min(1, p * 1.5); c.translate(x, y); c.scale(0.6 + 0.4 * p, 0.6 + 0.4 * p);
  if (v === '✓' || v === '✗') {
    const ok = v === '✓';
    c.fillStyle = ok ? 'rgba(52,211,153,0.16)' : 'rgba(248,113,113,0.16)'; c.beginPath(); c.arc(0, 0, 38, 0, TAU); c.fill();
    c.strokeStyle = ok ? '#34D399' : '#F87171'; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath();
    if (ok) { c.moveTo(-16, 2); c.lineTo(-4, 15); c.lineTo(18, -13); } else { c.moveTo(-14, -14); c.lineTo(14, 14); c.moveTo(14, -14); c.lineTo(-14, 14); }
    c.stroke();
  } else {
    c.font = font(F.archivo(100, 800), 44); c.fillStyle = win ? HEX.signal : HEX.bone; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(v, 0, 2);
  }
  c.restore();
}

export default class TgCompare extends TgPlate {
  L!: Side; R!: Side; rows: Row[] = []; ts: number[] = [];
  imgs: (HTMLImageElement | null)[] = [null, null];
  tWin = 1e9;

  override async setup() {
    this.chapter = this.p('chapter', 'COMPARE');
    this.useBg({ src: 'tg/facade.jpg', dark: 0.88 });
    this.L = this.p('left', { title: 'SS 316', sub: 'Marine grade' });
    this.R = this.p('right', { title: 'SS 304', sub: 'Ordinary' });
    this.imgs = [this.L.photo ? await loadImg(this.L.photo) : null, this.R.photo ? await loadImg(this.R.photo) : null];
    this.rows = this.p<Row[]>('rows', []).slice(0, 5);
    this.ts = itemTimes(this.ctx.lyrics, this.rows, this.ctx.start, this.ctx.end, this.ctx.start + 0.5);
    if (this.ctx.params?.at?.win) this.tWin = this.at('win', 'win');
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t, lt = f.lt, win = this.p<string>('winner', 'left');
    const won = t >= this.tWin;
    [[this.L, LX, 'left'], [this.R, RX, 'right']].forEach(([s, x, side], i) => {
      const S = s as Side, X = x as number;
      const p = prog(lt, 0.1 + i * 0.12, 0.5 + i * 0.12, ease.outBack);
      if (p <= 0) return;
      const isWin = won && side === win;
      c.save(); c.globalAlpha = Math.min(1, p * 1.5); c.translate(X + CW / 2, CY + CH / 2 + (1 - p) * 80); c.scale(0.85 + 0.15 * p, 0.85 + 0.15 * p); c.translate(-(X + CW / 2), -(CY + CH / 2));
      c.fillStyle = rgba('ink2', 0.92); c.beginPath(); c.roundRect(X, CY, CW, CH, 24); c.fill();
      c.strokeStyle = isWin ? HEX.signal : rgba('bone', 0.35); c.lineWidth = isWin ? 5 : 2; c.stroke();
      const img = this.imgs[i];
      if (img) { c.save(); c.beginPath(); c.roundRect(X, CY, CW, 120, [24, 24, 0, 0]); c.clip(); cover(c, img, X, CY, CW, 120, 1.15); c.restore(); }
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = font(F.archivo(112, 900), 70); c.fillStyle = isWin ? HEX.signal : HEX.bone; c.fillText(S.title, X + CW / 2, CY + (img ? 165 : 105));
      if (S.sub) { c.font = font(F.mono(500), 22); c.fillStyle = HEX.ash; c.fillText(S.sub.toUpperCase(), X + CW / 2, CY + (img ? 215 : 175)); }
      c.restore();
    });
    // VS badge
    const vp = prog(lt, 0.4, 0.7, ease.outBack);
    if (vp > 0) {
      c.save(); c.translate(W / 2, CY + CH / 2); c.scale(vp, vp);
      c.fillStyle = HEX.signal; c.beginPath(); c.arc(0, 0, 52, 0, TAU); c.fill();
      c.font = font(F.archivo(125, 900), 40); c.fillStyle = HEX.ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('VS', 0, 2); c.restore();
    }
    this.rows.forEach((r, i) => {
      const y = RY0 + i * RH, t0 = this.ts[i]!;
      const p = prog(t, t0 - 0.05, t0 + 0.35, ease.outBack);
      if (p <= 0) return;
      c.save(); c.globalAlpha = Math.min(1, p * 1.5);
      c.fillStyle = rgba('ink', 0.6); c.beginPath(); c.roundRect(LX, y, W - 2 * LX, RH - 16, 18); c.fill();
      c.restore();
      mono(c, r.label.toUpperCase(), W / 2, y + (RH - 16) / 2, 22, rgba('bone', Math.min(1, p * 1.5)), 'center', 4);
      mark(c, r.a, LX + CW / 2, y + (RH - 16) / 2, p, won && win === 'left');
      mark(c, r.b, RX + CW / 2, y + (RH - 16) / 2, p, won && win === 'right');
    });
    if (won) {
      const wx = win === 'left' ? LX + CW / 2 : RX + CW / 2;
      ringBurst(c, wx, CY + CH / 2, t, this.tWin, 60, 380);
      const wl = this.p('winLabel', 'BEHTAR CHOICE');
      const p = prog(t, this.tWin, this.tWin + 0.3, ease.outBack);
      c.save(); c.translate(wx, CY - 10); c.scale(p, p); c.font = font(F.mono(700), 22); const tw = c.measureText(wl).width + 36;
      c.fillStyle = HEX.signal; c.beginPath(); c.roundRect(-tw / 2, -22, tw, 44, 22); c.fill(); c.fillStyle = HEX.ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(wl, 0, 1); c.restore();
    }
    const hit = won && t - this.tWin < 0.25 ? 1 : 0;
    return { shake: [hit * 6, hit * -4] as [number, number] };
  }
}
