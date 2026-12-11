// Line-art icon library for the `icons` scene (and anything else that wants a drawn object).
// Every icon lives in a 100x100 box (y down) and is drawn with the plotter pen: `lines` in the main ink,
// `accent` in the theme's signal colour. After it is drawn it keeps moving with its own idle `motion`
// (a pigeon flaps, a kite sways, a drill buzzes, a clock ticks), so a held shot never looks frozen.
// Add an icon: one entry in ICONS, polylines only (use the helpers), keep it inside 6..94.
import { TAU, type V2 } from '../engine/util';

export type Motion = 'none' | 'bob' | 'sway' | 'flap' | 'spin' | 'tick' | 'buzz' | 'pulse' | 'shimmer' | 'drift' | 'rise';
export type IconDef = { lines: V2[][]; accent: V2[][]; motion: Motion; pivot?: [number, number]; apivot?: [number, number] };

// ------------------------------------------------------------------ helpers (box units)
const P = (...n: number[]): V2[] => { const o: V2[] = []; for (let i = 0; i + 1 < n.length; i += 2) o.push({ x: n[i]!, y: n[i + 1]! }); return o; };
const arc = (cx: number, cy: number, r: number, a0 = 0, a1 = TAU, n = 28, ry = r): V2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * ry }; });
const rect = (x: number, y: number, w: number, h: number): V2[] => P(x, y, x + w, y, x + w, y + h, x, y + h, x, y);
const rrect = (x: number, y: number, w: number, h: number, r: number): V2[] => [
  ...arc(x + w - r, y + r, r, -Math.PI / 2, 0, 6), ...arc(x + w - r, y + h - r, r, 0, Math.PI / 2, 6),
  ...arc(x + r, y + h - r, r, Math.PI / 2, Math.PI, 6), ...arc(x + r, y + r, r, Math.PI, Math.PI * 1.5, 6), { x: x + w - r, y }];
const bez = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, n = 16): V2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const u = i / n, a = (1 - u) ** 2, b = 2 * u * (1 - u), c = u * u; return { x: a * x0 + b * cx + c * x1, y: a * y0 + b * cy + c * y1 }; });
const range = (n: number, f: (i: number) => V2[]): V2[][] => Array.from({ length: n }, (_, i) => f(i));
const wave = (x0: number, x1: number, y: number, amp: number, k: number, ph = 0, n = 40): V2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const x = x0 + ((x1 - x0) * i) / n; return { x, y: y + Math.sin((i / n) * k * TAU + ph) * amp }; });
const person = (cx: number, top: number, h: number): V2[][] => {
  const r = h * 0.13, neck = top + r * 2, hip = top + h * 0.62, foot = top + h;
  return [arc(cx, top + r, r, -Math.PI / 2, Math.PI * 1.5, 20), P(cx, neck, cx, hip), P(cx - h * 0.2, neck + h * 0.2, cx, neck + h * 0.07, cx + h * 0.2, neck + h * 0.2),
    P(cx - h * 0.16, foot, cx, hip, cx + h * 0.16, foot)];
};

