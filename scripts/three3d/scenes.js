// 3D motion-graphics scenes for clip reels (owner, 18 Dec 2026: "not 3D words": real 3D motion graphics; all four
// kinds picked). Mounted by stage.js like the other kinds; each is a pure function of time with its own camera.
//   kit      - the real grill kit in 3D: slim dark track (U profile), hair-thin light-grey cables with the cable print,
//              tension caps; it assembles piece by piece while the camera turns round it; "show": "print" ends on the
//              printed cable, "turn" shows it already built
//   balcony  - a modern high-rise or bungalow balcony built in 3D; the camera flies in from outside, then the grill is
//              fitted in front of you (tracks, then the cables drop one by one)
//   demo     - safety demos on a grill seen from inside the balcony: "test": "ball" | "phone" | "pigeon" | "push";
//              the cables flex and hold (no numbers on screen: the website's facts only)
//   install  - a flat grill drawn into a rectangle, see-through; three_pin.py warps it onto the balcony opening in the
//              real footage ("quad") and keeps it there while the camera moves (tracking)
//   arrow    - a gold 3D arrow pointing at a spot (cx, cy) with a bounce; "pin": true keeps it on that spot
// Units are cm in kit / balcony / demo; install and arrow draw in the page's pixel space (the stage camera).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const outCubic = (p) => 1 - Math.pow(1 - p, 3);
const inOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const smooth = (p) => p * p * (3 - 2 * p);
const lerp = (a, b, p) => a + (b - a) * p;
const seg = (t, a, b) => clamp((t - a) / Math.max(1e-6, b - a));
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// the real material (factory/house/material): light-grey cables, a slim dark track (white on request), the cable print
export const CABLE = '#CDD2D7', TRACK = { dark: '#2E3134', white: '#E9E8E4' };
export const PRINT = 'TopGrills 2.5 MM SS Wire 316';
const GAP = 2 * 2.54; // the cables stand 2 inches apart

function canvasTex(w, h, paint, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  paint(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function gradientBg(stops) {
  return canvasTex(16, 512, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); stops.forEach(([o, col]) => g.addColorStop(o, col)); c.fillStyle = g; c.fillRect(0, 0, w, h); });
}
function studioBg() {
  return canvasTex(512, 910, (c, w, h) => {
    const g = c.createRadialGradient(w * 0.5, h * 0.42, 20, w * 0.5, h * 0.5, h * 0.75);
    g.addColorStop(0, '#3A3D42'); g.addColorStop(0.55, '#232528'); g.addColorStop(1, '#141517');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
}
function noiseTex(base, spread, w = 256, h = 256, seed = 7, blocks = 0) {
  const r = rng(seed);
  return canvasTex(w, h, (c) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    for (let i = 0; i < (w * h) / 6; i++) { const v = (r() - 0.5) * spread; c.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; c.fillRect(r() * w, r() * h, 2, 2); }
    if (blocks) {
      c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 2;
      for (let y = 0, k = 0; y < h; y += h / blocks, k++) {
        c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
        for (let x = k % 2 ? w / 4 : 0; x < w; x += w / 2) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + h / blocks); c.stroke(); }
      }
    }
  });
}
function windowsTex(seed, lit = 0.2) {
  const r = rng(seed);
  return canvasTex(256, 512, (c, w, h) => {
    c.fillStyle = '#C3C7CC'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 6; x++) {
      const v = r(); c.fillStyle = v < lit ? '#F1E2BA' : v < 0.7 ? '#5E6E7C' : '#7C8D9B';
      c.fillRect(8 + x * 41, 8 + y * 31.5, 31, 22);
    }
  });
}
/** The cable texture: light grey with the print running along it (canvas x = around the cable, y = along it). */
function printTex(text) {
  return canvasTex(128, 4096, (c, w, h) => {
    c.fillStyle = CABLE; c.fillRect(0, 0, w, h);
    c.save(); c.translate(w * 0.5, 0); c.rotate(Math.PI / 2);
    c.font = '700 52px TGLatin, sans-serif'; c.fillStyle = '#3E4247'; c.textBaseline = 'middle';
    const tw = c.measureText(text).width + 220;
    for (let y = 80; y < h; y += tw) c.fillText(text, y, 0);
    c.restore();
  });
}
function metal(color, rough = 0.3, metalness = 1) { return new THREE.MeshStandardMaterial({ color: new THREE.Color(color), metalness, roughness: rough }); }

/** The slim U-channel track: length along x, opening down (turn it over for the bottom track). */
function trackGeo(len, w = 2.6, h = 2.0, wall = 0.32) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, -h); s.lineTo(w / 2 - wall, -h); s.lineTo(w / 2 - wall, -wall);
  s.lineTo(-w / 2 + wall, -wall); s.lineTo(-w / 2 + wall, -h); s.lineTo(-w / 2, -h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
  g.translate(0, 0, -len / 2); g.rotateY(Math.PI / 2);
  return g;
}

/** A cable that can bend: a thin tube from y = 0 up to `len`; bend(fn) moves each ring by fn(share along) → [dx, dz]. */
class Cable {
  constructor(radius, len, mat, rings = 40) {
    this.geo = new THREE.CylinderGeometry(radius, radius, len, 10, rings, false);
    this.geo.translate(0, len / 2, 0);
    this.base = this.geo.attributes.position.array.slice();
    this.len = len;
    this.mesh = new THREE.Mesh(this.geo, mat);
  }
  bend(fn) {
    const p = this.geo.attributes.position.array, b = this.base;
    for (let i = 0; i < p.length; i += 3) { const [dx, dz] = fn(b[i + 1] / this.len); p[i] = b[i] + dx; p[i + 2] = b[i + 2] + dz; }
    this.geo.attributes.position.needsUpdate = true;
  }
}

