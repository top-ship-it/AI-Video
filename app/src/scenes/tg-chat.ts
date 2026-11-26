// TEMPLATE chat: a phone mockup with a messaging thread. Bubbles pop in on their cue words; the other side shows
// typing dots first. Good for "customer asks → Top Grills answers" moments (no fake names: use generic labels).
// params: chapter, bg, name, status, avatar (image), bubbles: [{ from: 'me' | 'them', text, at }]
import type { Frame } from '../engine/scene';
import { TgPlate, loadImg, wrap, itemTimes, prog, ease, W, rgba, F, font, TAU } from './tg-kit';

type Bubble = { from: 'me' | 'them'; text: string; at?: string };
const PX = 150, PY = 290, PW = W - 300, PH = 1010;

export default class TgChat extends TgPlate {
  bubbles: Bubble[] = []; ts: number[] = []; avatar: HTMLImageElement | null = null;

  override async setup() {
    this.chapter = this.p('chapter', 'CHAT');
    this.useBg({ src: 'tg/villa.jpg', dark: 0.86 });
    this.bubbles = this.p<Bubble[]>('bubbles', []).slice(0, 6);
    this.ts = itemTimes(this.ctx.lyrics, this.bubbles, this.ctx.start, this.ctx.end, this.ctx.start + 0.5);
    const av = this.p('avatar', 'tg/logo.png');
    if (av) this.avatar = await loadImg(av);
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    const ap = prog(f.lt, 0, 0.45, ease.outBack);
    c.save(); c.globalAlpha = Math.min(1, ap * 1.4); c.translate(W / 2, PY + PH / 2 + (1 - ap) * 200); c.rotate((1 - ap) * 0.06); c.translate(-W / 2, -(PY + PH / 2));
    // phone body
    c.fillStyle = '#0E0E12'; c.beginPath(); c.roundRect(PX - 16, PY - 16, PW + 32, PH + 32, 64); c.fill();
    c.strokeStyle = rgba('bone', 0.25); c.lineWidth = 3; c.stroke();
    c.save(); c.beginPath(); c.roundRect(PX, PY, PW, PH, 50); c.clip();
    c.fillStyle = '#0B141A'; c.fillRect(PX, PY, PW, PH);
    // wallpaper dots
    c.fillStyle = 'rgba(255,255,255,0.035)'; for (let y = PY + 20; y < PY + PH; y += 36) for (let x = PX + ((y / 36) % 2) * 18; x < PX + PW; x += 36) c.fillRect(x, y, 3, 3);
    // header
    c.fillStyle = '#1F2C34'; c.fillRect(PX, PY, PW, 120);
    if (this.avatar) { c.save(); c.beginPath(); c.arc(PX + 70, PY + 62, 34, 0, TAU); c.clip(); c.fillStyle = '#fff'; c.fill(); c.drawImage(this.avatar, PX + 36, PY + 28, 68, 68); c.restore(); }
    c.font = font(F.archivo(100, 800), 34); c.fillStyle = '#E9EDEF'; c.textBaseline = 'middle'; c.fillText(this.p('name', 'Top Grills'), PX + 122, PY + 48);
    c.font = font(F.archivo(100, 500), 22); c.fillStyle = '#8696A0'; c.fillText(this.p('status', 'online'), PX + 122, PY + 84);
    // bubbles (bottom-anchored stack, newest at the bottom)
    c.font = font(F.archivo(100, 600), 34);
    const shown = this.bubbles.map((b, i) => ({ b, i, t0: this.ts[i]! })).filter((x) => t >= x.t0 - (x.b.from === 'them' ? 0.7 : 0));
    let y = PY + PH - 40;
    for (let k = shown.length - 1; k >= 0; k--) {
      const { b, t0 } = shown[k]!;
      const me = b.from === 'me';
      const typing = !me && t < t0;
      const lines = typing ? [''] : wrap(c, b.text, PW * 0.62);
      const bw = typing ? 120 : Math.max(...lines.map((l) => c.measureText(l).width)) + 48, bh = typing ? 70 : lines.length * 44 + 36;
      y -= bh;
      const x = me ? PX + PW - 30 - bw : PX + 30;
      const p = typing ? 1 : prog(t, t0, t0 + 0.25, ease.outBack);
      c.save(); c.translate(x + (me ? bw : 0), y + bh); c.scale(p, p); c.translate(-(x + (me ? bw : 0)), -(y + bh));
      c.fillStyle = me ? '#005C4B' : '#202C33'; c.beginPath(); c.roundRect(x, y, bw, bh, 22); c.fill();
      if (typing) { for (let d = 0; d < 3; d++) { const a = 0.35 + 0.65 * Math.max(0, Math.sin(t * 9 - d * 0.9)); c.fillStyle = `rgba(233,237,239,${a})`; c.beginPath(); c.arc(x + 34 + d * 26, y + 35, 8, 0, TAU); c.fill(); } }
      else { c.fillStyle = '#E9EDEF'; lines.forEach((l, j) => c.fillText(l, x + 24, y + 40 + j * 44)); c.font = font(F.archivo(100, 500), 18); c.fillStyle = 'rgba(233,237,239,0.55)'; c.fillText(me ? '✓✓' : '', x + bw - 44, y + bh - 16); c.font = font(F.archivo(100, 600), 34); }
      c.restore();
      y -= 18;
      if (y < PY + 140) break;
    }
    c.restore(); // clip
    c.restore();
  }
}
