// Checks the motion cards (scripts/motion_cards.mjs + the Creator Motion 70 skill in .agents/skills/creator_motion_70):
// the design list, the brand theme, the edit.json checks, and (when a browser is on the PC) one drawn card.
// Run: bun factory/tests/motion-cards.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-ignore: plain JS module
import { MOTION_DIR, MOTION_THEMES, MOTION_RETIRED, MOTION_REAL_ONLY, motionRegistry, motionSamples, motionBox, motionTexts, themedProps, validateMotion, renderMotion } from '../../scripts/motion_cards.mjs';

let pass = 0, fail = 0;
const ok = (cond: unknown, name: string) => { if (cond) pass++; else { fail++; console.log(`FAIL  ${name}`); } };
const reg = motionRegistry();
const v = (list: unknown) => validateMotion(list);

// the skill is installed where Antigravity looks for project skills, with its pages, sounds and fonts
ok(fs.existsSync(path.join(MOTION_DIR, 'SKILL.md')) && /reel factory/i.test(fs.readFileSync(path.join(MOTION_DIR, 'SKILL.md'), 'utf8')), 'skill: SKILL.md with the factory note');
ok(Object.keys(reg).length === 77, `skill: 77 designs (${Object.keys(reg).length})`);
ok(Object.values(reg).every((d: any) => !d.meta?.sfx || fs.existsSync(path.join(MOTION_DIR, 'assets', 'sfx', d.meta.sfx))), 'skill: every paired sound effect is there');
ok(fs.existsSync(path.join(MOTION_DIR, 'assets', 'vendor', 'gsap.min.js')) && fs.existsSync(path.join(MOTION_DIR, 'assets', 'fonts', 'Poppins-Bold.ttf')), 'skill: GSAP and fonts bundled');
const core = fs.readFileSync(path.join(MOTION_DIR, 'scripts', 'templates', 'core.js'), 'utf8');
ok(/top_grills:\s*\{[\s\S]*?#C5A572[\s\S]*?#F2EFE9/.test(core) && MOTION_THEMES[0] === 'top_grills', 'theme: top_grills uses the brand palette and is the default');
const packs = fs.readdirSync(path.join(MOTION_DIR, 'scripts', 'templates', 'packs')).map((f) => fs.readFileSync(path.join(MOTION_DIR, 'scripts', 'templates', 'packs', f), 'utf8')).join('\n');
ok(['REAL-TIME COUNT', 'AUDIT VERDICT', 'ACCURACY SCORE', 'ANALYTICS', 'EXCLUSIVE', 'TOTAL COST'].every((t) => !packs.includes(`>${t}<`) && packs.includes(`?? "${t}"`)), 'designs: fixed labels are props now');
ok(reg.DC01_split_flap_counter.defaults.title === 'REAL-TIME COUNT' && reg.DC05_before_after_toggle.defaults.afterTag === 'AFTER', 'registry: the new label props are listed');

// a full, valid card
const counter = { design: 'DC01_split_flap_counter', at: 12, until: 15, zone: 'upper_card', props: { tape: 'PULL TEST', title: '', label: 'KGF EACH CABLE', from: 0, to: 430, suffix: '', digits: 3 } };
ok(v([counter]).errors.length === 0 && v([counter]).kinds[0] === 'data_charts', 'valid card: no errors, its family is the kind');
ok(v(undefined).errors.length === 0 && v('x').errors.length === 1, 'no motion is fine; a non-list is refused');
ok(motionSamples(counter).length === 0, 'samples: none left when every word is set');
const lazy = v([{ design: 'DC01_split_flap_counter', at: 1, until: 3 }]);
ok(lazy.errors.some((e: string) => /sample words/.test(e) && /label "TOTAL REELS GENERATED"/.test(e) && /to "1480"/.test(e) && /suffix "\+"/.test(e)), 'samples: the skill\'s sample copy and numbers are refused');
ok(!motionSamples({ design: 'PE05_red_ink_stamp', props: { kicker: '', title: 'T', sub: '', stamp: 'OK' } }).some(([k]: [string]) => k === 'stampAt' || k === 'stampColor'), 'samples: timing and colour props keep their defaults');

// refused looks and made-up proof
ok(Object.keys(MOTION_RETIRED).every((id) => v([{ design: id, at: 1, until: 3, props: reg[id].defaults }]).errors.some((e: string) => /retired|stepper/.test(e))), 'retired: checklist and step tracker are refused');
const chat = { design: 'SC04_ig_comment_pop', at: 1, until: 3, props: { user: 'a', comment: 'b', likes: '3' } };
ok(v([chat]).errors.some((e: string) => /source/.test(e)) && v([{ ...chat, source: 'customer comment on the 3 Dec post' }]).errors.length === 0, 'proof cards need a real source');
ok(MOTION_REAL_ONLY.every((id: string) => reg[id]), 'proof cards: every listed design exists');
ok(v([{ design: 'NOPE', at: 1 }]).errors.some((e: string) => /unknown design/.test(e)), 'unknown design is refused');
ok(v([{ ...counter, theme: 'pink' }]).errors.some((e: string) => /theme/.test(e)) && v([{ ...counter, zone: 'middle' }]).errors.some((e: string) => /zone/.test(e)), 'bad theme / zone refused');
ok(v([{ ...counter, until: 12.3 }]).errors.some((e: string) => /0\.8–8 s/.test(e)) && v([{ ...counter, until: 30 }]).errors.some((e: string) => /0\.8–8 s/.test(e)), 'too short / too long on screen refused');
ok(v([{ ...counter, at: undefined, until: undefined }]).errors.some((e: string) => /"at"/.test(e)), 'needs at or say');
ok(v([{ design: 'TC01_mac_terminal_cmd', at: 1, until: 3, props: reg.TC01_mac_terminal_cmd.defaults }]).warnings.some((w: string) => /tech/.test(w)), 'tech designs: a warning');

// one card in a place at a time
ok(v([counter, { ...counter, at: 13, until: 16 }]).errors.some((e: string) => /together in the same place/.test(e)), 'two cards in one place at once are refused');
ok(v([counter, { ...counter, at: 13, until: 16, zone: 'lower_card' }]).errors.length === 0, 'two cards at once in different zones are fine');
ok(v([counter, { ...counter, at: 15.5, until: 17 }]).errors.length === 0, 'one after the other is fine');
ok(v(Array.from({ length: 9 }, (_, k) => ({ ...counter, at: k * 4, until: k * 4 + 2 }))).errors.some((e: string) => /at most 8/.test(e)), 'more than 8 cards refused');

// where a card sits, its words, its colours
ok(motionBox(counter).y === 320 && motionBox({ ...counter, zone: undefined }).y === reg.DC01_split_flap_counter.meta.defaultY && motionBox({ ...counter, y: 900 }).y === 900, 'box: zone, default height, exact y');
ok(motionBox({ ...counter, x: 0.5 }).x === 0 && motionBox(counter).w === 1080, 'box: centred by default; x as a share');
ok(motionBox(counter).y < 285 === false && v([{ ...counter, y: 200 }]).warnings.some((w: string) => /4:5|logo/.test(w)), 'box: a card above the feed crop is warned');
const words = motionTexts({ design: 'NB01_comic_pop_hook', props: { title: 'Safe view', bg: '#FFFFFF', tags: ['316 Steel'], icon: 'bolt' } });
ok(words.includes('Safe view') && words.includes('316 Steel') && !words.includes('#FFFFFF') && !words.includes('bolt'), 'words: texts and lists, not colours or icons');
const tp = themedProps({ design: 'NB01_comic_pop_hook', props: { title: 'x' } }, 'top_grills');
ok(tp.bg === '#C5A572' && tp.secondary === '#87969F' && tp.theme === 'top_grills' && themedProps({ design: 'NB01_comic_pop_hook', props: { bg: '#000000' } }, 'top_grills').bg === '#000000', 'colours: lime / pink defaults become gold / steel; the edit\'s own colour wins');
ok(themedProps({ design: 'NB01_comic_pop_hook', props: {} }, 'neon_cyber').bg === undefined, 'colours: other themes keep the design\'s own');

// the factory wiring
const run = fs.readFileSync(path.join(import.meta.dir, '..', 'run.mjs'), 'utf8');
const render = fs.readFileSync(path.join(import.meta.dir, '..', '..', 'scripts', 'clip_render.mjs'), 'utf8');
const face = fs.readFileSync(path.join(import.meta.dir, '..', '..', 'scripts', 'face_cover_check.py'), 'utf8');
ok(/validateMotion\(e\.motion\)/.test(run) && /MV\.kinds\.forEach/.test(run) && /\.\.\.MV\.texts/.test(run) && /motionTexts\(m\)\.forEach\(add\)/.test(run), 'run.mjs: validate, effect count, banned and fresh words');
ok(/renderMotion\(plan/.test(render) && /motion\.json/.test(render) && /"motion", q\.gainDb/.test(render), 'clip_render: draws, places and sounds the cards');
ok(render.indexOf('renderMotion(plan') < render.indexOf("ass=filename="), 'clip_render: cards go under the captions');
ok(/motion\.json/.test(face) && /motion card/.test(face), 'face check: sees the motion cards');

// one real card, drawn (skipped when no browser is on this machine)
{
  const out = path.join(os.tmpdir(), `motion-test-${process.pid}`);
  try {
    const r = await renderMotion([{ id: 'c1', design: 'KT02_highlighter_phrase', a: 1, b: 1.4, props: { lead: 'ગ્રીલ દેખાય નહીં,', punch: 'Safe' } }], { W: 540, fps: 30, outDir: out });
    const f = path.join(out, 'c1', 'f_0012.png'), png = fs.readFileSync(f);
    ok(r[0].frames === 12 && r[0].w === 540 && r[0].y === Math.round(motionBox({ design: 'KT02_highlighter_phrase' }).y / 2), 'render: frames at the draft scale, placed by the box');
    ok(png.readUInt32BE(16) === 540 && png[25] === 6, 'render: a 540-wide RGBA PNG (see-through background)');
    ok(r[0].cues.length === 1 && r[0].cues[0].t === 1 && fs.existsSync(r[0].cues[0].file), 'render: the design\'s sound effect at the card\'s start');
  } catch (e) {
    if (/no browser/.test(String((e as Error).message))) console.log('skip  render (no browser on this machine)'); else ok(false, `render: ${(e as Error).message}`);
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
}

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