function sun(scene, color, k, at, shadow) {
  const s = new THREE.DirectionalLight(color, k); s.position.set(...at);
  if (shadow) {
    s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.0005; s.shadow.normalBias = 0.5;
    const c = s.shadow.camera; Object.assign(c, { left: -shadow.r, right: shadow.r, top: shadow.r, bottom: -shadow.r, near: 10, far: 9000 }); c.updateProjectionMatrix();
    s.target.position.set(...shadow.at); scene.add(s.target);
  }
  scene.add(s, new THREE.HemisphereLight(0xdfe9f5, 0x6b5f52, 0.6));
  return s;
}
function setCam(cam, fov, near = 1, far = 40000) { cam.fov = fov; cam.near = near; cam.far = far; cam.updateProjectionMatrix(); }
/** The filmic look of the full-frame scenes: ACES tone mapping, a softer room light (stage.js resets both). */
function film(scene, renderer, exposure = 1, env = 0.35) { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = exposure; scene.environmentIntensity = env; }
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function look(cam, from, to) { cam.position.copy(from); cam.up.set(0, 1, 0); cam.lookAt(to); }

// ------------------------------------------------------------------ the grill itself (kit, balcony, demo)
/** Two tracks and the cables between y0 (parapet top) and y1 (ceiling) across [x0, x1] at depth z. */
function grillRig(scene, { x0, x1, y0, y1, z = 0, radius = 0.22, track = 'dark', instanced = false, printed = false }) {
  const len = x1 - x0, n = Math.max(2, Math.floor(len / GAP) + 1), h = y1 - y0 - 4;
  const trackMat = metal(TRACK[track] ?? TRACK.dark, track === 'white' ? 0.5 : 0.42, 0.55);
  const top = new THREE.Mesh(trackGeo(len), trackMat); top.position.set((x0 + x1) / 2, y1, z);
  const bot = new THREE.Mesh(trackGeo(len), trackMat); bot.rotation.x = Math.PI; bot.position.set((x0 + x1) / 2, y0, z);
  top.castShadow = bot.castShadow = true;
  scene.add(top, bot);
  let cableMat;
  if (printed) {
    const map = printTex(PRINT); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.offset.x = 0.5; map.repeat.set(1, Math.max(1, h / 60));
    cableMat = new THREE.MeshStandardMaterial({ map, metalness: 0.7, roughness: 0.32 });
  } else cableMat = metal(CABLE, 0.26, 0.9);
  const xs = Array.from({ length: n }, (_, i) => x0 + (len - (n - 1) * GAP) / 2 + i * GAP);
  let cables = [], inst = null;
  if (instanced) {
    const g = new THREE.CylinderGeometry(radius, radius, 1, 6, 1); g.translate(0, 0.5, 0);
    inst = new THREE.InstancedMesh(g, cableMat, n); inst.castShadow = true; inst.frustumCulled = false;
    scene.add(inst);
  } else {
    cables = xs.map((x) => { const c = new Cable(radius, h, cableMat); c.mesh.position.set(x, y0 + 2, z); c.mesh.castShadow = true; scene.add(c.mesh); return c; });
  }
  const m4 = new THREE.Matrix4();
  return {
    n, xs, h, top, bot, cables,
    /** pt / pb: how far each track has slid in (0..1); pc: the cables dropping, left to right (0..1) */
    show(pt, pb, pc) {
      top.scale.x = Math.max(0.001, pt); bot.scale.x = Math.max(0.001, pb);
      top.visible = pt > 0.001; bot.visible = pb > 0.001;
      xs.forEach((x, i) => {
        const k = smooth(clamp((pc * (n + 6) - i) / 6));
        if (inst) { m4.makeScale(1, Math.max(0.001, h * k), 1); m4.setPosition(x, y1 - 2 - h * k, z); inst.setMatrixAt(i, m4); }
        else { const c = cables[i]; c.mesh.visible = k > 0.001; c.mesh.scale.y = Math.max(0.001, k); c.mesh.position.y = y1 - 2 - h * k; }
      });
      if (inst) inst.instanceMatrix.needsUpdate = true;
    },
  };
}

