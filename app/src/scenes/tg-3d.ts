// Real 3D for the Top Grills plates, drawn in WebGL over the 2D layer:
//  - titles (every display() call) become extruded 3D letters: the canvas-shaped text (so Gujarati, Hindi and English
//    all work) stacked as thin slices in depth, a lit gradient face with a light sweep, a bright bevel lip, dark sides
//    and a soft shadow, flipping in on their cue and swaying slightly;
//  - steel wire rope as real geometry: 6 strands of 7 wires each laid around a core, chrome metal with reflections.
// Everything is a pure function of time (deterministic frames). Coordinates are the plate's px (x right, y down):
// a perspective camera maps the z = 0 plane exactly onto the 1080x1920 frame.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { W, H, SCALE } from '../engine/gl';
import { clamp, ease } from '../engine/util';

const FOV = 38;
const DIST = H / 2 / Math.tan((FOV * Math.PI) / 360);
let camera: THREE.PerspectiveCamera | null = null;
function cam() {
  if (!camera) {
    camera = new THREE.PerspectiveCamera(FOV, W / H, 10, DIST * 4);
    camera.position.set(0, 0, DIST);
    camera.lookAt(0, 0, 0);
  }
  return camera;
}
/** Plate px → world (z = 0 plane). */
const wx = (x: number) => x - W / 2;
const wy = (y: number) => H / 2 - y;

// ---------------------------------------------------------------- titles

export interface Title3D {
  text: string; font: string; spacing: string; x: number; y: number; size: number; scale: number; rot: number;
  color: string; align: CanvasTextAlign; alpha: number; p: number; t: number; t0: number;
}

/** The queue display() fills while a plate draws (null = draw flat titles in 2D as before). */
export const TITLES: { on: boolean; queue: Title3D[] | null } = { on: true, queue: null };

interface Glyphs { tex: THREE.CanvasTexture; w: number; h: number; tw: number }
const glyphCache = new Map<string, Glyphs>();

