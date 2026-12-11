// TEMPLATE story: one "picture" of a cartoon story reel (owner, 5 Dec 2026: story reels with characters drawn in code).
// A panel in the middle of a black frame (title bar above, captions below, like story reels), showing a drawn set
// with the Top Grills family acting the line: people pop in on their cue words, change pose / face on cue, hold
// props, think in bubbles (with icons), and the camera pushes slowly. A story reel = many short story scenes (one per
// 2–4 s of voice), so the picture changes with every phrase.
// params: set (balcony|living|building|city|kitchen), time (day|sunset|night), grill (none|iron|invisible),
//   cast: [{ who, x (0..1), pose, face, flip?, talk?, hold?, scale?, at?, enter? (pop|left|right|none),
//            changes?: [{ at, pose?, face? }], walkTo? (0..1) }],
//   props: [{ prop, x, y (0..1), size?, at? }], bubble: { who (cast index), kind (think|say), icons?: [], text?, at? },
//   fx: none|fire|rain|hearts|sparkle|shock, camera: push|pull|pan|none, focus (0..1)
//   story (from spec.story via the timeline): { title, accent: [words] }
import type { Frame } from '../engine/scene';
import { TgPlate, wordAt, prog, ease, clamp, lerp, W, HEX, F, font, TAU, mkPath, penStroke } from './tg-kit';
import { drawPerson, blendPose, handPos, POSES, type Who, type Face, type PoseName, type Pose } from './_people';
import { drawSet, drawProp, type SetName, type Time, type Grill, type PropName } from './_sets';
import { ICONS } from './_icons';

const PX = 0, PY = 380, PW = 1080, PH = 960, FLOOR = 0.93;
type Change = { at: string; pose?: PoseName; face?: Face };
type Cast = { who: Who; x: number; pose?: PoseName; face?: Face; flip?: boolean; talk?: boolean; hold?: PropName; scale?: number; at?: string; enter?: 'pop' | 'left' | 'right' | 'none'; changes?: Change[]; walkTo?: number; y?: number };
type Prop = { prop: PropName; x: number; y: number; size?: number; at?: string };
type Bubble = { who?: number; kind?: 'think' | 'say'; icons?: string[]; text?: string; at?: string };

export default class TgStory extends TgPlate {
  cast: Cast[] = [];
  t0s: number[] = [];
  chg: { t: number; pose?: PoseName; face?: Face }[][] = [];
  props: Prop[] = [];
  pt: number[] = [];
  bubble: Bubble | null = null;
  bt = 1e9;

  private cue(q: string | undefined, dflt: number) {
    if (!q) return dflt;
    try { return wordAt(this.ctx.lyrics, q, this.ctx.start); } catch { return dflt; }
  }

  override setup() {
    this.brackets = false; this.embers = false; this.ticker = false; this.chapter = ''; this.bg = null; this.drawnBg = false;
    this.cast = this.p<Cast[]>('cast', [{ who: 'dad', x: 0.5, pose: 'stand', face: 'smile' }]).slice(0, 5);
    const s0 = this.ctx.start;
    this.cast.forEach((k, i) => {
      this.t0s.push(this.cue(k.at, s0 - 1 + i * 0)); // no cue: already there when the picture cuts in
      this.chg.push((k.changes ?? []).map((ch) => ({ t: this.cue(ch.at, s0 + 0.5), pose: ch.pose, face: ch.face })).sort((a, b) => a.t - b.t));
    });
    this.props = this.p<Prop[]>('props', []);
    this.pt = this.props.map((p) => this.cue(p.at, s0 - 1));
    this.bubble = this.p<Bubble | null>('bubble', null);
    if (this.bubble) this.bt = this.cue(this.bubble.at, s0 + 0.3);
  }