// ------------------------------------------------------------------ kit
export function mountKit(it, { scene, camera, renderer }) {
  if ((it.backdrop ?? 'studio') === 'studio') { scene.background = studioBg(); film(scene, renderer, 1.1, 0.6); }
  setCam(camera, 30, 0.5, 4000);
  const key = new THREE.DirectionalLight(0xfff2e2, 2.4); key.position.set(-60, 120, 140);
  const rim = new THREE.DirectionalLight(0xd9e6ff, 1.5); rim.position.set(120, 40, -120);
  scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.25));
  const n = clamp(Math.round(+it.count || 9), 4, 14), w = (n - 1) * GAP + 8, h = 70;
  const rig = grillRig(scene, { x0: -w / 2, x1: w / 2, y0: -h / 2, y1: h / 2, radius: 0.2, track: it.track ?? 'dark', printed: true });
  // a small steel tension cap where each cable meets a track
  const capMat = metal('#B8BDC2', 0.25);
  const caps = rig.xs.flatMap((x) => [h / 2 - 2.1, -h / 2 + 2.1].map((y) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.1, 16), capMat); m.position.set(x, y, 0); scene.add(m); return m; }));
  const show = ['assemble', 'turn', 'print'].includes(it.show) ? it.show : 'assemble';
  const pc = rig.xs[Math.floor(n / 2)], py = h * 0.1; // where the print close-up ends
  return (t, dur) => {
    const T = Math.max(2.5, dur), built = show === 'turn';
    const tTop = built ? 1 : outCubic(seg(t, 0.05, 0.75)), tBot = built ? 1 : outCubic(seg(t, 0.2, 0.9));
    rig.top.position.x = (1 - tTop) * -140; rig.bot.position.x = (1 - tBot) * 140;
    const c0 = 0.75, c1 = Math.min(T * (show === 'print' ? 0.45 : 0.62), 0.75 + 0.16 * n);
    rig.cables.forEach((c, i) => {
      const s0 = built ? 99 : (seg(t, c0, c1) * (n + 4) - i) / 4, k = smooth(clamp(s0));
      c.mesh.visible = k > 0.001; c.mesh.scale.y = Math.max(0.001, k); c.mesh.position.y = h / 2 - 2 - (h - 4) * k;
      // the snap when a cable goes taut: a quick shiver that dies away
      const te = (s0 - 1) * (4 / (n + 4)) * (c1 - c0);
      const amp = !built && te > 0 ? 0.9 * Math.exp(-te * 7) * Math.sin(te * 55) : 0;
      c.bend((u) => [amp * Math.sin(Math.PI * u), 0]);
      caps[i * 2].scale.setScalar(k > 0.98 ? 1 : 0.001); caps[i * 2 + 1].scale.setScalar(k > 0.98 ? 1 : 0.001);
    });
    // the camera turns slowly round the kit; "print" ends pushed in on the printed cable
    const q = inOut(seg(t, 0, T)), orbit = -0.55 + 0.9 * q, R = lerp(150, 118, q);
    let from = V(Math.sin(orbit) * R, 18 - 14 * q, Math.cos(orbit) * R), to = V(0, 0, 0);
    if (show === 'print') { const p = inOut(seg(t, T * 0.48, T * 0.9)); from = from.lerp(V(pc + 2.6, py + 1.0, 8.5), p); to = to.lerp(V(pc, py, 0), p); }
    look(camera, from, to);
  };
}

// ------------------------------------------------------------------ balcony
function tree(scene, x, z, s, r) {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(9 * s, 13 * s, 260 * s, 8), new THREE.MeshStandardMaterial({ color: '#6B5440', roughness: 0.9 }));
  trunk.position.set(x, 130 * s, z); trunk.castShadow = true; scene.add(trunk);
  const leaf = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.27 + r() * 0.05, 0.42, 0.28 + r() * 0.06), roughness: 0.85, flatShading: true });
  for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry((70 + r() * 40) * s, 1), leaf); b.position.set(x + (r() - 0.5) * 80 * s, (260 + r() * 70) * s, z + (r() - 0.5) * 80 * s); b.castShadow = true; scene.add(b); }
}

