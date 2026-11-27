// The reel spec: one JSON file (data/spec.json) that describes a whole reel. The daily factory and the
// reference-reel cloner write it; timeline.ts builds the edit from it. Keep it backwards compatible.

export interface ReelSpec {
  id: string; // e.g. "2026-11-25-ss316-vs-ss304"
  title: string;
  topic?: string; // topic id from factory/topics/topics.json
  format?: string; // explainer | myth-fact | tips | countdown | qa | story …
  hook?: string; // question | number | myth | stop-scroll | story | list
  /** Theme name from tg-kit THEMES, or explicit tokens {ink, ink2, graphite, ash, bone, signal, ember}. */
  theme?: string | Record<string, string>;
  /** orange-tile | glass-pill | underline | giant | typewriter | glow */
  captionStyle?: string;
  /** Style pack id (factory/styles/<id>/style.json): fonts, theme, captions, chrome, grade, transitions. Wins over the fields above. */
  style?: string;
  /** Transition rotation over the scenes: sweep | iris | slats | flash | glitch | shutter | none */
  transitions?: string[];
  /** Extra spoken numbers to show as digits in captions, e.g. { say: "ek sau pachaas", show: "150" } */
  numbers?: { say: string; show: string }[];
  music?: string; // path of the music bed used by the mixer
  /** Font pair (factory writes it from `fontPair`; ignored when a style pack is used). */
  fonts?: { display?: { family: string; file: string; upper?: boolean; tracking?: number }; caption?: { family: string; file: string; upper?: boolean; tracking?: number } };
  /** Look: photo grade + post effects (factory writes it from the look id; ignored when a style pack is used). */
  look?: { grain?: number; bloom?: number; vignette?: number; halation?: number; ca?: number; photoFilter?: string; photoDark?: number };
  punch?: number;
  ticker?: string; // scrolling spec ticker text
  brand?: string; // top-right label
  contact?: { phone?: string; phoneLabel?: string; instagram?: string; website?: string };
  /** Scenes in order. Each starts at the first spoken word of `cue` (0.18 s before it); the first starts at 0. */
  scenes: SceneSpec[];
}

export interface SceneSpec {
  /** Template name: file app/src/scenes/tg-<plate>.ts */
  plate: string;
  /** Words (from the voice script) where this scene starts. Ignored for the first scene. */
  cue?: string;
  /** Optional unique id (defaults to "<index>-<plate>"). */
  id?: string;
  /** Transition into this scene (overrides the spec rotation). */
  transition?: string;
  /** Template parameters: texts, numbers, photos, and `at` = the cue word for each animation. */
  params?: Record<string, any>;
}
