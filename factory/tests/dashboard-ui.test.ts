// Checks the dashboard's phone-first pass (14 Dec 2026) without starting the server:
// the slim reel lists the menu badges and the Reels page poll, the phone menu, and the CSS rules that keep every
// page usable on a phone (44 px taps, 16 px inputs so iPhone does not zoom, nothing wider than the screen, calm palette).
// Run: bun factory/tests/dashboard-ui.test.ts
import fs from 'node:fs';
import path from 'node:path';
import { reelCard, reelIds, reelListView } from '../dashboard/reel-lists';
import { NAV, TABBAR } from '../dashboard/nav';

let pass = 0, fail = 0;
const ok = (cond: unknown, name: string) => { if (cond) pass++; else { fail++; console.log(`FAIL  ${name}`); } };
const DIR = path.join(import.meta.dir, '..', 'dashboard');
const read = (f: string) => fs.readFileSync(path.join(DIR, f), 'utf8');

// ── slim reel lists ───────────────────────────────────────────────────────────
const big = {
  id: 'r1', title: 'Reel one', status: 'ready', createdAt: '2026-12-14T10:00:00Z', durationSec: 48, topic: 't', kind: 'clips',
  clipCount: 6, files: { instagram: 'instagram.mp4' }, draft: false, post: { caption: 'c' },
  stills: ['a.jpg', 'b.jpg', 'c.jpg'],
  scorecard: { overall: 5, label: 'Excellent', verdict: 'ok', beats: new Array(40).fill({ note: 'x'.repeat(200) }) },
  predicted: { overall: 4.6, reasons: ['long', 'list'] },
  script: 'x'.repeat(5000), flow: { shots: new Array(10).fill({ prompt: 'y'.repeat(800) }) }, history: new Array(30).fill({ at: 'now' }),
};
const plain = { id: 'r2', title: 'Reel two', status: 'approved', stills: [] };

ok(JSON.stringify(reelIds([big, plain])) === JSON.stringify([{ id: 'r1', status: 'ready' }, { id: 'r2', status: 'approved' }]), 'ids view: only id + status');
const card = reelCard(big);
ok(card.stills.length === 1 && card.stills[0] === 'a.jpg', 'card: first still only');
ok(card.scorecard && Object.keys(card.scorecard).sort().join() === 'label,overall,verdict', 'card: scorecard keeps overall, label, verdict');
ok(card.predicted && Object.keys(card.predicted).join() === 'overall', 'card: predicted keeps overall');
ok(!('script' in card) && !('flow' in card) && !('history' in card), 'card: no script, Flow shots or history');
ok(card.files?.instagram === 'instagram.mp4' && card.post?.caption === 'c' && card.clipCount === 6, 'card: keeps downloads, post and clip count');
const c2 = reelCard(plain);
ok(!('scorecard' in c2) && !('predicted' in c2) && Array.isArray(c2.stills), 'card: no scorecard keys when the reel has none');
ok(reelListView([big], null)[0] === big, 'no view: the full list, unchanged');
ok(reelListView([big], 'unknown')[0] === big, 'unknown view: the full list');
ok(JSON.stringify(reelListView([big], 'list')).length < JSON.stringify([big]).length / 5, 'list view is far smaller than the full list');
ok(reelListView([], 'ids').length === 0 && reelListView([], 'list').length === 0, 'empty lists stay empty');

// ── phone menu ────────────────────────────────────────────────────────────────
const ids = NAV.map((n) => n.id);
ok(new Set(ids).size === ids.length, 'menu: no page twice');
ok(TABBAR.length === 4 && TABBAR.every((id) => ids.includes(id)), 'bottom bar: four pages, all in the menu');
ok(NAV.every((n) => n.label && n.group && n.icon), 'menu: every page has a label, group and icon');
ok(NAV.filter((n) => TABBAR.includes(n.id)).every((n) => (n.short ?? n.label).length <= 9), 'bottom bar: names short enough for a 375 px phone');
const ui = read('ui.tsx');
ok(NAV.every((n) => new RegExp(`\\b${n.icon}\\s*:`).test(ui)), 'menu: every icon exists in ui.tsx');
const app = read('app.tsx');
ok(/\/reels\?view=ids/.test(app) && !/useApi\(\s*'\/reels'\s*,/.test(app), 'badges poll the small ids view, not the full list');
ok(/className="tabbar"/.test(app) && /className="topbar"/.test(app) && /menu-sheet/.test(app), 'app has the phone top bar, bottom bar and menu sheet');

// ── pages ─────────────────────────────────────────────────────────────────────
const pages = read('pages.tsx');
ok(!/window\.confirm\(/.test(pages), 'no browser confirm boxes: paid actions use the dashboard dialog');
ok(/\/reels\?view=list/.test(pages), 'Reels page loads the slim list');
ok(/decide-bar/.test(pages), 'reel page has the phone decision bar');
ok(!/--err\b/.test(pages + read('styles.css')), 'no undefined --err colour (use --bad)');

// ── CSS: phone + touch rules ──────────────────────────────────────────────────
const css = read('styles.css');
const touch = css.slice(css.indexOf('PHONE + TOUCH PASS'));
ok(css.includes('PHONE + TOUCH PASS'), 'phone + touch section exists');
ok(/@media \(pointer: coarse\), \(max-width: 860px\)/.test(touch), 'touch rules cover phones and touch screens');
ok(/\.btn, a\.btn \{[^}]*min-height: 44px/.test(touch) && /\.btn\.sm \{[^}]*min-height: 44px/.test(touch), 'buttons are at least 44 px on touch');
ok(/\.input, \.select, \.textarea \{[^}]*font-size: 16px/.test(touch), 'inputs use 16 px text on touch (no iPhone zoom)');
ok(/\.seg\.seg4 \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/.test(touch) && /\.seg\.seg3, \.seg\.seg4 \{ min-width: 0/.test(touch), 'four-way switch fits a phone (2 columns, no min width)');
ok(/\.chip\.tag button \{ width: 44px; height: 44px/.test(touch), 'tag remove buttons are 44 px on touch');
ok(/env\(safe-area-inset-bottom/.test(touch), 'bottom bar keeps clear of the iPhone home bar');
for (const c of ['#18191b', '#282a2d']) ok(css.toLowerCase().includes(c), `palette colour ${c} is used`);

// ── index.html ────────────────────────────────────────────────────────────────
const html = read('index.html');
ok(/viewport-fit=cover/.test(html), 'viewport reaches under the notch (safe areas handled in CSS)');
ok(/name="theme-color" content="#18191b"/i.test(html), 'phone browser bar uses carbon');
ok(!/href="\/[^/"]/.test(html.replace(/<script[\s\S]*?<\/script>/g, '')), 'links are relative (Bun bundles index.html)');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