export function mountBalcony(it, { scene, camera, renderer }) {
  const home = it.home === 'bungalow' ? 'bungalow' : 'highrise';
  const golden = it.time === 'golden';
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.background = gradientBg(golden ? [[0, '#8FB3D6'], [0.55, '#E8C9A0'], [1, '#F3DDBD']] : [[0, '#6FA5DA'], [0.6, '#B9D5EE'], [1, '#E6EEF5']]);
  scene.fog = new THREE.Fog(golden ? 0xEBD3B2 : 0xD5E3EF, 3000, home === 'highrise' ? 16000 : 9000);
  film(scene, renderer, golden ? 1.05 : 1.0);
  setCam(camera, 42, 5, 40000);
  const R = rng(home === 'highrise' ? 11 : 23);
  const wall = new THREE.MeshStandardMaterial({ color: '#E9E5DE', roughness: 0.85 });
  const stone = new THREE.MeshStandardMaterial({ map: noiseTex('#B9B3A8', 0.22, 256, 256, 5, 8), roughness: 0.95 });
  stone.map.wrapS = stone.map.wrapT = THREE.RepeatWrapping; stone.map.repeat.set(3, 2);
  const tile = new THREE.MeshStandardMaterial({ map: noiseTex('#D9D4CB', 0.08, 256, 256, 3), roughness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: '#7F98AA', metalness: 0.6, roughness: 0.08, transparent: true, opacity: 0.75 });
  const frame = metal('#2E3134', 0.5, 0.4);
  const plaster = new THREE.MeshStandardMaterial({ map: noiseTex('#CFCAC2', 0.1, 256, 256, 12), roughness: 0.9 });
  const wood = new THREE.MeshStandardMaterial({ map: noiseTex('#8A6A4C', 0.25, 128, 512, 9), roughness: 0.7 });
  const box = (w, h, d, mat, x, y, z, cast = true) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m; };
  // one balcony: floor slab, ceiling slab, low parapet in front, side walls, sliding glass doors at the back
  const balcony = (cx, fy, bw, bd, opts = {}) => {
    box(bw + 40, 22, bd + 20, wall, cx, fy - 11, bd / 2);
    box(bw - 6, 1, bd - 6, tile, cx, fy + 0.6, bd / 2, false);
    box(bw + 40, 24, bd + 20, wall, cx, fy + 320 - 12, bd / 2);
    box(bw, 100, 16, opts.parapet ?? stone, cx, fy + 50, bd - 8);
    for (const s of [-1, 1]) box(16, 296, bd, wall, cx + s * (bw / 2 + 8), fy + 148, bd / 2);
    box(bw * 0.86, 250, 3, glass, cx, fy + 125, 3, false);
    for (let k = 0; k <= 3; k++) box(4, 250, 5, frame, cx - bw * 0.43 + k * bw * 0.287, fy + 125, 4);
    if (opts.plant) {
      box(40, 45, 40, metal('#3A3D41', 0.6, 0.3), cx - bw / 2 + 50, fy + 22, bd - 50);
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(38, 1), new THREE.MeshStandardMaterial({ color: '#4E7A3E', flatShading: true })); b.position.set(cx - bw / 2 + 50, fy + 80, bd - 50); b.castShadow = true; scene.add(b);
    }
    return { x0: cx - bw / 2, x1: cx + bw / 2, y0: fy + 100, y1: fy + 320 - 24, z: bd - 8, fy, cx, bd };
  };
  let target;
  if (home === 'highrise') {
    const floors = 16, fh = 320, facade = new THREE.MeshStandardMaterial({ map: windowsTex(3, 0.12), roughness: 0.7 });
    facade.map.wrapS = facade.map.wrapT = THREE.RepeatWrapping; facade.map.repeat.set(2, 6);
    box(1500, floors * fh + 200, 1200, facade, 0, floors * fh / 2 - 100, -600);
    for (let f = 0; f < floors; f++) for (const cx of [-380, 380]) {
      const b = balcony(cx, f * fh, 560, 190, { plant: f === 9 && cx > 0, parapet: plaster });
      if (f === 9 && cx > 0) target = b;
    }
    for (let k = 0; k < 9; k++) {
      const hh = 3000 + R() * 4000, x = (R() - 0.5) * 12000, z = -3500 - R() * 7000;
      const tm = new THREE.MeshStandardMaterial({ map: windowsTex(20 + k, 0.1), roughness: 0.8 }); tm.map.wrapS = tm.map.wrapT = THREE.RepeatWrapping; tm.map.repeat.set(2, Math.round(hh / 900));
      box(900 + R() * 700, hh, 900, tm, x, hh / 2 - 1500, z, false);
    }
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), new THREE.MeshStandardMaterial({ color: '#9AA29A' }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -1500; scene.add(ground);
  } else {
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000), new THREE.MeshStandardMaterial({ map: noiseTex('#5E8A44', 0.25, 256, 256, 4), roughness: 1 }));
    lawn.material.map.wrapS = lawn.material.map.wrapT = THREE.RepeatWrapping; lawn.material.map.repeat.set(40, 40);
    lawn.rotation.x = -Math.PI / 2; lawn.receiveShadow = true; scene.add(lawn);
    box(1500, 330, 1000, stone, 0, 165, -500);
    box(1300, 320, 900, wall, -50, 490, -480);
    box(380, 320, 905, wood, -520, 490, -478);
    box(1400, 30, 1000, wall, -50, 665, -480);
    target = balcony(250, 330, 640, 200, { parapet: wall, plant: true });
    for (let k = 0; k < 7; k++) tree(scene, (R() - 0.5) * 5200, 900 + R() * 2600, 0.9 + R() * 0.6, R);
    box(220, 2, 1600, tile, 250, 1, 900, false);
  }
  sun(scene, golden ? 0xffd9a8 : 0xfff3e0, golden ? 2.6 : 2.4, [target.cx - 1400, target.fy + 2200, 2600], { r: 900, at: [target.cx, target.fy, target.bd / 2] });
  const rig = it.grill === false ? null : grillRig(scene, { x0: target.x0 + 6, x1: target.x1 - 6, y0: target.y0, y1: target.y1, z: target.z, radius: 0.32, track: it.track ?? 'dark', instanced: true });
  const look0 = V(target.cx, target.fy + 160, target.bd / 2);
  const start = home === 'highrise' ? V(target.cx + 2600, target.fy - 1100, 4200) : V(target.cx + 1700, 160, 3000);
  const end = V(target.cx + 260, target.fy + 230, target.bd + 1050), close = V(target.cx + 150, target.fy + 205, target.bd + 640);
  return (t, dur) => {
    const T = Math.max(3, dur), fly = inOut(seg(t, 0, T * 0.5)), push = smooth(seg(t, T * 0.5, T));
    const from = start.clone().lerp(end, fly).lerp(close, push); from.y += Math.sin(fly * Math.PI) * (home === 'highrise' ? 500 : 260);
    look(camera, from, look0.clone().lerp(V(target.cx, target.fy + 190, target.z), fly));
    if (rig) rig.show(outCubic(seg(t, T * 0.5, T * 0.62)), outCubic(seg(t, T * 0.55, T * 0.67)), seg(t, T * 0.6, T * 0.9));
  };
}