  /** pose + face of cast member i at time t (pose changes blend over 0.3 s) */
  state(i: number, t: number): { pose: Pose; face: Face } {
    const k = this.cast[i]!;
    let pose: Pose = POSES[k.pose ?? 'stand'], face: Face = k.face ?? 'smile';
    for (const ch of this.chg[i]!) {
      if (t < ch.t) break;
      if (ch.pose) pose = blendPose(pose, POSES[ch.pose], ease.inOutCubic(clamp((t - ch.t) / 0.3)));
      if (ch.face) face = ch.face;
    }
    return { pose, face };
  }

  draw(c: CanvasRenderingContext2D, f: Frame) {
    const t = f.t, lt = t - this.ctx.start, dur = this.ctx.end - this.ctx.start;
    c.fillStyle = '#0B0B0C'; c.fillRect(0, 0, W, 1920);
    this.titleBar(c);
    // ---- the picture
    c.save();
    c.beginPath(); c.rect(PX, PY, PW, PH); c.clip();
    c.translate(PX, PY);
    const cam = this.p<string>('camera', 'push'), fx0 = this.p<number>('focus', 0.5) * PW;
    const p = ease.inOutQuad(clamp(lt / Math.max(1, dur)));
    const z = cam === 'push' ? 1 + 0.07 * p : cam === 'pull' ? 1.08 - 0.07 * p : cam === 'pan' ? 1.08 : 1;
    const pan = cam === 'pan' ? lerp(-30, 30, p) : 0;
    c.translate(fx0, PH * 0.6); c.scale(z, z); c.translate(-fx0 + pan, -PH * 0.6);
    drawSet(c, this.p<SetName>('set', 'balcony'), this.p<Time>('time', 'sunset'), this.p<Grill>('grill', 'none'), PW, PH, t);
    // props on the ground / in the air
    this.props.forEach((pr, i) => {
      const k = prog(t, this.pt[i]!, this.pt[i]! + 0.3, ease.outBack); if (k <= 0) return;
      c.save(); c.translate(pr.x * PW, pr.y * PH); c.scale(k, k); drawProp(c, pr.prop, 0, 0, pr.size ?? 90, t); c.restore();
    });
    // people, back to front (smaller = further)
    const order = this.cast.map((_, i) => i).sort((a, b) => (this.cast[a]!.y ?? FLOOR) - (this.cast[b]!.y ?? FLOOR));
    const heads: { x: number; y: number }[] = [];
    for (const i of order) {
      const k = this.cast[i]!, t0 = this.t0s[i]!, { pose, face } = this.state(i, t);
      const enter = k.enter ?? 'pop';
      const a = prog(t, t0, t0 + 0.35, ease.outBack);
      if (a <= 0) { heads[i] = { x: k.x * PW, y: PH * 0.3 }; continue; }
      let x = k.x * PW;
      if (k.walkTo !== undefined) x = lerp(k.x, k.walkTo, ease.inOutQuad(clamp((t - t0) / Math.max(0.8, this.ctx.end - t0 - 0.3)))) * PW;
      if (enter === 'left') x -= (1 - a) * 500; else if (enter === 'right') x += (1 - a) * 500;
      const y = (k.y ?? FLOOR) * PH;
      const sc = (k.scale ?? 1) * (y / (FLOOR * PH)) ** 1.4;
      c.save();
      if (enter === 'pop' && a < 1) { c.translate(x, y); c.scale(1, a); c.translate(-x, -y); }
      const walking = k.walkTo !== undefined && t < this.ctx.end - 0.3;
      const d = { who: k.who, x, y, scale: sc, pose, face, flip: k.flip, t, talk: k.talk, seed: i * 1.7 + 1, walking };
      drawPerson(c, d);
      if (k.hold) { const hpos = handPos(d); drawProp(c, k.hold, k.flip ? 2 * x - hpos.x : hpos.x, hpos.y - 10 * sc, 70 * sc, t); }
      c.restore();
      heads[i] = { x, y: y - 440 * sc * 0.95 };
    }
    // thought / speech bubble
    if (this.bubble) this.drawBubble(c, this.bubble, heads[this.bubble.who ?? 0] ?? { x: PW / 2, y: PH * 0.3 }, t);
    this.fx(c, this.p<string>('fx', 'none'), t, lt, heads);
    // warm light + soft vignette over the picture
    const vg = c.createRadialGradient(PW / 2, PH * 0.5, PH * 0.3, PW / 2, PH * 0.5, PH * 0.85);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,6,4,0.35)'); c.fillStyle = vg; c.fillRect(-100, -100, PW + 200, PH + 200);
    c.restore();
    return { bloom: 0.35 };
  }

  titleBar(c: CanvasRenderingContext2D) {
    const st = this.p<{ title?: string; accent?: string[] } | null>('story', null);
    if (!st?.title) return;
    const acc = new Set((st.accent ?? []).map((w) => w.toLowerCase()));
    c.save(); c.font = font(F.archivo(110, 800), 50); c.textBaseline = 'middle';
    const words = st.title.split(/\s+/), sp = c.measureText(' ').width;
    const total = words.reduce((s, w) => s + c.measureText(w).width, 0) + sp * (words.length - 1);
    let x = W / 2 - total / 2;
    c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 10;
    for (const w of words) { c.fillStyle = acc.has(w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')) || acc.has(w.toLowerCase()) ? '#FFC83D' : '#FFFFFF'; c.fillText(w, x, PY - 48); x += c.measureText(w).width + sp; }
    c.restore();
  }

  drawBubble(c: CanvasRenderingContext2D, b: Bubble, head: { x: number; y: number }, t: number) {
    const k = prog(t, this.bt, this.bt + 0.4, ease.outBack); if (k <= 0) return;
    const right = head.x < PW * 0.55, bx = clamp(head.x + (right ? 230 : -230), 220, PW - 220), by = clamp(head.y - 170, 150, PH * 0.45);
    const R = 150;
    c.save(); c.strokeStyle = '#2B2118'; c.lineWidth = 5; c.fillStyle = '#FFFBF2';
    // trail dots / tail
    if ((b.kind ?? 'think') === 'think') for (const [q, r] of [[0.25, 14], [0.5, 20]] as [number, number][]) { c.beginPath(); c.arc(lerp(head.x + (right ? 60 : -60), bx, q * k), lerp(head.y - 40, by + R * 0.7, q * k), r * k, 0, TAU); c.fill(); c.stroke(); }
    c.translate(bx, by); c.scale(k, k);
    c.beginPath();
    if ((b.kind ?? 'think') === 'think') for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; c.moveTo(Math.cos(a) * R * 1.05 + R * 0.38, Math.sin(a) * R * 0.78); c.arc(Math.cos(a) * R * 1.05, Math.sin(a) * R * 0.78, R * 0.38, 0, TAU); }
    else { c.ellipse(0, 0, R * 1.3, R * 0.85, 0, 0, TAU); }
    c.fill(); c.stroke();
    c.beginPath(); c.ellipse(0, 0, R * 1.2, R * 0.75, 0, 0, TAU); c.fill();
    // contents: icons drawn with the pen, or short text
    const icons = (b.icons ?? []).filter((n) => ICONS[n]).slice(0, 3);
    if (icons.length) {
      const sz = icons.length === 1 ? 200 : icons.length === 2 ? 155 : 118, gap = sz * 1.02;
      icons.forEach((n, j) => {
        const d = ICONS[n]!, ox = (j - (icons.length - 1) / 2) * gap - sz / 2, oy = -sz / 2, s = sz / 100;
        const all = [...d.lines.map((pp) => [pp, '#2B2118'] as const), ...d.accent.map((pp) => [pp, '#E2563B'] as const)];
        all.forEach(([pp, col], m) => { const path = mkPath(pp.map((q) => ({ x: ox + q.x * s, y: oy + q.y * s }))); penStroke(c, path, (t - this.bt - 0.15 - j * 0.15 - m * 0.04) / 0.35, col, Math.max(5, sz * 0.05)); });
      });
    } else if (b.text) {
      c.fillStyle = '#2B2118'; c.font = font(F.archivo(110, 800), 54); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(b.text, 0, 4);
    }
    c.restore();
  }

  fx(c: CanvasRenderingContext2D, kind: string, t: number, lt: number, heads: { x: number; y: number }[]) {
    if (kind === 'fire') {
      const g = c.createLinearGradient(0, PH, 0, PH * 0.35); g.addColorStop(0, 'rgba(255,90,20,0.55)'); g.addColorStop(1, 'rgba(255,90,20,0)'); c.fillStyle = g; c.fillRect(0, 0, PW, PH);
      for (let i = 0; i < 26; i++) {
        const x = (i / 25) * PW, hh = 120 + 90 * Math.sin(t * 7 + i * 1.9) + 60 * Math.sin(t * 13 + i), w = 70;
        for (const [col, s] of [['#E8401C', 1], ['#FF9A1F', 0.7], ['#FFE07A', 0.4]] as [string, number][]) {
          c.fillStyle = col; c.beginPath(); c.moveTo(x - w * s, PH); c.quadraticCurveTo(x - w * s * 0.6, PH - hh * s * 0.6, x + Math.sin(t * 5 + i) * 12, PH - hh * s); c.quadraticCurveTo(x + w * s * 0.6, PH - hh * s * 0.6, x + w * s, PH); c.fill();
        }
      }
      for (let i = 0; i < 6; i++) { const k = ((t * 0.25 + i / 6) % 1), x = PW * (0.15 + 0.7 * ((i * 0.37) % 1)); c.fillStyle = `rgba(60,55,55,${0.45 * (1 - k)})`; c.beginPath(); c.arc(x + Math.sin(t + i) * 30, PH * (0.75 - 0.75 * k), 60 + 120 * k, 0, TAU); c.fill(); }
    } else if (kind === 'rain') {
      c.strokeStyle = 'rgba(200,220,255,0.55)'; c.lineWidth = 2.5;
      for (let i = 0; i < 90; i++) { const x = (i * 97) % PW, y = ((t * 900 + i * 173) % (PH + 100)) - 50; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 8, y + 34); c.stroke(); }
    } else if (kind === 'hearts' || kind === 'sparkle') {
      for (let i = 0; i < 12; i++) {
        const k = ((lt * 0.5 + i / 12) % 1), x = PW * (0.1 + 0.8 * ((i * 0.41) % 1)) + Math.sin(t * 2 + i) * 20, y = PH * (0.8 - 0.6 * k), s = 18 + 10 * Math.sin(i);
        c.globalAlpha = Math.sin(k * Math.PI);
        if (kind === 'hearts') { c.fillStyle = '#E94F6B'; c.beginPath(); c.moveTo(x, y + s * 0.4); c.bezierCurveTo(x - s, y - s * 0.3, x - s * 0.4, y - s, x, y - s * 0.4); c.bezierCurveTo(x + s * 0.4, y - s, x + s, y - s * 0.3, x, y + s * 0.4); c.fill(); }
        else { c.fillStyle = '#FFE38A'; c.beginPath(); for (let j = 0; j < 8; j++) { const a = (j / 8) * TAU, r = j % 2 ? s * 0.3 : s; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.fill(); }
        c.globalAlpha = 1;
      }
    } else if (kind === 'shock') {
      const h = heads.find(Boolean) ?? { x: PW / 2, y: PH * 0.3 };
      c.strokeStyle = '#2B2118'; c.lineWidth = 6; c.lineCap = 'round';
      const k = 0.8 + 0.2 * Math.sin(t * 20);
      for (const a of [-2.4, -1.9, -1.2, -0.7]) { c.beginPath(); c.moveTo(h.x + Math.cos(a) * 120, h.y + Math.sin(a) * 120); c.lineTo(h.x + Math.cos(a) * 120 * (1 + 0.35 * k), h.y + Math.sin(a) * 120 * (1 + 0.35 * k)); c.stroke(); }
    }
  }
}
