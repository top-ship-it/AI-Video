// TEMPLATE gallery: 2–5 real photos drop in as tilted polaroids on their cue words (slow Ken Burns inside each),
// with optional labels; the newest photo is on top.
// params: chapter, bg, title, photos: [{ src, label?, at? }], at: { title }
import type { Frame } from '../engine/scene';
import { TgPlate, loadImg, cover, display, itemTimes, prog, ease, W, F, font } from './tg-kit';

type Photo = { src: string; label?: string; at?: string };
const LAYOUT: Record<number, [number, number, number, number, number][]> = { // cx, cy, w, h, rot
  2: [[350, 640, 560, 560, -0.06], [730, 1010, 560, 560, 0.05]],
  3: [[330, 600, 500, 500, -0.07], [750, 760, 500, 500, 0.06], [470, 1060, 520, 420, -0.02]],
  4: [[310, 560, 460, 460, -0.07], [770, 640, 460, 460, 0.06], [330, 1020, 460, 420, 0.04], [760, 1080, 470, 400, -0.05]],
  5: [[300, 540, 420, 420, -0.07], [780, 590, 420, 420, 0.06], [540, 840, 520, 400, -0.02], [300, 1110, 420, 360, 0.05], [790, 1120, 420, 360, -0.05]],
};

export default class TgGallery extends TgPlate {
  photos: Photo[] = []; imgs: HTMLImageElement[] = []; ts: number[] = []; tTitle = 0;

  override async setup() {
    this.chapter = this.p('chapter', 'GALLERY');
    this.useBg({ src: 'tg/facade.jpg', dark: 0.9 });
    this.photos = this.p<Photo[]>('photos', [{ src: 'tg/balcony.jpg' }, { src: 'tg/view.jpg' }, { src: 'tg/sunset.jpg' }]).slice(0, 5);
    if (this.photos.length < 2) this.photos.push({ src: 'tg/view.jpg' });
    this.imgs = await Promise.all(this.photos.map((p) => loadImg(p.src)));
    this.ts = itemTimes(this.ctx.lyrics, this.photos, this.ctx.start, this.ctx.end, this.ctx.start + 0.2);
    this.tTitle = this.ctx.params?.at?.title ? this.at('title', '') : this.ctx.start + 0.1;
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    const title = this.p('title', '');
    if (title) display(c, title, W / 2, 330, 84, t, this.tTitle, { width: 112, maxW: W - 120 });
    const lay = LAYOUT[this.photos.length]!;
    this.photos.forEach((ph, i) => {
      const [cx, cy, w, h, rot] = lay[i]!, t0 = this.ts[i]!;
      const p = prog(t, t0 - 0.05, t0 + 0.45, ease.outBack);
      if (p <= 0) return;
      const yOff = (1 - p) * -500;
      c.save(); c.globalAlpha = Math.min(1, p * 2); c.translate(cx, cy + yOff); c.rotate(rot + (1 - p) * 0.3); c.scale(1.15 - 0.15 * p, 1.15 - 0.15 * p);
      c.shadowColor = 'rgba(0,0,0,0.55)'; c.shadowBlur = 40; c.shadowOffsetY = 18;
      c.fillStyle = '#F6F3EC'; c.fillRect(-w / 2 - 16, -h / 2 - 16, w + 32, h + (ph.label ? 86 : 32));
      c.shadowColor = 'transparent';
      cover(c, this.imgs[i]!, -w / 2, -h / 2, w, h, 1.08 + 0.08 * prog(t, t0, this.ctx.end), 0, 0);
      if (ph.label) { c.font = font(F.archivo(100, 800), 36); c.fillStyle = '#16161A'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ph.label, 0, h / 2 + 36); }
      c.restore();
    });
    return { zoom: 1 + 0.015 * f.p };
  }
}