// ------------------------------------------------------------------ demo
function football() {
  const tex = canvasTex(512, 256, (c, w, h) => {
    c.fillStyle = '#F4F4F2'; c.fillRect(0, 0, w, h); c.fillStyle = '#1E1F22';
    const r = rng(5);
    for (let k = 0; k < 14; k++) { const x = r() * w, y = 30 + r() * (h - 60), s = 22; c.beginPath(); for (let a = 0; a < 5; a++) { const q = (a * Math.PI * 2) / 5; c.lineTo(x + Math.cos(q) * s, y + Math.sin(q) * s); } c.fill(); }
  });
  return new THREE.Mesh(new THREE.SphereGeometry(11, 48, 32), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
}
function phone() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new RoundedBoxGeometry(7.4, 15.4, 0.85, 4, 0.9), metal('#1C1D20', 0.35, 0.6)));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 14.6), new THREE.MeshStandardMaterial({ color: '#0D1A2B', emissive: '#2B4C78', emissiveIntensity: 0.5, roughness: 0.1 }));
  scr.position.z = 0.44; g.add(scr);
  return g;
}
function pigeon() {
  const g = new THREE.Group(), grey = new THREE.MeshStandardMaterial({ color: '#8A9098', roughness: 0.8, flatShading: true });
  const body = new THREE.Mesh(new THREE.SphereGeometry(9, 12, 10), grey); body.scale.set(1, 0.8, 1.6); g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(4.6, 10, 8), new THREE.MeshStandardMaterial({ color: '#6E757E', flatShading: true })); head.position.set(0, 6, 12); g.add(head);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(1.1, 3, 6), new THREE.MeshStandardMaterial({ color: '#3A3530' })); beak.rotation.x = Math.PI / 2; beak.position.set(0, 5.5, 17); g.add(beak);
  const wingGeo = new THREE.PlaneGeometry(22, 10); wingGeo.translate(11, 0, 0);
  const wingMat = new THREE.MeshStandardMaterial({ color: '#7D848C', side: THREE.DoubleSide, flatShading: true });
  const wings = [1, -1].map((s) => { const w = new THREE.Mesh(wingGeo, wingMat); w.rotation.x = -Math.PI / 2; w.scale.x = s; w.position.set(0, 3, 0); g.add(w); return w; });
  return { g, wings };
}
function sack() {
  return new THREE.Mesh(new RoundedBoxGeometry(30, 42, 24, 6, 9), new THREE.MeshStandardMaterial({ map: noiseTex('#A07F55', 0.3, 128, 128, 8), roughness: 0.95 }));
}

export const DEMO_TESTS = ['ball', 'phone', 'pigeon', 'push'];
export function mountDemo(it, { scene, camera, renderer }) {
  const test = DEMO_TESTS.includes(it.test) ? it.test : 'ball';
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.background = gradientBg([[0, '#76A9DB'], [0.7, '#C5DCF0'], [1, '#E9EFF4']]);
  scene.fog = new THREE.Fog(0xD7E5F1, 900, 9000);
  film(scene, renderer, 1.0);
  setCam(camera, 46, 2, 20000);
  sun(scene, 0xfff2df, 2.3, [-300, 600, 500], { r: 320, at: [0, 120, 60] });
  // the balcony from inside: tiled floor, parapet, ceiling, the grill in the opening, towers far away
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(800, 600), new THREE.MeshStandardMaterial({ map: noiseTex('#D8D3CA', 0.08, 256, 256, 3), roughness: 0.35 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 250); floor.receiveShadow = true; scene.add(floor);
  const par = new THREE.Mesh(new THREE.BoxGeometry(400, 100, 16), new THREE.MeshStandardMaterial({ map: noiseTex('#CFCAC2', 0.1, 256, 128, 6), roughness: 0.9 }));
  par.position.set(0, 50, -2); par.receiveShadow = par.castShadow = true; scene.add(par);
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(400, 24, 300), new THREE.MeshStandardMaterial({ color: '#EAE6E0' }));
  ceil.position.set(0, 312, 140); scene.add(ceil);
  for (let k = 0; k < 8; k++) { const hh = 1500 + k * 260, b = new THREE.Mesh(new THREE.BoxGeometry(600, hh, 600), new THREE.MeshStandardMaterial({ map: windowsTex(40 + k, 0.1) })); b.position.set(-3000 + k * 900, hh / 2 - 900, -3000 - (k % 3) * 1400); scene.add(b); }
  const rig = grillRig(scene, { x0: -170, x1: 170, y0: 100, y1: 300, z: 0, radius: 0.3 });
  rig.show(1, 1, 1);
  let thing, pg;
  if (test === 'ball') thing = football();
  else if (test === 'phone') thing = phone();
  else if (test === 'push') thing = sack();
  else { pg = pigeon(); thing = pg.g; thing.scale.setScalar(1.5); }
  thing.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(thing);
  const rope = test === 'push' ? new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1, 6), new THREE.MeshStandardMaterial({ color: '#8E7B5E', roughness: 0.9 })) : null;
  if (rope) scene.add(rope);
  return (t, dur) => {
    const T = Math.max(3, dur), th = T * 0.42, dt = t - th; // th: the moment it meets the cables
    look(camera, V(-150 + 16 * Math.sin(t * 0.3), 168, 250 - 20 * seg(t, 0, T)), V(10, 190, 0));
    let hit = { x: 0, y: 190, a: 0 }; // where the cables are pushed out (-z) and how far (cm)
    if (test === 'ball') {
      const p0 = V(40, 30, 200), p1 = V(10, 190, 12), p2 = V(-60, 11, 170);
      if (dt < 0) { const p = seg(t, T * 0.12, th), q = p0.clone().lerp(p1, p); q.y += Math.sin(p * Math.PI) * 55; thing.position.copy(q); thing.rotation.set(t * 9, t * 4, 0); }
      else { const p = clamp(dt / (T * 0.4)), q = p1.clone().lerp(p2, p); q.y = lerp(p1.y, 11, p * p) + Math.abs(Math.sin(p * Math.PI * 2.2)) * 40 * (1 - p); thing.position.copy(q); thing.rotation.set(-t * 8, t * 3, 0); }
      thing.visible = t > T * 0.12;
      hit = { x: 10, y: 190, a: 14 };
    } else if (test === 'phone') {
      const p0 = V(40, 150, 230), p1 = V(-6, 165, 6), p2 = V(-30, 1.5, 70);
      if (dt < 0) { const p = seg(t, T * 0.1, th), q = p0.clone().lerp(p1, p); q.y += Math.sin(p * Math.PI) * 30; thing.position.copy(q); thing.rotation.set(t * 7, t * 5, t * 2); }
      else { const p = clamp(dt / (T * 0.3)), q = p1.clone().lerp(p2, smooth(p)); q.y = lerp(p1.y, 1.5, p * p); thing.position.copy(q); thing.rotation.set(lerp(th * 7, Math.PI / 2, smooth(p)), th * 5 * (1 - p), 0); }
      thing.visible = t > T * 0.1;
      hit = { x: -6, y: 165, a: 6 };
    } else if (test === 'push') {
      // a heavy sack swings in on a rope and leans on the cables; they flex and hold
      const piv = V(-20, 300, 70);
      const z = dt < 0 ? lerp(150, 14, smooth(seg(t, 0, th))) : 14 + 40 * Math.max(0, -Math.sin(dt * 4.5)) * Math.exp(-dt * 2.4);
      const q = V(piv.x, lerp(200, 150, smooth(seg(t, 0, th))), z);
      thing.position.copy(q); thing.rotation.set(0.2 * Math.sin(t * 2), 0.2, 0);
      rope.scale.y = Math.max(1, piv.distanceTo(q) - 21); rope.position.copy(piv.clone().lerp(q, 0.5));
      rope.quaternion.setFromUnitVectors(V(0, 1, 0), piv.clone().sub(q).normalize());
      hit = { x: -20, y: 150, a: 9 };
    } else {
      // a pigeon flies at the opening, stops short of the cables and turns away
      const p = seg(t, 0, T * 0.9), a = smooth(p / 0.55), b = smooth((p - 0.55) / 0.45);
      const pos = p < 0.55 ? V(lerp(220, 10, a), lerp(260, 200, p / 0.55), lerp(-700, -45, outCubic(p / 0.55))) : V(lerp(10, -260, b), lerp(200, 420, b), lerp(-45, -520, b));
      thing.position.copy(pos);
      thing.rotation.set(0, p < 0.55 ? 0 : -Math.PI * 0.85 * smooth((p - 0.55) / 0.3), 0);
      const flap = Math.sin(t * (p > 0.45 && p < 0.65 ? 34 : 22)) * 0.9;
      pg.wings[0].rotation.z = flap; pg.wings[1].rotation.z = -flap;
    }
    // the cables flex outward where they were hit and spring back
    const amp = hit.a && dt > 0 ? hit.a * Math.exp(-dt * 3.2) * Math.cos(dt * 16) * Math.min(1, dt / 0.05) : 0;
    const yh = (hit.y - 102) / rig.h;
    rig.cables.forEach((c, i) => {
      const dx = rig.xs[i] - hit.x, fall = Math.exp(-(dx * dx) / (2 * 9 * 9));
      if (!amp && !c.bent) return;
      c.bent = !!amp && fall > 0.01;
      c.bend((u) => [0, -amp * fall * Math.exp(-((u - yh) ** 2) / (2 * 0.14 * 0.14)) * Math.sin(Math.PI * u)]);
    });
  };
}

