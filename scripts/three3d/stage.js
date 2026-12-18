// The 3D layer of clip reels (scripts/three_layer.mjs, factory/CLIPS.md "3D layer"), drawn with three.js.
// One item at a time: mount(item) builds its scene, frame(t) draws it at t seconds (a pure function of time, so every
// frame is the same on every render) on a see-through canvas the size of the reel (1080x1920 at the page's scale).
// Kinds:
//   word    - extruded 3D letters (the canvas-shaped text stacked in depth, so Gujarati, Hindi and English all work),
//             a lit face with a light sweep, a bevel lip and dark sides; flips / drops / spins / zooms in, then sways
//   counter - a 3D number that counts up (from → to) with a unit, the same letters as "word"
//   badge   - a metal coin with the text on both faces that spins in and keeps a slow wobble
//   cables  - the real grill: hair-thin light-grey steel cables between two slim dark tracks, drawn one by one, then
//             a gold measure between the middle two with its label ("2 INCH")
//   rope    - the steel wire rope itself (6 strands of 7 wires around a core) rolling across the frame
//   kit / balcony / demo / install / arrow - 3D motion-graphics scenes with their own camera (scenes.js)
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SCENES } from './scenes.js';

const W = 1080, H = 1920, FOV = 38;
const DIST = H / 2 / Math.tan((FOV * Math.PI) / 360);
const K = Number(new URL(import.meta.url).searchParams.get('k') || 1); // the render scale (0.5 for drafts)
const wx = (x) => x - W / 2, wy = (y) => H / 2 - y;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const outCubic = (p) => 1 - Math.pow(1 - p, 3);
const outBack = (p) => { const c = 1.7; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
const inOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
function hash01(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 1000) / 1000; }

// the owner's palette (carbon, graphite, warm white, brushed steel, champagne gold)
export const MATERIALS = { steel: '#C9CED4', gold: '#C5A572', white: '#F2EFE9', chrome: '#E8ECF0', carbon: '#2A2C30' };
const tintOf = (m) => MATERIALS[m] ?? (/^#[0-9a-f]{6}$/i.test(String(m)) ? m : MATERIALS.steel);
export const SIZES = { xs: 0.07, s: 0.1, m: 0.14, l: 0.19, xl: 0.25 };

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: true });
renderer.setPixelRatio(K);
renderer.setSize(W, H, false);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
const camera = new THREE.PerspectiveCamera(FOV, W / H, 10, DIST * 4);
camera.position.set(0, 0, DIST);
const pm = new THREE.PMREMGenerator(renderer);
const ENV = pm.fromScene(new RoomEnvironment(), 0.03).texture;
pm.dispose();