// ------------------------------------------------------------------ the icons
export const ICONS: Record<string, IconDef> = {
  building: { motion: 'rise', pivot: [50, 94],
    lines: [rect(30, 14, 40, 80), P(50, 14, 50, 4), P(8, 94, 92, 94), rect(42, 80, 16, 14)],
    accent: [...range(5, (r) => P(37, 22 + r * 11, 45, 22 + r * 11)), ...range(5, (r) => P(55, 22 + r * 11, 63, 22 + r * 11))] },
  balcony: { motion: 'bob',
    lines: [rect(30, 12, 40, 52), P(50, 12, 50, 64), P(8, 64, 92, 64, 92, 72, 8, 72, 8, 64), P(10, 40, 90, 40), ...range(11, (i) => P(12 + i * 7.6, 40, 12 + i * 7.6, 64))],
    accent: [P(70, 33, 82, 33, 80, 40, 72, 40, 70, 33), [...bez(76, 33, 70, 26, 66, 20), ...bez(66, 20, 74, 22, 76, 33)], [...bez(76, 33, 82, 24, 86, 20), ...bez(86, 20, 84, 28, 76, 33)]] },
  window: { motion: 'none',
    lines: [rect(18, 10, 64, 76), P(50, 10, 50, 86), P(18, 48, 82, 48), P(12, 90, 88, 90, 88, 86, 12, 86, 12, 90)],
    accent: [P(26, 20, 38, 32), P(58, 20, 74, 36), P(64, 20, 74, 30)] },
  grill: { motion: 'shimmer', // the invisible grill: thin steel wires across an opening
    lines: [rect(16, 8, 68, 84), P(10, 92, 90, 92)],
    accent: range(9, (i) => P(23 + i * 6.8, 10, 23 + i * 6.8, 90)) },
  child: { motion: 'bob', pivot: [50, 94],
    lines: [...person(50, 20, 72), P(30, 94, 70, 94)], accent: [arc(80, 66, 6, 0, TAU, 14), P(74, 84, 86, 84)] },
  family: { motion: 'bob', pivot: [50, 94],
    lines: [...person(28, 10, 84), ...person(72, 14, 80), ...person(50, 46, 48)], accent: [P(20, 94, 80, 94)] },
  pigeon: { motion: 'flap', apivot: [48, 50],
    lines: [[...bez(20, 58, 40, 76, 70, 62), ...bez(70, 62, 82, 54, 78, 40)], arc(74, 34, 8, 0, TAU, 18), P(82, 33, 92, 36, 82, 38), P(20, 58, 6, 52, 10, 64, 20, 58), P(56, 70, 52, 84), P(62, 68, 62, 84)],
    accent: [[...bez(48, 50, 34, 20, 18, 26), ...bez(18, 26, 32, 40, 48, 50)], P(28, 30, 38, 40)] },
  kite: { motion: 'sway', pivot: [50, 80],
    lines: [P(50, 6, 80, 38, 50, 78, 20, 38, 50, 6), P(50, 6, 50, 78), P(20, 38, 80, 38)],
    accent: [[...bez(50, 78, 30, 86, 44, 94), ...bez(44, 94, 60, 98, 70, 92)], P(38, 84, 44, 88, 40, 92), P(56, 92, 62, 96, 60, 90)] },
  drill: { motion: 'buzz',
    lines: [rrect(30, 26, 50, 22, 6), P(58, 48, 64, 82, 78, 82, 74, 48), P(54, 52, 52, 60), rect(80, 32, 6, 10)],
    accent: [P(30, 37, 8, 37), P(28, 31, 24, 43, 20, 31, 16, 43, 12, 31)] },
  anchor: { motion: 'pulse', // an anchor bolt set into concrete
    lines: [P(20, 6, 20, 94), ...range(8, (i) => P(20, 10 + i * 11, 8, 18 + i * 11)), rect(24, 38, 8, 24), P(32, 50, 92, 50)],
    accent: [P(40, 44, 40, 56), P(48, 44, 48, 56), P(56, 44, 56, 56), P(64, 44, 64, 56), P(72, 44, 72, 56), P(20, 46, 84, 46), P(20, 54, 84, 54)] },
  shield: { motion: 'pulse',
    lines: [[...P(50, 6, 86, 18, 86, 46), ...bez(86, 46, 82, 78, 50, 94), ...bez(50, 94, 18, 78, 14, 46), ...P(14, 18, 50, 6)]],
    accent: [P(32, 50, 45, 63, 70, 36)] },
  rust: { motion: 'shimmer',
    lines: [rect(10, 40, 80, 20), P(10, 46, 90, 46)],
    accent: [arc(28, 52, 5, 0, TAU, 12), arc(52, 50, 3, 0, TAU, 10), arc(70, 54, 4, 0, TAU, 12), [...bez(40, 60, 42, 72, 38, 80)], [...bez(64, 60, 66, 70, 62, 76)]] },
  spanner: { motion: 'sway', pivot: [50, 50],
    lines: [[...arc(24, 24, 14, Math.PI * 0.25, Math.PI * 1.85, 22), ...P(30, 18, 30, 28, 22, 32), ...P(34, 38, 80, 84), ...arc(84, 80, 6, Math.PI * 0.75, Math.PI * 1.75 + TAU * 0.5, 10), ...P(86, 74, 40, 28)]],
    accent: [P(66, 62, 74, 70)] },
  home: { motion: 'none', lines: [P(10, 48, 50, 12, 90, 48), P(20, 40, 20, 90, 80, 90, 80, 40), rect(42, 62, 16, 28)], accent: [rect(60, 52, 12, 12), P(66, 52, 66, 64), P(60, 58, 72, 58)] },
  plant: { motion: 'sway', pivot: [50, 66],
    lines: [P(32, 66, 68, 66, 62, 94, 38, 94, 32, 66), P(50, 66, 50, 30)],
    accent: [[...bez(50, 52, 30, 50, 24, 34), ...bez(24, 34, 42, 34, 50, 52)], [...bez(50, 44, 70, 42, 76, 24), ...bez(76, 24, 56, 26, 50, 44)], [...bez(50, 30, 44, 16, 50, 6), ...bez(50, 6, 56, 16, 50, 30)]] },
  sun: { motion: 'spin', apivot: [50, 50], lines: [arc(50, 50, 18, 0, TAU, 30)], accent: range(10, (i) => { const a = (i / 10) * TAU; return P(50 + Math.cos(a) * 26, 50 + Math.sin(a) * 26, 50 + Math.cos(a) * 40, 50 + Math.sin(a) * 40); }) },
  rain: { motion: 'drift',
    lines: [[...arc(34, 44, 14, Math.PI * 0.5, Math.PI * 1.5, 12), ...arc(50, 32, 18, Math.PI, TAU, 16), ...arc(70, 44, 12, Math.PI * 1.5, Math.PI * 2.5, 12), ...P(34, 58)]],
    accent: range(5, (i) => P(30 + i * 10, 68 + (i % 2) * 6, 26 + i * 10, 80 + (i % 2) * 6)) },
  clock: { motion: 'tick', apivot: [50, 50], lines: [arc(50, 50, 40, 0, TAU, 40), ...range(12, (i) => { const a = (i / 12) * TAU; return P(50 + Math.cos(a) * 34, 50 + Math.sin(a) * 34, 50 + Math.cos(a) * 38, 50 + Math.sin(a) * 38); })], accent: [P(50, 50, 50, 22), P(50, 50, 68, 50)] },
  rupee: { motion: 'pulse', lines: [arc(50, 50, 40, 0, TAU, 40)], accent: [P(34, 28, 66, 28), P(34, 40, 66, 40), [...P(34, 28, 46, 28), ...arc(46, 40, 12, -Math.PI / 2, Math.PI / 2, 12), ...P(46, 52, 36, 52, 60, 76)]] },
  phone: { motion: 'buzz', lines: [rrect(32, 8, 36, 84, 7), P(44, 16, 56, 16), arc(50, 82, 3, 0, TAU, 10)], accent: [arc(50, 50, 30, -0.5, 0.5, 8).map((p) => ({ x: p.x + 8, y: p.y })), arc(50, 50, 40, -0.45, 0.45, 8).map((p) => ({ x: p.x + 8, y: p.y }))] },
  check: { motion: 'pulse', lines: [arc(50, 50, 40, 0, TAU, 40)], accent: [P(30, 52, 44, 66, 72, 36)] },
  cross: { motion: 'pulse', lines: [arc(50, 50, 40, 0, TAU, 40)], accent: [P(34, 34, 66, 66), P(66, 34, 34, 66)] },
  cat: { motion: 'bob', pivot: [50, 90],
    lines: [[...P(26, 30, 28, 10, 40, 22), ...bez(40, 22, 50, 20, 60, 22), ...P(72, 10, 74, 30), ...bez(74, 30, 80, 56, 50, 62), ...bez(50, 62, 20, 56, 26, 30)], [...bez(36, 62, 30, 88, 50, 90), ...bez(50, 90, 70, 88, 64, 62)]],
    accent: [arc(40, 38, 3, 0, TAU, 8), arc(60, 38, 3, 0, TAU, 8), P(14, 44, 34, 46), P(14, 52, 34, 50), P(86, 44, 66, 46), P(86, 52, 66, 50)] },
  clothes: { motion: 'sway', pivot: [50, 20],
    lines: [P(6, 20, 94, 20), P(6, 14, 6, 94), P(94, 14, 94, 94)],
    accent: [P(18, 20, 14, 30, 20, 32, 20, 56, 40, 56, 40, 32, 46, 30, 42, 20, 36, 24, 24, 24, 18, 20), P(56, 20, 56, 60, 66, 60, 68, 40, 70, 60, 80, 60, 80, 20, 56, 20)] },
  cable: { motion: 'shimmer', lines: [P(6, 30, 94, 30), P(6, 70, 94, 70)], accent: [wave(6, 94, 50, 10, 4), wave(6, 94, 50, 10, 4, Math.PI)] },
  measure: { motion: 'none', lines: [rrect(10, 30, 50, 40, 6), arc(35, 50, 10, 0, TAU, 18), P(60, 58, 94, 58, 94, 66, 60, 66)], accent: range(7, (i) => P(64 + i * 5, 58, 64 + i * 5, 62 - (i % 2) * 2)) },
  badge: { motion: 'pulse', lines: [arc(50, 40, 28, 0, TAU, 36), P(36, 62, 28, 92, 42, 84, 50, 94), P(64, 62, 72, 92, 58, 84, 50, 94)], accent: [arc(50, 40, 18, 0, TAU, 28)] },
  lock: { motion: 'pulse', lines: [rrect(22, 44, 56, 46, 6), [...P(34, 44, 34, 30), ...arc(50, 30, 16, Math.PI, TAU, 16), ...P(66, 30, 66, 44)]], accent: [arc(50, 62, 5, 0, TAU, 12), P(50, 67, 50, 78)] },
  wind: { motion: 'drift', lines: [], accent: [[...P(8, 36, 64, 36), ...arc(64, 26, 10, Math.PI / 2, -Math.PI * 0.9, 14)], [...P(8, 52, 80, 52), ...arc(80, 62, 10, -Math.PI / 2, Math.PI * 0.9, 14)], [...P(20, 70, 56, 70)]] },
  stairs: { motion: 'none', lines: [P(10, 90, 10, 78, 26, 78, 26, 64, 42, 64, 42, 50, 58, 50, 58, 36, 74, 36, 74, 22, 90, 22), P(10, 90, 90, 90)], accent: [P(14, 62, 80, 14), ...range(5, (i) => P(18 + i * 16, 78 - i * 14, 18 + i * 16, 54 - i * 14))] },
};
export const ICON_NAMES = Object.keys(ICONS);