// ------------------------------------------------------------------ install (flat, tracked onto the footage)
// drawn in the page's pixel space (the stage camera: z = 0 is 1:1 with the canvas): a grill filling INSTALL_RECT
// (shares of the frame); three_pin.py maps that rectangle onto the "quad" in the footage and tracks it
export const INSTALL_RECT = [0.1, 0.25, 0.9, 0.75];
export function mountInstall(it, { scene, W, H }) {
  const [rx0, ry0, rx1, ry1] = INSTALL_RECT;
  const x0 = -W / 2 + rx0 * W, x1 = -W / 2 + rx1 * W, yTop = H / 2 - ry0 * H, yBot = H / 2 - ry1 * H;
  const n = clamp(Math.round(+it.count || 16), 4, 40);
  const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(-300, 600, 900);
  scene.add(key, new THREE.AmbientLight(0xffffff, 0.6));
  const tw = W * 0.014, th = W * 0.012;
  const trackMat = metal(TRACK[it.track] ?? TRACK.dark, 0.45, 0.5);
  const mk = () => new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, th, tw), trackMat);
  const top = mk(), bot = mk();
  top.position.set((x0 + x1) / 2, yTop - th / 2, 0); bot.position.set((x0 + x1) / 2, yBot + th / 2, 0);
  scene.add(top, bot);
  const r = Math.max(1.6, W * 0.0018), cMat = metal(CABLE, 0.25, 0.9), len = yTop - yBot - th * 2;
  const cables = Array.from({ length: n }, (_, i) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 10), cMat); m.position.x = x0 + ((x1 - x0) * (i + 0.5)) / n; scene.add(m); return m; });
  return (t, dur) => {
    const leave = clamp((dur - t) / 0.3);
    top.scale.x = Math.max(0.001, outCubic(seg(t, 0, 0.5))); bot.scale.x = Math.max(0.001, outCubic(seg(t, 0.15, 0.65)));
    const span = Math.min(1.4, dur * 0.4);
    cables.forEach((m, i) => { const k = outCubic(seg(t, 0.55 + (i / n) * span, 0.85 + (i / n) * span)); m.visible = k > 0.001; m.scale.y = Math.max(0.001, len * k); m.position.y = yTop - th - (len * k) / 2; });
    trackMat.transparent = cMat.transparent = leave < 1; trackMat.opacity = cMat.opacity = leave;
  };
}