// ------------------------------------------------------------------ text as stacked slices (from the 3D engine)
const FONT = (weight, px) => `${weight} ${px}px TGLatin, TGGuj, sans-serif`;
const glyphCache = new Map();
function glyphs(text, px) {
  const key = `${px}|${text}`;
  let g = glyphCache.get(key);
  if (g) return g;
  const meas = document.createElement('canvas').getContext('2d');
  meas.font = FONT(900, px);
  const tw = Math.max(1, meas.measureText(text).width);
  const pad = px * 0.45, w = tw + pad * 2, h = px * 1.5 + pad * 2;
  const res = Math.min(1.5 * K, 4096 / w, 4096 / h);
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(w * res); cv.height = Math.ceil(h * res);
  const c = cv.getContext('2d');
  c.scale(res, res);
  c.font = FONT(900, px); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
  c.fillText(text, w / 2, h / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4;
  g = { tex, w, h, tw };
  if (glyphCache.size > 120) { for (const v of glyphCache.values()) v.tex.dispose(); glyphCache.clear(); }
  glyphCache.set(key, g);
  return g;
}
function textWidth(text, px) { const c = document.createElement('canvas').getContext('2d'); c.font = FONT(900, px); return c.measureText(text).width; }
/** The biggest px (≤ want) at which the text fits `maxW` px. */
function fitPx(text, want, maxW) { const w = textWidth(text, want); return w > maxW ? Math.max(24, Math.floor(want * maxW / w)) : want; }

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
uniform float shadow;
varying vec2 vUv;
varying float vK;
void main() {
  if (vK < -0.5) {
    float s = texture2D(map, vUv, 4.5).a;
    gl_FragColor = vec4(0.0, 0.0, 0.0, s * shadow * alpha);
    return;
  }
  float a = texture2D(map, vUv).a;
  if (a < 0.02) discard;
  vec3 col;
  if (vK > 0.999) {
    col = tint * mix(0.74, 1.1, smoothstep(0.25, 0.75, vUv.y));
    float band = exp(-pow((vUv.x + vUv.y * 0.45 - sweep) * 6.0, 2.0));
    col += vec3(1.0, 0.97, 0.9) * band * 0.5;
  } else if (vK > 0.93) {
    col = tint * 0.62 + 0.06;
  } else {
    col = tint * mix(0.07, 0.32, vK * vK);
  }
  gl_FragColor = vec4(col * a, a * alpha);
}`;
const MAX_SLICES = 64;
class Letters {
  constructor() {
    const plane = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = plane.index;
    this.geo.setAttribute('position', plane.getAttribute('position'));
    this.geo.setAttribute('uv', plane.getAttribute('uv'));
    const k = new Float32Array(MAX_SLICES + 2);
    this.geo.setAttribute('aK', new THREE.InstancedBufferAttribute(k, 1));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: TITLE_VERT, fragmentShader: TITLE_FRAG,
      uniforms: { map: { value: null }, tint: { value: new THREE.Color() }, alpha: { value: 1 }, sweep: { value: -1 }, depth: { value: 10 }, shadowOff: { value: new THREE.Vector2() }, shadow: { value: 0.55 } },
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.slices = 0;
  }
  /** Show `text` at `px` letter size, `depth` px deep, coloured `tint`. */
  set(text, px, tint, depth = px * 0.26) {
    const g = glyphs(text, px);
    const n = Math.round(clamp(depth * K / 1.1, 10, MAX_SLICES));
    if (n !== this.slices) {
      const a = this.geo.getAttribute('aK'); a.array[0] = -1;
      for (let i = 0; i <= n; i++) a.array[i + 1] = i / n;
      a.needsUpdate = true; this.geo.instanceCount = n + 2; this.slices = n;
    }
    const u = this.mat.uniforms;
    u.map.value = g.tex; u.tint.value.setStyle(tint); u.depth.value = depth;
    u.shadowOff.value.set(px * 0.05, -px * 0.09);
    this.mesh.scale.set(g.w, g.h, 1);
    return g;
  }
}

// ------------------------------------------------------------------ the kinds
let scene = null, draw = null;

function enterPose(kind, p, seed) {
  // p: 0..1 of the entrance; returns rotation x / y, z offset, y offset, scale
  if (kind === 'drop') {
    const b = p < 0.62 ? (p / 0.62) ** 2 : 1 - Math.abs(Math.sin((p - 0.62) / 0.38 * Math.PI * 1.5)) * Math.pow(1 - p, 1.3) * 0.5;
    return { rx: 0.35 * (1 - p), ry: 0, z: 0, dy: -(1 - b) * 900, s: 1 + 0.08 * Math.max(0, Math.sin(clamp((p - 0.6) / 0.2) * Math.PI)) * -1 };
  }
  if (kind === 'spin') return { rx: 0.12 * (1 - p), ry: (1 - outCubic(p)) * Math.PI * 2 * (seed < 0.5 ? 1 : -1), z: 0, dy: 0, s: 0.6 + 0.4 * outCubic(p) };
  if (kind === 'zoom') return { rx: 0.3 * (1 - p), ry: 0.25 * (1 - p), z: -2600 * (1 - outCubic(p)), dy: 0, s: 1 };
  const q = outBack(p); // flip
  return { rx: -1.25 * (1 - q), ry: 0.55 * (1 - p) * (seed < 0.5 ? 1 : -1), z: 0, dy: 0, s: 1 };
}
const ENTER = 0.55, LEAVE = 0.25;

function mountWord(it, counter = false) {
  const tint = tintOf(it.material ?? (counter ? 'gold' : 'steel'));
  const cx = W * (it.cx ?? 0.5), cy = H * (it.cy ?? 0.42);
  const want = W * (SIZES[it.size] ?? SIZES.l);
  const maxW = W * (it.maxWidth ?? 0.88);
  const seed = hash01(String(it.text ?? it.to));
  const fmt = (n) => `${Math.round(n).toLocaleString('en-IN')}`;
  const finalText = counter ? `${fmt(+it.to)}${it.unit ? ` ${it.unit}` : ''}` : String(it.text);
  const px = fitPx(finalText, want, maxW);
  const main = new Letters();
  const sub = it.sub || it.label ? new Letters() : null;
  const subPx = sub ? fitPx(String(it.sub ?? it.label), px * 0.34, maxW) : 0;
  const g = new THREE.Group();
  g.add(main.mesh); if (sub) g.add(sub.mesh);
  scene.add(g);
  return (t, dur) => {
    const p = clamp(t / ENTER), leave = clamp((dur - t) / LEAVE);
    const e = enterPose(it.enter ?? 'flip', p, seed);
    let text = finalText;
    if (counter) {
      const cd = Math.min(+it.count || 1.3, dur * 0.7), from = +(it.from ?? 0);
      text = `${fmt(from + (+it.to - from) * outCubic(clamp((t - 0.1) / cd)))}${it.unit ? ` ${it.unit}` : ''}`;
    }
    main.set(text, px, tint);
    const held = Math.max(0, t - ENTER);
    main.mat.uniforms.sweep.value = -0.6 + 2.4 * clamp((held - 0.05) / 0.9);
    main.mat.uniforms.alpha.value = clamp(t / 0.12) * leave;
    g.position.set(wx(cx), wy(cy + e.dy), e.z + 60 * (1 - leave));
    const sway = 0.035 * Math.sin(t * 1.1 + seed * 6.3), yaw = 0.07 * Math.sin(t * 0.7 + seed * 9.1);
    g.rotation.set(e.rx + 0.18 + sway, e.ry + (seed < 0.5 ? -0.1 : 0.1) + yaw, 0, 'YXZ');
    const s = e.s * (1 + 0.06 * (1 - leave));
    g.scale.set(s, s, s);
    main.mesh.position.set(0, 0, 0);
    if (sub) {
      sub.set(String(it.sub ?? it.label), subPx, tintOf(it.subMaterial ?? 'white'), subPx * 0.18);
      sub.mesh.position.set(0, -(px * 0.78 + subPx * 0.6), 0);
      sub.mat.uniforms.alpha.value = clamp((t - ENTER * 0.6) / 0.25) * leave;
      sub.mat.uniforms.sweep.value = -0.6 + 2.4 * clamp((held - 0.25) / 0.9);
    }
  };
}

function metal(color, rough = 0.28) {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), metalness: 1, roughness: rough });
  m.envMapIntensity = 1;
  return m;
}
function lights() {
  const key = new THREE.DirectionalLight(0xfff4e8, 1.4); key.position.set(-0.5, 1, 0.9);
  const rim = new THREE.DirectionalLight(0xffd2a8, 0.8); rim.position.set(0.9, -0.4, -0.5);
  scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.15));
}

function decal(text, sub, px, color) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024;
  const c = cv.getContext('2d');
  c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
  let f = 560; c.font = FONT(900, f);
  while (c.measureText(text).width > 760 && f > 120) { f -= 20; c.font = FONT(900, f); }
  c.fillText(text, 512, sub ? 450 : 520);
  if (sub) { let s = 150; c.font = FONT(800, s); while (c.measureText(sub).width > 700 && s > 50) { s -= 10; c.font = FONT(800, s); } c.fillText(sub, 512, 790); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

function mountBadge(it) {
  lights();
  const r = W * (+it.radius || 0.24), th = r * 0.16;
  const mat = metal(tintOf(it.material ?? 'gold'), 0.32);
  const coin = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, th, 128, 1), mat); body.rotation.x = Math.PI / 2; coin.add(body);
  const rimMat = metal(tintOf(it.material ?? 'gold'), 0.18);
  for (const z of [th / 2, -th / 2]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.9, r * 0.035, 16, 128), rimMat); ring.position.z = z; coin.add(ring); }
  const tex = decal(String(it.text ?? ''), it.sub ? String(it.sub) : '', 0, it.ink ?? '#2A2C30');
  for (const back of [false, true]) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(r * 1.62, r * 1.62), new THREE.MeshStandardMaterial({ map: tex, transparent: true, metalness: 0.4, roughness: 0.6 }));
    d.position.z = (back ? -1 : 1) * (th / 2 + 0.5); if (back) d.rotation.y = Math.PI; coin.add(d);
  }
  scene.add(coin);
  const cx = W * (it.cx ?? 0.5), cy = H * (it.cy ?? 0.4);
  return (t, dur) => {
    const p = clamp(t / 0.9), leave = clamp((dur - t) / LEAVE);
    coin.position.set(wx(cx), wy(cy) + (1 - outCubic(p)) * -300, -800 * (1 - outCubic(p)));
    coin.rotation.set(0.12 * Math.sin(t * 0.9), (1 - outCubic(p)) * Math.PI * 4 + 0.32 * Math.sin(t * 1.3), 0.05 * Math.sin(t * 0.7));
    const s = Math.max(0.001, leave); coin.scale.set(s, s, s);
  };
}

function mountCables(it) {
  lights();
  const n = Math.max(3, Math.min(12, Math.round(+it.count || 7)));
  const bw = W * (it.width ?? 0.82), bh = H * (it.height ?? 0.46), cx = W * (it.cx ?? 0.5), cy = H * (it.cy ?? 0.5);
  const gap = bw / (n - 1 + 0.6);
  const rad = Math.max(2.2, W * 0.0026);
  const cableMat = metal('#D8DCE0', 0.22);
  const trackMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#34373B'), metalness: 0.6, roughness: 0.45 });
  const root = new THREE.Group();
  root.position.set(wx(cx), wy(cy), 0);
  const trackGeo = new THREE.BoxGeometry(bw, W * 0.026, W * 0.03);
  const top = new THREE.Mesh(trackGeo, trackMat), bot = new THREE.Mesh(trackGeo, trackMat);
  top.position.y = bh / 2; bot.position.y = -bh / 2;
  root.add(top, bot);
  const cables = [];
  for (let i = 0; i < n; i++) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 1, 20, 1), cableMat);
    c.position.x = -bw / 2 + gap * (0.3 + i);
    root.add(c); cables.push(c);
  }
  // the measure between the middle two cables
  const mid = Math.floor((n - 1) / 2), xa = cables[mid].position.x, xb = cables[mid + 1].position.x;
  const gold = new THREE.MeshBasicMaterial({ color: new THREE.Color(MATERIALS.gold), transparent: true });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1, W * 0.005, 2), gold);
  const ends = [0, 1].map(() => new THREE.Mesh(new THREE.BoxGeometry(W * 0.005, W * 0.04, 2), gold));
  const arrows = [0, 1].map((k) => { const m = new THREE.Mesh(new THREE.ConeGeometry(W * 0.012, W * 0.026, 3), gold); m.rotation.z = k ? -Math.PI / 2 : Math.PI / 2; return m; });
  root.add(bar, ...ends, ...arrows);
  const label = it.label ? new Letters() : null;
  if (label) root.add(label.mesh);
  const lpx = label ? fitPx(String(it.label), W * 0.075, bw * 0.9) : 0;
  scene.add(root);
  return (t, dur) => {
    const leave = clamp((dur - t) / LEAVE), tin = outCubic(clamp(t / 0.45));
    top.scale.x = bot.scale.x = Math.max(0.001, tin);
    root.rotation.set(0.04 * Math.sin(t * 0.6), -0.22 + 0.12 * Math.sin(t * 0.45) + (1 - tin) * 0.4, 0);
    cables.forEach((c, i) => {
      const p = outCubic(clamp((t - 0.3 - i * 0.07) / 0.4));
      const len = Math.max(0.01, bh * p);
      c.scale.y = len; c.position.y = bh / 2 - len / 2;
    });
    const mp = clamp((t - 0.35 - n * 0.07 - 0.15) / 0.35), my = -bh * 0.05;
    const span = (xb - xa) * outCubic(mp), mx = (xa + xb) / 2;
    bar.scale.x = Math.max(0.01, span - W * 0.03); bar.position.set(mx, my, 6);
    ends[0].position.set(mx - span / 2, my, 6); ends[1].position.set(mx + span / 2, my, 6);
    arrows[0].position.set(mx - span / 2 + W * 0.012, my, 6); arrows[1].position.set(mx + span / 2 - W * 0.012, my, 6);
    gold.opacity = mp * leave;
    if (label) {
      label.set(String(it.label), lpx, MATERIALS.gold, lpx * 0.22);
      label.mesh.position.set(mx, my + lpx * 0.95, 10);
      label.mat.uniforms.alpha.value = clamp((mp - 0.4) / 0.6) * leave;
      label.mat.uniforms.sweep.value = -0.6 + 2.4 * clamp((t - 1.6) / 0.9);
      label.mat.uniforms.shadow.value = 0.35;
    }
    cableMat.opacity = trackMat.opacity = leave; cableMat.transparent = trackMat.transparent = leave < 1;
  };
}

class Helix extends THREE.Curve {
  constructor(len, r, a0, pitch, sub) { super(); Object.assign(this, { len, r, a0, pitch, sub }); }
  getPoint(u, target = new THREE.Vector3()) {
    const x = (u - 0.5) * this.len, a = this.a0 + (x / this.pitch) * Math.PI * 2;
    let y = this.r * Math.cos(a), z = this.r * Math.sin(a);
    if (this.sub) { const b = this.sub.a0 - (x / this.sub.pitch) * Math.PI * 2; y += this.sub.r * Math.cos(b); z += this.sub.r * Math.sin(b); }
    return target.set(x, y, z);
  }
}
function ropeGroup(len, mat) {
  const g = new THREE.Group(), segs = Math.ceil(len * 9);
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, len, 20, 1, true).rotateZ(Math.PI / 2), mat));
  const rs = 1 / 3, pitch = 7.5;
  for (let k = 0; k < 6; k++) {
    const a0 = (k * Math.PI * 2) / 6;
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new Helix(len, 2 * rs, a0, pitch), segs, rs * 0.38, 10), mat));
    for (let j = 0; j < 6; j++) g.add(new THREE.Mesh(new THREE.TubeGeometry(new Helix(len, 2 * rs, a0, pitch, { r: rs * 0.64, a0: (j * Math.PI * 2) / 6, pitch: pitch * 0.42 }), Math.ceil(segs * 1.6), rs * 0.36, 8), mat));
  }
  return g;
}
function mountRope(it) {
  lights();
  const r = W * (+it.radius || 0.05), len = 30;
  const rope = ropeGroup(len, metal('#C4C8CD', 0.3));
  const cy = H * (it.cy ?? 0.5);
  scene.add(rope);
  const label = it.label ? new Letters() : null;
  const lpx = label ? fitPx(String(it.label), W * 0.08, W * 0.86) : 0;
  if (label) scene.add(label.mesh);
  return (t, dur) => {
    const leave = clamp((dur - t) / LEAVE), p = outCubic(clamp(t / 0.6));
    const span = W * 1.5;
    rope.position.set((1 - p) * -W * 1.2, wy(cy), 0);
    rope.rotation.set(t * 0.9, 0.25 * Math.sin(t * 0.5), -(+it.angle || -0.12), 'ZYX');
    rope.scale.set(Math.max(r, span / len), r * Math.max(0.001, leave), r * Math.max(0.001, leave));
    if (label) {
      label.set(String(it.label), lpx, tintOf(it.material ?? 'white'), lpx * 0.24);
      label.mesh.position.set(0, wy(cy) + r * 2.4 + lpx * 0.6, 20);
      label.mesh.rotation.set(0.15, -0.06 + 0.05 * Math.sin(t * 0.7), 0);
      label.mat.uniforms.alpha.value = clamp((t - 0.4) / 0.3) * leave;
      label.mat.uniforms.sweep.value = -0.6 + 2.4 * clamp((t - 0.8) / 0.9);
    }
  };
}

const MOUNT = {
  word: (it) => mountWord(it), counter: (it) => mountWord(it, true), badge: mountBadge, cables: mountCables, rope: mountRope,
  ...Object.fromEntries(Object.entries(SCENES).map(([k, m]) => [k, (it) => m(it, { scene, camera, renderer, W, H })])),
};

// ------------------------------------------------------------------ page API
const probe = document.createElement('canvas'); probe.width = 135; probe.height = 240;
const pctx = probe.getContext('2d', { willReadFrequently: true });
let item = null, box = null, ss = 1;
const out2d = document.createElement('canvas'); out2d.width = Math.round(W * K); out2d.height = Math.round(H * K);
const octx = out2d.getContext('2d');
window.__three = {
  ready: false, error: null,
  mount(it) {
    scene?.traverse((o) => { o.geometry?.dispose?.(); });
    scene = new THREE.Scene();
    scene.environment = ENV; scene.environmentIntensity = 0.9;
    item = it; box = null;
    // the scenes move the camera and turn on shadows: every item starts from the stage camera again
    camera.fov = FOV; camera.near = 10; camera.far = DIST * 4; camera.up.set(0, 1, 0);
    camera.position.set(0, 0, DIST); camera.rotation.set(0, 0, 0); camera.updateProjectionMatrix();
    renderer.shadowMap.enabled = false;
    renderer.toneMapping = THREE.NoToneMapping; renderer.toneMappingExposure = 1;
    // "ss": drawn at ss× the size and scaled down (hair-thin cables stay smooth, never stair-stepped)
    ss = Math.max(1, Math.min(3, Math.round(+it.ss || 1))); renderer.setPixelRatio(K * ss); renderer.setSize(W, H, false);
    const m = MOUNT[it.kind];
    if (!m) throw new Error(`unknown 3D kind "${it.kind}"`);
    draw = m(it);
    if (draw && typeof draw.then === 'function') return draw.then((d) => { draw = d; return true; }); // a scene that loads (the footage)
    return true;
  },
  /** Draw t seconds into the item; returns a PNG data URL (straight alpha). */
  frame(t) {
    draw(t, item.dur);
    renderer.render(scene, camera);
    let src = canvas;
    if (ss > 1) { octx.clearRect(0, 0, out2d.width, out2d.height); octx.imageSmoothingEnabled = true; octx.imageSmoothingQuality = 'high'; octx.drawImage(canvas, 0, 0, out2d.width, out2d.height); src = out2d; }
    pctx.clearRect(0, 0, 135, 240); pctx.drawImage(src, 0, 0, 135, 240);
    const a = pctx.getImageData(0, 0, 135, 240).data;
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let y = 0; y < 240; y++) for (let x = 0; x < 135; x++) if (a[(y * 135 + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 >= 0) box = box ? [Math.min(box[0], x0), Math.min(box[1], y0), Math.max(box[2], x1), Math.max(box[3], y1)] : [x0, y0, x1, y1];
    return src.toDataURL('image/png');
  },
  /** Where the item drew, over all frames so far: [x, y, w, h] as shares of the frame (null = nothing drawn). */
  box() { return box ? [box[0] / 135, box[1] / 240, (box[2] - box[0] + 1) / 135, (box[3] - box[1] + 1) / 240] : null; },
};
Promise.all([
  new FontFace('TGLatin', 'url(/fonts/Poppins-Black.ttf)', { weight: '100 900' }).load(),
  new FontFace('TGGuj', 'url(/fonts/MuktaVaani-ExtraBold.ttf)', { weight: '100 900' }).load(),
]).then((faces) => { faces.forEach((f) => document.fonts.add(f)); window.__three.ready = true; })
  .catch((e) => { window.__three.error = String(e?.message ?? e); });
