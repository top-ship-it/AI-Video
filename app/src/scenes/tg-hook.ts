// TEMPLATE hook: a kicker, then the spark draws one glowing line and a huge TITLE slams in with a ring burst.
// With ghost=true the title fades to a ghost while the background photo comes through ("you can't see it").
// params: chapter, bg, kicker, title, sub1, sub2, ghost,
//         at: { line, title, fade, fadeEnd, sub2 }  (cue words, searched from the scene start)
import type { Frame } from '../engine/scene';
import type { LineBatch } from '../engine/lines';
import { TgPlate, mkPath, penStroke, penHead, spark, hotLine, display, mono, ringBurst, prog, ease, W, rgba, type Path } from './tg-kit';

const LY = 930;

export default class TgHook extends TgPlate {
  line: Path = mkPath([{ x: 70, y: LY }, { x: W - 70, y: LY }]);
  ghost = true;
  tLine0 = 0; tLine1 = 0; tTitle = 0; tFade0 = 1e9; tFade1 = 1e9; tSub1 = 1e9; tSub2 = 1e9;

  override setup() {
    this.chapter = this.p('chapter', this.spoken('sawaal') ? '01 / EK SAWAAL' : '');
    this.useBg({ src: 'tg/view.jpg', dark: 0.35, z0: 1.15, z1: 1.0, px0: 0, px1: 0 });
    // the ghost fade waits for its cue words: without them (another language, no at.fade) the title stays solid
    this.ghost = this.p('ghost', true) && (!!this.ctx.params?.at?.fade || this.spoken('dikhe'));
    this.tTitle = this.at('title', 'safety');
    this.tLine0 = Math.min(this.at('line', 'sawaal') - 0.1, this.tTitle - 0.6);
    this.tLine1 = this.tTitle - 0.05;
    if (this.ghost) { this.tFade0 = this.at('fade', 'dikhe'); this.tFade1 = this.at('fadeEnd', 'nahi') + 0.5; this.tSub1 = this.tFade0; }
    else this.tSub1 = this.tTitle + 0.5;
    if (this.p<string>('sub2', this.spoken('kya') ? 'KYA YEH SACH MEIN KAAM KARTI HAI?' : '')) this.tSub2 = this.at('sub2', 'kya');
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t;
    const fade = prog(t, this.tFade0, this.tFade1, ease.inOutCubic);
    c.fillStyle = rgba('ink', 0.62 * (1 - fade) + 0.1); c.fillRect(0, 0, W, 1920);
    mono(c, this.p('kicker', this.spoken('sawaal') ? 'EK SAWAAL' : ''), W / 2, 560, 30, rgba('signal', prog(t, this.ctx.start + 0.1, this.ctx.start + 0.6) * (1 - fade)), 'center', 12);
    display(c, this.p('title', 'SAFETY'), W / 2, 770, 300, t, this.tTitle, { hero: true, width: 125, alpha: 1 - 0.9 * fade, s0: 1.4, dur: 0.3, maxW: W - 80 });
    ringBurst(c, W / 2, 770, t, this.tTitle, 60, 620);
    penStroke(c, this.line, prog(t, this.tLine0, this.tLine1, ease.inOutCubic), rgba('bone', 0.9), 3);
    const s1 = this.p('sub1', this.ghost ? 'JO DIKHE HI NAHI…' : ''), s2 = this.tSub2 < 1e9 ? this.p('sub2', 'KYA YEH SACH MEIN KAAM KARTI HAI?') : '';
    if (s1 && t > this.tSub1) mono(c, s1, W / 2, 1010, 30, rgba('bone', prog(t, this.tSub1, this.tSub1 + 0.4)), 'center', 8);
    if (s2 && t > this.tSub2) mono(c, s2, W / 2, 1090, 26, rgba('signal', prog(t, this.tSub2, this.tSub2 + 0.4)), 'center', 4);
    const slam = t >= this.tTitle ? Math.max(0, 1 - (t - this.tTitle) / 0.25) : 0;
    return { flash: slam * 0.12, shake: [slam * 8, slam * -5] as [number, number], bloom: 0.7 };
  }

  override drawGlow(lb: LineBatch, f: Frame) {
    const t = f.t;
    spark(lb, t, (tt) => penHead(this.line, tt, this.tLine0, this.tLine1), 1.3);
    hotLine(lb, 70, LY, W - 70, LY, prog(t, this.tLine1, this.tLine1 + 0.4) * (0.55 + 0.6 * f.a.vocal), 4);
  }
}