// ------------------------------------------------------------------ arrow
export function mountArrow(it, { scene, W, H }) {
  const gold = metal('#C5A572', 0.25), s = W * (+it.scale || 0.11);
  const g = new THREE.Group();
  const head = new THREE.Mesh(new THREE.ConeGeometry(s * 0.42, s * 0.7, 32), gold); head.rotation.x = Math.PI; head.position.y = -s * 0.35;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.14, s * 0.14, s * 0.9, 24), gold); shaft.position.y = s * 0.45;
  g.add(head, shaft);
  const key = new THREE.DirectionalLight(0xfff2e0, 2.2); key.position.set(-400, 700, 900);
  scene.add(g, key, new THREE.AmbientLight(0xffffff, 0.35));
  const cx = -W / 2 + W * (it.cx ?? 0.5), cy = H / 2 - H * (it.cy ?? 0.5);
  return (t, dur) => {
    const leave = clamp((dur - t) / 0.25), p = outCubic(seg(t, 0, 0.45));
    const bob = Math.abs(Math.sin(t * 4.2)) * s * 0.25 * seg(t, 0.45, 0.6);
    g.position.set(cx, cy + s * 0.75 + (1 - p) * H * 0.25 + bob, 0);
    g.rotation.set(0, t * 2.2, 0);
    g.scale.setScalar(Math.max(0.001, leave));
  };
}

