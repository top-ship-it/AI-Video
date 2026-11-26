// TEMPLATE stats: 1–4 number tiles; each counts up from 0 when its cue word is spoken, with a progress ring.
// params: chapter, bg, title, tiles: [{ value, decimals?, prefix?, suffix?, label, at }], at: { title }
import type { Frame } from '../engine/scene';
import { TgPlate, display, mono, ringBurst, itemTimes, prog, ease, W, HEX, rgba, F, font, TAU } from './tg-kit';

type Tile = { value: number; decimals?: number; prefix?: string; suffix?: string; label: string; at?: string };

export default class TgStats extends TgPlate {
  tiles: Tile[] = []; ts: number[] = []; tTitle = 0;

  override setup() {
    this.chapter = this.p('chapter', 'NUMBERS');
    this.useBg({ src: 'tg/commercial.jpg', dark: 0.86 });
    this.tiles = this.p<Tile[]>('tiles', []).slice(0, 4);
    this.ts = itemTimes(this.ctx.lyrics, this.tiles, this.ctx.start, this.ctx.end, this.ctx.start + 0.3);
    this.tTitle = this.ctx.params?.at?.title ? this.at('title', '') : this.ctx.start + 0.1;
  }

  boxes(): [number, number, number, number][] {
    const n = this.tiles.length;
    if (n <= 2) return this.tiles.map((_, i) => [70, 450 + i * 420, W - 140, 380]);
    if (n === 3) return [[70, 450, W - 140, 300], [70, 790, 455, 440], [555, 790, 455, 440]];
    return [[70, 450, 455, 380], [555, 450, 455, 380], [70, 870, 455, 380], [555, 870, 455, 380]];
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    const title = this.p('title', '');
    if (title) display(c, title, W / 2, 340, 88, t, this.tTitle, { width: 112, maxW: W - 120 });
    this.boxes().forEach(([x, y, w, h], i) => {
      const tile = this.tiles[i]!, t0 = this.ts[i]!;
      const ap = prog(f.lt, 0.1 + i * 0.08, 0.45 + i * 0.08, ease.outBack);
      if (ap <= 0) return;
      const q = prog(t, t0, t0 + 0.9, ease.outCubic);
      const on = t >= t0;
      c.save(); c.globalAlpha = Math.min(1, ap * 1.5); c.translate(x + w / 2, y + h / 2); c.scale(0.85 + 0.15 * ap, 0.85 + 0.15 * ap); c.translate(-(x + w / 2), -(y + h / 2));
      c.fillStyle = rgba('ink2', 0.9); c.beginPath(); c.roundRect(x, y, w, h, 28); c.fill();
      c.strokeStyle = on ? HEX.signal : rgba('bone', 0.25); c.lineWidth = on ? 4 : 2; c.stroke();
      // ring
      const rx = x + w - 70, ry = y + 70;
      c.strokeStyle = rgba('bone', 0.12); c.lineWidth = 10; c.beginPath(); c.arc(rx, ry, 34, 0, TAU); c.stroke();
      c.strokeStyle = HEX.signal; c.beginPath(); c.arc(rx, ry, 34, -Math.PI / 2, -Math.PI / 2 + TAU * q); c.stroke();
      const v = (tile.value * q).toFixed(tile.decimals ?? 0);
      const txt = `${tile.prefix ?? ''}${on ? v : (0).toFixed(tile.decimals ?? 0)}${tile.suffix ?? ''}`;
      let size = h > 350 ? 150 : 120;
      c.font = font(F.archivo(112, 900), size);
      const tw = c.measureText(txt).width; if (tw > w - 60) { size = Math.floor((size * (w - 60)) / tw); c.font = font(F.archivo(112, 900), size); }
      c.fillStyle = on ? HEX.bone : rgba('bone', 0.3); c.textBaseline = 'alphabetic'; c.fillText(txt, x + 30, y + h - 80);
      c.restore();
      mono(c, tile.label.toUpperCase(), x + 30, y + h - 40, 22, rgba('signal', Math.min(1, ap * 1.5)), 'left', 5);
      ringBurst(c, x + w / 2, y + h / 2, t, t0 + 0.85, 40, 260);
    });
  }
}
