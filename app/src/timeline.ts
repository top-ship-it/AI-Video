// The edit, built from the reel spec in data/spec.json (see spec.ts). Branch top-grills.
// The original P(doom) edit is kept in timeline.pdoom.ts.txt (and on git branch main).
// Each scene cuts 0.18 s before the first word of its `cue` (a run of words from the voice script, searched
// in order after the previous cut), so a new read of the same script re-times everything automatically.
import type { TimelineEntry } from './engine/engine';
import type { SceneClass } from './engine/scene';
import type { Lyrics } from './engine/lyrics';
import type { AudioData } from './engine/audio';
import type { ReelSpec } from './spec';
import { applyStyle, applyTheme, CAMERA, loadStyleFonts, MERGE, REEL, STYLE, type StylePack } from './scenes/tg-kit';

const modules = import.meta.glob<{ default: SceneClass }>('./scenes/*.ts');
const scene = (name: string) => () => {
  const m = modules[`./scenes/${name}.ts`];
  return m ? m() : Promise.reject(new Error(`scene module not found: scenes/${name}.ts`));
};

export const SPEC: ReelSpec = await (await fetch('data/spec.json', { cache: 'no-store' })).json();

applyTheme(SPEC.theme);
if (SPEC.ticker) REEL.ticker = SPEC.ticker;
if (typeof SPEC.brand === 'string') REEL.brand = SPEC.brand; // "" when the factory puts the logo in that corner
if (SPEC.captionStyle) REEL.captionStyle = SPEC.captionStyle;
// Style pack (Style Clone): factory copies factory/styles/<id>/style.json to data/style.json. It wins over the spec's look.
export const STYLEPACK: StylePack | null = SPEC.style ? await (await fetch('data/style.json', { cache: 'no-store' })).json() : null;
applyStyle(STYLEPACK);
STYLE.gradeAll = (SPEC as any).gradeAll === true;
// the editor's camera moves (push-in, key-word punch-ins, impact shake): calm / normal / energetic / off
CAMERA.amount = ({ calm: 0.5, normal: 1, energetic: 1.6, off: 0 } as Record<string, number>)[(SPEC as any).camera ?? 'normal'] ?? 1; // per-scene grades unless a reel asks for one look everywhere
await loadStyleFonts(STYLEPACK?.fonts);
// Factory variety without a style pack: a font pair and a look (photo grade, grain, bloom …) chosen per reel
if (!STYLEPACK && (SPEC.fonts || SPEC.look || typeof SPEC.punch === 'number')) {
  applyStyle({ look: SPEC.look, punch: SPEC.punch });
  await loadStyleFonts(SPEC.fonts);
}
if (STYLEPACK?.transitions?.length) SPEC.transitions = STYLEPACK.transitions;
for (const n of SPEC.numbers ?? []) MERGE.unshift([n.say.toLowerCase().split(/\s+/), n.show]);
/** Transition for scene i: scene.transition, else the spec's rotation, else 'sweep'. */
const transitionFor = (i: number) => SPEC.scenes[i]!.transition ?? (SPEC.transitions?.length ? SPEC.transitions[i % SPEC.transitions.length] : 'sweep');

const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, ''); // any script (Gujarati too)

/** Start of the first run of words equal to `cue` at or after `from`. */
function cueStart(ly: Lyrics, cue: string, from: number): number {
  const q = cue.split(/\s+/).map(bare).filter(Boolean);
  const ws = ly.words;
  for (let i = 0; i < ws.length; i++) {
    if (ws[i]!.start < from) continue;
    if (q.every((t, j) => ws[i + j] && bare(ws[i + j]!.w) === t)) return ws[i]!.start;
  }
  throw new Error(`spec cue not found in the voice: "${cue}"`);
}

export function makeTimeline(ly: Lyrics, au: AudioData): TimelineEntry[] {
  const starts: number[] = [];
  let from = 0;
  SPEC.scenes.forEach((s, i) => {
    if (i === 0) { starts.push(0); return; }
    const w = cueStart(ly, s.cue ?? '', from);
    starts.push(w - 0.18);
    from = w + 0.01;
  });
  return SPEC.scenes.map((s, i) => ({
    id: s.id ?? `${i + 1}-${s.plate}`,
    load: scene(`tg-${s.plate}`),
    start: starts[i]!,
    end: i + 1 < starts.length ? starts[i + 1]! : au.duration,
    params: { transition: transitionFor(i), ...(s.params ?? {}), contact: SPEC.contact, story: (SPEC as any).story ?? null },
  }));
}