// ------------------------------------------------------------------ install, for real (owner, 18 Dec 2026: "there
// should be real animation of grill assembling, not like this cheap animation"). The grill is built in true 3D in the
// opening, seen through the footage's own camera (scripts/three_pin.py solves it for every frame: "poses"), lit by the
// footage itself (its picture is the world's reflections) with a light from outside, and assembled the way it is
// fitted: the top track is lifted to the slab and screwed, the bottom track set on the parapet and screwed, then the
// cables come down one after another from the top fittings, swing, are pulled into the bottom fittings and go taut
// with a small shiver; a light runs along the finished grill. Cables keep their real 2.5 mm (never thicker than about
// a pixel, fading instead of thickening), cast thin shadows on the ledge and catch the light.
const CABLE_R = 0.125; // cm: the 2.5 mm cable
export async function mountInstallReal(it, { scene, camera, renderer, W, H }) {
  const P = it.poses, Wc = P.width, Hc = P.height, fps = P.fps || 30, poses = P.poses;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (it.bgUrl) {
    const tex = await new THREE.TextureLoader().loadAsync(it.bgUrl);
    tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace;
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(tex).texture; pm.dispose();
    scene.environmentIntensity = 0.9;
  }
  setCam(camera, P.fov, 2, 60000);
  // the light comes from outside (behind the grill, as in a balcony shot): rim light on the cables, shadows on the ledge
  const sunL = new THREE.DirectionalLight(0xfff1de, +it.sun || 1.5);
  sunL.position.set(Wc * 0.5 - 160, Hc + 260, -320); sunL.target.position.set(Wc / 2, Hc / 2, 0);
  sunL.castShadow = true; sunL.shadow.mapSize.set(4096, 4096); sunL.shadow.bias = -0.0004; sunL.shadow.normalBias = 0.02; sunL.shadow.radius = 2;
  Object.assign(sunL.shadow.camera, { left: -Wc * 0.8, right: Wc * 0.8, top: Hc * 0.9, bottom: -Hc * 0.9, near: 10, far: 2000 }); sunL.shadow.camera.updateProjectionMatrix();
  const fill = new THREE.DirectionalLight(0xffffff, 0.35); fill.position.set(Wc / 2 + 60, Hc * 0.7, 400);
  scene.add(sunL, sunL.target, fill, new THREE.HemisphereLight(0xeef3f8, 0x8a7d6c, 0.35));
  // shadow catchers: the parapet's top (the ledge) and the slab's underside, see-through except for the shadows
  const catcher = (w, d, y, flip, op) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.ShadowMaterial({ opacity: op })); m.rotation.x = flip ? Math.PI / 2 : -Math.PI / 2; m.position.set(Wc / 2, y, d / 2 - 6); m.receiveShadow = true; scene.add(m); return m; };
  catcher(Wc + 60, 45, 0.05, false, +it.shadow || 0.3); catcher(Wc + 60, 30, Hc - 0.05, true, 0.18);
  // the two tracks: slim U channels (aluminium, dark by default), with their screws
  const trackMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(TRACK[it.track] ?? TRACK.dark), metalness: 0.6, roughness: 0.38, clearcoat: 0.3, transparent: true });
  const screwMat = new THREE.MeshStandardMaterial({ color: '#9EA4AA', metalness: 1, roughness: 0.3 });
  const mkTrack = (bottom) => {
    const g = new THREE.Group(), m = new THREE.Mesh(trackGeo(Wc, 2.6, 2.0, 0.3), trackMat);
    m.castShadow = true; if (bottom) m.rotation.x = Math.PI; g.add(m);
    const screws = [];
    for (let x = 12; x < Wc - 6; x += 30) {
      const sc = new THREE.Group(), head = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.25, 16), screwMat);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.27, 0.09), new THREE.MeshStandardMaterial({ color: '#3B3F44' }));
      sc.add(head, slot); sc.position.set(x - Wc / 2, bottom ? 0.45 : -0.45, 0); g.add(sc); screws.push(sc);
    }
    scene.add(g); return { g, screws };
  };
  const top = mkTrack(false), bot = mkTrack(true);
  // the cables: one every 2 inches, real thickness, bendable; a crimped fitting at each end
  const n = clamp(Math.round(+it.count || Math.floor((Wc - 6) / GAP) + 1), 4, 90);
  const x0 = (Wc - (n - 1) * GAP) / 2, L = Hc - 4;
  const ferMat = new THREE.MeshStandardMaterial({ color: '#C9CED3', metalness: 1, roughness: 0.22 });
  const cables = Array.from({ length: n }, (_, i) => {
    const mat = new THREE.MeshPhysicalMaterial({ color: '#D5D9DD', metalness: 0.4, roughness: 0.28, clearcoat: 0.9, clearcoatRoughness: 0.18, transparent: true, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0 });
    const c = new Cable(CABLE_R, L, mat, 48); c.mesh.castShadow = true; c.mat = mat;
    c.x = x0 + i * GAP; c.mesh.position.set(c.x, 2, 0); scene.add(c.mesh);
    const ft = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 2.2, 12), ferMat), fb = ft.clone();
    ft.position.set(c.x, Hc - 3.1, 0); fb.position.set(c.x, 3.1, 0); scene.add(ft, fb); c.ft = ft; c.fb = fb;
    return c;
  });
  const v = new THREE.Vector3();
  return (t, dur) => {
    const T = Math.max(1.5, dur), k = Math.min(poses.length - 1, Math.max(0, Math.round(t * fps))), ps = poses[k];
    camera.position.set(ps.p[0], ps.p[1], ps.p[2]); camera.quaternion.set(ps.q[0], ps.q[1], ps.q[2], ps.q[3]); camera.updateMatrixWorld();
    // 1. the top track is lifted to the slab, then screwed; 2. the bottom track is set on the parapet, then screwed
    const lift = outCubic(seg(t, T * 0.02, T * 0.16)), set = outCubic(seg(t, T * 0.1, T * 0.24));
    top.g.position.set(Wc / 2, Hc - 30 * (1 - lift), 18 * (1 - lift)); top.g.rotation.z = 0.06 * (1 - lift);
    bot.g.position.set(Wc / 2, 28 * (1 - set), 14 * (1 - set)); bot.g.rotation.z = -0.05 * (1 - set);
    trackMat.opacity = Math.min(clamp(t / (T * 0.05)), 1);
    const screw = (list, i, a, b) => smooth(seg(t, a + (b - a) * 0.6 * (i / list.length), a + (b - a) * (0.4 + 0.6 * i / list.length)));
    top.screws.forEach((sc, i) => { const p = screw(top.screws, i, T * 0.15, T * 0.26); sc.visible = p > 0; sc.rotation.y = (1 - p) * 14; sc.position.y = -0.45 - 1.2 * (1 - p); });
    bot.screws.forEach((sc, i) => { const p = screw(bot.screws, i, T * 0.23, T * 0.32); sc.visible = p > 0; sc.rotation.y = (1 - p) * 14; sc.position.y = 0.45 + 1.2 * (1 - p); });
    // 3. the cables come down left to right, swing, are pulled into the bottom fitting and go taut
    const drop = Math.max(0.3, T * 0.09), from = T * 0.3, span = T * 0.48;
    const ppcK = (H * renderer.getPixelRatio() / 2) / Math.tan(THREE.MathUtils.degToRad(P.fov) / 2);
    cables.forEach((c, i) => {
      const s0 = from + span * (n > 1 ? i / (n - 1) : 0), a = seg(t, s0, s0 + drop), len = outCubic(a), tau = t - s0 - drop;
      c.mesh.visible = a > 0; c.ft.visible = a > 0; c.fb.visible = tau > 0;
      c.mesh.scale.y = Math.max(0.001, len); c.mesh.position.y = Hc - 2 - L * len;
      const sway = a < 1 ? 5 * Math.sin(a * Math.PI * 1.6 + i) * (1 - a) : 0;
      const slack = tau > 0 ? 2.2 * Math.max(0, 1 - tau / 0.18) : 0;
      const shiver = tau > 0 ? 0.9 * Math.exp(-tau * 5) * Math.sin(tau * 48) : 0;
      // never thicker than ~1 px: a far cable fades instead of growing fat (the real 2.5 mm reads as a hairline)
      v.set(c.x, Hc / 2, 0); const d = v.distanceTo(camera.position), realPx = 2 * CABLE_R * ppcK / d, minPx = 1.25;
      const grow = realPx < minPx ? minPx / realPx : 1;
      c.bend((u) => [sway * (1 - u) * (1 - u) / grow, (slack + shiver) * Math.sin(Math.PI * u) / grow]); // the mesh is widened by grow
      c.mesh.scale.x = c.mesh.scale.z = grow; c.mat.opacity = clamp(realPx / minPx, 0.35, 1) * clamp(a * 4);
      // a glint when it goes taut, and a light running along the finished grill
      const sw = seg(t, T * 0.84, T * 0.98) * 1.3 - 0.15;
      c.mat.emissiveIntensity = (tau > 0 ? 0.45 * Math.exp(-tau * 6) : 0) + 0.4 * Math.exp(-((c.x / Wc - sw) ** 2) / 0.004);
    });
  };
}

export const SCENES = { kit: mountKit, balcony: mountBalcony, demo: mountDemo, install: (it, ctx) => (it.poses ? mountInstallReal(it, ctx) : mountInstall(it, ctx)), arrow: mountArrow };
