// TEMPLATE reveal: an orange line wipes down to a full-bleed real photo (slow push-in); two big words slam in on
// their cue words with ring bursts; a second photo card drops in.
// params: chapter, photo, card, chip, word1, word2, at: { word1, word2 }
import type { Frame } from '../engine/scene';
import { TgPlate, loadImg, cover, photoCard, display, chip, ringBurst, prog, ease, W, H, HEX } from './tg-kit';

export default class TgReveal extends TgPlate {
  img!: HTMLImageElement;
  card: HTMLImageElement | null = null;
  t1 = 0; t2 = 1e9; tWipe0 = 0;

  override async setup() {
    this.chapter = this.p('chapter', '06 / NATEEJA');
    this.img = await loadImg(this.p('photo', 'tg/view.jpg'));
    const card = this.p('card', 'tg/sunset.jpg');
    if (card) this.card = await loadImg(card);
    this.t1 = this.at('word1', 'safe');
    if (this.p('word2', 'OPEN')) this.t2 = this.at('word2', 'open');
    this.tWipe0 = this.ctx.start + 0.05;
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    const wipe = prog(t, this.tWipe0, this.tWipe0 + 0.8, ease.inOutCubic);
    const yw = H * wipe;
    c.save(); c.beginPath(); c.rect(0, 0, W, yw); c.clip();
    cover(c, this.img, 0, 0, W, H, 1.0 + 0.1 * f.p, 0.1 - 0.3 * f.p, 0);
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(10,10,11,0.55)'); g.addColorStop(0.45, 'rgba(10,10,11,0.15)'); g.addColorStop(1, 'rgba(10,10,11,0.85)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.restore();
    if (wipe > 0 && wipe < 1) { c.fillStyle = HEX.signal; c.fillRect(0, yw - 3, W, 6); }
    const ch = this.p('chip', 'REAL TOP GRILLS INSTALLATION');
    if (ch) chip(c, ch, 60, 320, t, this.ctx.start + 0.5, HEX.bone);
    display(c, this.p('word1', 'SAFE'), 80, 520, 230, t, this.t1, { hero: true, align: 'left', width: 125, maxW: W - 160 });
    ringBurst(c, 300, 520, t, this.t1, 40, 360, 'bone');
    display(c, this.p('word2', 'OPEN'), 80, 740, 230, t, this.t2, { hero: true, align: 'left', width: 125, color: HEX.signal, maxW: W - 160 });
    ringBurst(c, 300, 740, t, this.t2, 40, 360);
    const u = prog(t, this.t2 + 0.1, this.t2 + 0.5, ease.outCubic);
    if (u > 0) { c.fillStyle = HEX.signal; c.fillRect(80, 850, 560 * u, 10); }
    if (this.card) photoCard(c, this.card, 560, 950, 440, 300, t, this.t1 + 0.25, { rot: 0.06, from: 200, z: 1.1 });
    return {};
  }
}