function glyphs(q: Title3D): Glyphs {
  const key = `${q.font}|${q.spacing}|${q.text}`;
  let g = glyphCache.get(key);
  if (g) return g;
  const meas = document.createElement('canvas').getContext('2d')!;
  meas.font = q.font; meas.letterSpacing = q.spacing;
  const tw = meas.measureText(q.text).width;
  const pad = q.size * 0.45;
  const w = tw + pad * 2, h = q.size * 1.5 + pad * 2;
  const res = Math.min(SCALE * 1.5, 4096 / w, 4096 / h);
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(w * res); cv.height = Math.ceil(h * res);
  const c = cv.getContext('2d')!;
  c.scale(res, res);
  c.font = q.font; c.letterSpacing = q.spacing;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#fff';
  c.fillText(q.text, w / 2, h / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace; // only the alpha mask is used
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  g = { tex, w, h, tw };
  if (glyphCache.size > 200) { for (const v of glyphCache.values()) v.tex.dispose(); glyphCache.clear(); }
  glyphCache.set(key, g);
  return g;
}

const TITLE_VERT = /* glsl */ `
attribute float aK;
uniform float depth;
uniform vec2 shadowOff;
varying vec2 vUv;
varying float vK;
void main() {
  vUv = uv; vK = aK;
  vec3 p = position;
  if (aK < -0.5) { p.z -= depth * 1.6; p.xy += shadowOff; }
  else p.z -= depth * (1.0 - aK);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const TITLE_FRAG = /* glsl */ `
uniform sampler2D map;
uniform vec3 tint;
uniform float alpha;
uniform float sweep;
varying vec2 vUv;
varying float vK;
void main() {
  if (vK < -0.5) { // soft drop shadow (a blurred mip of the same mask)
    float s = texture2D(map, vUv, 4.5).a;
    gl_FragColor = vec4(0.0, 0.0, 0.0, s * 0.62 * alpha);
    return;
  }
  float a = texture2D(map, vUv).a;
  if (a < 0.02) discard;
  vec3 col;
  if (vK > 0.999) { // face: lit from above, with a light sweeping across once after it lands
    col = tint * mix(0.74, 1.1, smoothstep(0.25, 0.75, vUv.y));
    float band = exp(-pow((vUv.x + vUv.y * 0.45 - sweep) * 6.0, 2.0));
    col += vec3(1.0, 0.97, 0.9) * band * 0.5;
  } else if (vK > 0.93) {
    col = tint * 0.62 + 0.06; // bevel lip catching the light
  } else {
    col = tint * mix(0.07, 0.32, vK * vK); // sides darken into the depth
  }
  gl_FragColor = vec4(col, a * alpha);
}`;

class TitleMesh {
  geo: THREE.InstancedBufferGeometry;
  mat: THREE.ShaderMaterial;
  mesh: THREE.Mesh;
  slices = 0;
  constructor() {
    const plane = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = plane.index;
    this.geo.setAttribute('position', plane.getAttribute('position'));
    this.geo.setAttribute('uv', plane.getAttribute('uv'));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: TITLE_VERT, fragmentShader: TITLE_FRAG,
      uniforms: { map: { value: null }, tint: { value: new THREE.Color() }, alpha: { value: 1 }, sweep: { value: -1 }, depth: { value: 10 }, shadowOff: { value: new THREE.Vector2() } },
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
  }
  setSlices(n: number) {
    n = Math.min(n, MAX_SLICES);
    if (n === this.slices) return;
    this.slices = n;
    // instance 0 = shadow, then back → front (drawn in order, so the face ends on top). The attribute keeps its
    // full size: three caps instanceCount at the count it first saw, so a buffer that grew later would lose the face.
    let a = this.geo.getAttribute('aK') as THREE.InstancedBufferAttribute | undefined;
    if (!a) { a = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SLICES + 2), 1); this.geo.setAttribute('aK', a); }
    const k = a.array as Float32Array;
    k[0] = -1;
    for (let i = 0; i <= n; i++) k[i + 1] = i / n;
    a.needsUpdate = true;
    this.geo.instanceCount = n + 2;
  }
}

const MAX_SLICES = 64;
const titlePool: TitleMesh[] = [];
const titleScene = new THREE.Scene();

function hashStr(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 1000) / 1000; }

/** Draw the queued titles in 3D over `out`. `cover` (0..1) fades them while a covering scene transition runs. */
export function renderTitles(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, queue: Title3D[], cover = 1) {
  if (!queue.length || cover <= 0) return;
  titleScene.clear();
  queue.forEach((q, i) => {
    const g = glyphs(q);
    const m = (titlePool[i] ??= new TitleMesh());
    const p = q.p, seed = hashStr(q.text), held = Math.max(0, q.t - q.t0);
    const depth = q.size * 0.26;
    m.setSlices(Math.round(clamp(depth * SCALE / 1.1, 10, MAX_SLICES)));
    const u = m.mat.uniforms;
    u.map!.value = g.tex;
    (u.tint!.value as THREE.Color).setStyle(q.color);
    u.alpha!.value = q.alpha * cover;
    u.depth!.value = depth;
    (u.shadowOff!.value as THREE.Vector2).set(q.size * 0.05, -q.size * 0.09);
    u.sweep!.value = -0.6 + 2.4 * clamp((held - 0.15) / 0.9);
    // flip-in: lies back and turned, swings upright with a little overshoot, then sways slowly
    const inP = ease.outBack(clamp(p));
    const rx = -1.25 * (1 - inP) + 0.22 + 0.035 * Math.sin(q.t * 1.1 + seed * 6.3);
    const ry = (q.align === 'left' ? 0.55 : -0.55) * (1 - p) + (q.align === 'left' ? -0.22 : (seed < 0.5 ? -0.14 : 0.14)) + 0.07 * Math.sin(q.t * 0.7 + seed * 9.1);
    const anchor = q.align === 'left' ? g.tw / 2 : q.align === 'right' ? -g.tw / 2 : 0;
    const s = q.scale;
    m.mesh.position.set(wx(q.x + anchor * s * Math.cos(q.rot)), wy(q.y + anchor * s * Math.sin(q.rot)), q.size * 0.12 * (1 - p));
    m.mesh.rotation.set(rx, ry, -q.rot, 'YXZ');
    m.mesh.scale.set(g.w * s, g.h * s, s);
    m.mesh.renderOrder = i;
    titleScene.add(m.mesh);
  });
  renderer.setRenderTarget(out);
  renderer.render(titleScene, cam());
}

// ---------------------------------------------------------------- wire rope

let envFor: WeakMap<THREE.WebGLRenderer, THREE.Texture> | null = null;
function envMap(renderer: THREE.WebGLRenderer) {
  envFor ??= new WeakMap();
  let e = envFor.get(renderer);
  if (!e) {
    const pm = new THREE.PMREMGenerator(renderer);
    e = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    pm.dispose();
    envFor.set(renderer, e);
  }
  return e;
}

/** Helix around the x axis: `r` from the axis, starting angle `a0`, one turn per `pitch` (all in rope radii). */
class Helix extends THREE.Curve<THREE.Vector3> {
  constructor(private len: number, private r: number, private a0: number, private pitch: number, private sub?: { r: number; a0: number; pitch: number }) { super(); }
  override getPoint(u: number, target = new THREE.Vector3()) {
    const x = (u - 0.5) * this.len;
    const a = this.a0 + (x / this.pitch) * Math.PI * 2;
    let y = this.r * Math.cos(a), z = this.r * Math.sin(a);
    if (this.sub) { const b = this.sub.a0 - (x / this.sub.pitch) * Math.PI * 2; y += this.sub.r * Math.cos(b); z += this.sub.r * Math.sin(b); }
    return target.set(x, y, z);
  }
}

/** A 6x7 wire rope of radius 1 and length `len` (in radii), lying along x. */
function ropeGroup(len: number, mat: THREE.Material) {
  const g = new THREE.Group();
  const segs = Math.ceil(len * 9);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, len, 20, 1, true).rotateZ(Math.PI / 2), mat);
  g.add(core);
  const rs = 1 / 3, pitch = 7.5;
  for (let k = 0; k < 6; k++) {
    const a0 = (k * Math.PI * 2) / 6;
    // centre wire + 6 outer wires of the strand (laid the other way)
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new Helix(len, 2 * rs, a0, pitch), segs, rs * 0.38, 10), mat));
    for (let j = 0; j < 6; j++) {
      const c = new Helix(len, 2 * rs, a0, pitch, { r: rs * 0.64, a0: (j * Math.PI * 2) / 6, pitch: pitch * 0.42 });
      g.add(new THREE.Mesh(new THREE.TubeGeometry(c, Math.ceil(segs * 1.6), rs * 0.36, 8), mat));
    }
  }
  return g;
}

const CLIP_GLSL = /* glsl */ `
uniform vec4 uClip;   // circle: centre (physical px, GL origin bottom-left), radius; radius < 0 = off
uniform vec2 uClipX;  // keep fragments with uClipX.x <= x <= uClipX.y (physical px)
`;

export class Rope3D {
  scene = new THREE.Scene();
  mat: THREE.MeshStandardMaterial;
  rope: THREE.Group;
  private clip = { uClip: { value: new THREE.Vector4(0, 0, -1, 0) }, uClipX: { value: new THREE.Vector2(-1e9, 1e9) } };
  /** `len`: rope length in radii (long enough for the longest use). */
  constructor(private len = 30) {
    this.mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.62, 0.63, 0.66), metalness: 1, roughness: 0.3 });
    this.mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.clip);
      sh.fragmentShader = CLIP_GLSL + sh.fragmentShader.replace('void main() {', `void main() {
        if (uClip.z > 0.0 && distance(gl_FragCoord.xy, uClip.xy) > uClip.z) discard;
        if (gl_FragCoord.x < uClipX.x || gl_FragCoord.x > uClipX.y) discard;`);
    };
    this.rope = ropeGroup(len, this.mat);
    this.scene.add(this.rope);
    const key = new THREE.DirectionalLight(0xfff4e8, 0.55); key.position.set(-0.4, 1, 0.9);
    const rim = new THREE.DirectionalLight(0xffb27a, 0.35); rim.position.set(0.8, -0.6, -0.4);
    this.scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.02));
  }

  /**
   * Draw the rope over `out`: centre (cx, cy) px, radius r px, roll `phase` (rad), tilted `angle` (rad, screen),
   * optionally clipped to a circle (px) and to a px range in x.
   */
  render(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, o: { cx: number; cy: number; r: number; phase: number; angle?: number; circle?: [number, number, number]; xRange?: [number, number]; yaw?: number; span?: number }) {
    this.scene.environment = envMap(renderer);
    this.scene.environmentIntensity = 0.22;
    this.rope.position.set(wx(o.cx), wy(o.cy), 0);
    this.rope.rotation.set(o.phase, o.yaw ?? 0, -(o.angle ?? 0), 'ZYX');
    // a thin rope still has to span the frame: stretch it lengthwise (its lay just looks longer while it grows)
    this.rope.scale.set(Math.max(o.r, (o.span ?? 0) / this.len), o.r, o.r);
    const s = SCALE;
    if (o.circle) this.clip.uClip.value.set(o.circle[0] * s, (H - o.circle[1]) * s, o.circle[2] * s, 0);
    else this.clip.uClip.value.set(0, 0, -1, 0);
    this.clip.uClipX.value.set(o.xRange ? o.xRange[0] * s : -1e9, o.xRange ? o.xRange[1] * s : 1e9);
    renderer.setRenderTarget(out);
    renderer.clear(false, true, false);
    renderer.render(this.scene, cam());
  }
}
