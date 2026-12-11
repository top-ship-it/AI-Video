// Real refractive glass for the dashboard (our own WebGL2 shader, no library).
// One full-screen canvas behind the page draws the background (a pastel aurora crossed by thin cables, like
// invisible grills, with a violet-pink light travelling along them) and, at the place of every card and the sidebar, thick glass: the background bends at the rim
// (refraction), splits into colour fringes (dispersion), is frosted inside, gets a light rim and a soft shadow.
// Hovering a card makes its glass ripple like liquid. Text and buttons stay normal HTML on top.
// Without WebGL2 (or with reduced motion: then it is drawn still) the CSS glass in styles.css stays as it is.

const MAX = 48;
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const VERT = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uRes;        // css px
uniform float uDpr, uTime;
uniform vec2 uMouse;      // css px
uniform int uN;
uniform vec4 uRect[${MAX}];   // x, y, w, h (css px, y from top)
uniform vec4 uP[${MAX}];      // radius, hover 0..1, alpha 0..1, kind (0 card, 1 sidebar)

float sdRect(vec2 p, vec4 r, float rad) {
  vec2 c = r.xy + r.zw * 0.5, h = r.zw * 0.5;
  vec2 q = abs(p - c) - h + rad;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
}

// soft colour blob: 1 at its centre, fading out over r (in screen heights)
float blob(vec2 p, vec2 c, float r) { vec2 d = (p - c * uRes) / uRes.y; return exp(-dot(d, d) / (r * r)); }

// background: a pastel aurora (peach, pink, lilac, sky, mint) drifting slowly, crossed by thin diagonal cables
// (the invisible grill) with a violet-pink light travelling along them
vec3 bg(vec2 p) {
  vec2 res = uRes;
  float t = uTime * 0.06;
  vec3 col = vec3(0.968, 0.958, 1.0);
  col = mix(col, vec3(1.00, 0.76, 0.62), 0.62 * blob(p, vec2(0.10 + 0.06 * sin(t * 1.3), 0.08 + 0.06 * cos(t)), 0.55));        // peach, top left
  col = mix(col, vec3(1.00, 0.64, 0.82), 0.58 * blob(p, vec2(0.88 + 0.05 * cos(t * 1.1), 0.16 + 0.07 * sin(t * 0.9)), 0.50));  // pink, top right
  col = mix(col, vec3(0.72, 0.64, 1.00), 0.66 * blob(p, vec2(0.52 + 0.10 * sin(t * 0.7), 0.58 + 0.08 * cos(t * 1.2)), 0.60));  // lilac, centre
  col = mix(col, vec3(0.58, 0.84, 1.00), 0.58 * blob(p, vec2(0.06 + 0.05 * cos(t * 0.8), 0.94 + 0.04 * sin(t)), 0.52));        // sky, bottom left
  col = mix(col, vec3(0.60, 0.93, 0.82), 0.50 * blob(p, vec2(0.96 + 0.04 * sin(t * 1.4), 0.98 + 0.03 * cos(t * 0.6)), 0.45));  // mint, bottom right
  float ang = radians(-27.0);
  vec2 d = vec2(cos(ang), sin(ang));
  float s = dot(p, vec2(-d.y, d.x));
  float sp = 30.0;
  float f = abs(fract(s / sp) - 0.5) * sp;
  float line = smoothstep(1.2, 0.0, f);
  float idx = floor(s / sp);
  float along = dot(p, d);
  float band = 0.5 + 0.5 * sin(along * 0.0035 - uTime * 0.22 + idx * 0.37);
  band = pow(band, 3.0);
  vec3 glint = mix(vec3(1.0), mix(vec3(0.62, 0.48, 1.0), vec3(1.0, 0.50, 0.72), 0.5 + 0.5 * sin(idx * 0.6)), band);
  col = mix(col, glint, line * (0.18 + 0.40 * band));
  vec2 v = p / res - 0.5;
  col *= 1.0 - 0.06 * dot(v, v);
  return col;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  // top-most glass under this pixel, and the shadow of the others
  int hit = -1; float dh = 1e9; float shadow = 0.0;
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= uN) break;
    float a = uP[i].z; if (a <= 0.01) continue;
    float d = sdRect(p, uRect[i], uP[i].x);
    if (d < 0.0) { hit = i; dh = d; }
    else shadow = max(shadow, a * 0.16 * exp(-max(sdRect(p - vec2(0.0, 10.0), uRect[i], uP[i].x), 0.0) / 22.0) * (uP[i].w > 0.5 ? 0.4 : 1.0));
  }
  if (hit < 0) { o = vec4(bg(p) * (1.0 - shadow), 1.0); return; }

  vec4 r = uRect[hit]; vec4 P = uP[hit];
  float rad = P.x, hover = P.y, alpha = P.z;
  bool side = P.w > 0.5;
  // surface normal from the distance field (the bevel of the glass)
  vec2 e = vec2(1.0, 0.0);
  vec2 n = normalize(vec2(sdRect(p + e.xy, r, rad) - sdRect(p - e.xy, r, rad), sdRect(p + e.yx, r, rad) - sdRect(p - e.yx, r, rad)) + 1e-5);
  float depth = -dh;
  float rim = side ? 12.0 : 26.0;
  float k = 1.0 - clamp(depth / rim, 0.0, 1.0);
  k = k * k;
  vec2 c = r.xy + r.zw * 0.5;
  // refraction: strong bend at the rim, slight magnification inside, liquid ripple on hover
  float strength = (side ? 16.0 : 38.0) * (1.0 + 0.7 * hover);
  vec2 off = -n * k * strength - (p - c) * 0.035;
  off += hover * (2.5 + 5.0 * k) * vec2(sin(p.y * 0.045 + uTime * 2.6), cos(p.x * 0.04 + uTime * 2.1));
  // frost: a few jittered taps (more inside, so text stays readable)
  float fr = mix(side ? 5.0 : 7.0, 1.5, k);
  vec3 acc = vec3(0.0);
  for (int j = 0; j < 4; j++) {
    float aj = float(j) * 1.5708 + 0.785;
    vec2 jt = vec2(cos(aj), sin(aj)) * fr;
    // dispersion: each colour bends a little differently
    acc.r += bg(p + off * 1.22 + jt).r;
    acc.g += bg(p + off + jt).g;
    acc.b += bg(p + off * 0.78 + jt).b;
  }
  vec3 col = acc * 0.25;
  // milky glass body: whiter inside so dark text reads well, clearer at the rim where the bend shows
  col = mix(col, vec3(0.992, 0.988, 1.0), mix(side ? 0.56 : 0.64, 0.14, k));
  vec2 L = normalize(vec2(-0.55, -0.85)); // light from the top left
  float facing = clamp(dot(n, L), 0.0, 1.0);
  col += k * facing * vec3(1.0, 0.96, 1.0) * 0.32;             // bright rim light (top left)
  col -= k * clamp(dot(n, -L), 0.0, 1.0) * vec3(0.09, 0.10, 0.06); // soft violet shade on the far side
  col = mix(col, vec3(1.0), smoothstep(1.4, 0.0, abs(dh)) * (0.45 + 0.4 * facing)); // crisp white edge
  col -= smoothstep(2.5, 0.0, abs(dh + 1.5)) * 0.05 * (1.0 - facing);              // fine dark outline below
  col += (0.03 + 0.06 * hover) * exp(-length(p - uMouse) / 170.0) * vec3(1.0, 0.80, 0.95); // pink light from the cursor
  col = mix(bg(p) * (1.0 - shadow), col, alpha);
  o = vec4(col, 1.0);
}`;

type Item = { el: HTMLElement; hover: number; alpha: number; rad?: number };

export function startGlass(): boolean {
  const canvas = document.createElement('canvas');
  canvas.id = 'glass-bg';
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return false;
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); return s; };
  const prog = gl.createProgram()!;
  try { gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); } catch (e) { console.warn('glass: falling back to CSS', e); return false; }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('glass: link failed', gl.getProgramInfoLog(prog)); return false; }
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (n: string) => gl.getUniformLocation(prog, n);
  const uRes = U('uRes'), uDpr = U('uDpr'), uTime = U('uTime'), uMouse = U('uMouse'), uN = U('uN'), uRect = U('uRect'), uP = U('uP');

  document.body.prepend(canvas);
  document.documentElement.classList.add('gl-glass');

  let items: Item[] = [];
  const known = new Map<HTMLElement, Item>();
  const collect = () => {
    const els = [...document.querySelectorAll<HTMLElement>('.side, .main .card:not(.modal), .auth-card')];
    items = els.map((el) => known.get(el) ?? { el, hover: 0, alpha: 0 });
    known.clear(); items.forEach((it) => known.set(it.el, it));
  };
  new MutationObserver(collect).observe(document.body, { childList: true, subtree: true });
  collect();

  let mx = -999, my = -999;
  // while anything moves (scroll, mouse, resize) the glass is redrawn on EVERY frame, so it stays glued to the cards;
  // when the page is still it only redraws ~20 times a second for the slow light on the cables
  let busyUntil = 0;
  const wake = () => { busyUntil = performance.now() + 450; };
  window.addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; wake(); }, { passive: true });
  for (const ev of ['scroll', 'wheel', 'touchmove', 'keydown']) window.addEventListener(ev, wake, { passive: true, capture: true });
  const rects = new Float32Array(MAX * 4), params = new Float32Array(MAX * 4);
  let dpr = 1, W = 0, H = 0;
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 1.25); W = innerWidth; H = innerHeight; wake();
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  window.addEventListener('resize', resize); resize();

  // Smooth wheel scrolling, done in the same frame as the glass: the page and the glass move together (a browser
  // scrolls on its own thread, which would let the glass trail one frame behind the cards). Boxes that scroll by
  // themselves (activity feed, dialogs, tables), keyboard, scrollbar and touch scrolling stay native.
  let target = scrollY, cur = scrollY, gliding = false;
  const scrollsItself = (el: Element | null, dy: number) => {
    for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const st = getComputedStyle(e);
      if (!/(auto|scroll)/.test(st.overflowY) || e.scrollHeight <= e.clientHeight + 1) continue;
      if ((dy < 0 && e.scrollTop > 0) || (dy > 0 && e.scrollTop + e.clientHeight < e.scrollHeight - 1)) return true;
    }
    return false;
  };
  if (!reduce) window.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.defaultPrevented || Math.abs(e.deltaX) > Math.abs(e.deltaY) || scrollsItself(e.target as Element, e.deltaY)) return;
    if (document.querySelector('.modal-bg')) return; // a dialog is open: leave the page alone
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
    if (!gliding) { cur = scrollY; target = scrollY; }
    target = Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, target + dy));
    gliding = true; wake();
  }, { passive: false });
  // scrollbar / keyboard / links moved the page: follow it
  window.addEventListener('scroll', () => { if (!gliding) { cur = target = scrollY; } }, { passive: true });

  const t0 = performance.now(); let last = 0;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    if (gliding) {
      cur += (target - cur) * 0.2;
      if (Math.abs(target - cur) < 0.6) { cur = target; gliding = false; }
      window.scrollTo(0, cur); wake();
    }
    const settling = items.some((it) => Math.abs(it.hover - Math.round(it.hover)) > 0.01 || Math.abs(it.alpha - Math.round(it.alpha)) > 0.01);
    if (now >= busyUntil && !settling && now - last < 50) return;
    last = now;
    let n = 0;
    for (const it of items) {
      if (n >= MAX) break;
      const r = it.el.getBoundingClientRect();
      if (r.bottom < -40 || r.top > H + 40 || r.width < 4 || !it.el.isConnected) continue;
      const side = it.el.classList.contains('side');
      // follow the CSS fade-in (cards blur in) and any element opacity
      const shown = !it.el.classList.contains('reveal') || it.el.classList.contains('in');
      it.alpha += ((shown ? 1 : 0) - it.alpha) * 0.25;
      const over = mx >= r.left && mx <= r.right && my >= r.top && my <= r.bottom && !side;
      it.hover += ((over ? 1 : 0) - it.hover) * 0.15;
      const rad = side ? 0 : (it.rad ??= parseFloat(getComputedStyle(it.el).borderTopLeftRadius) || 18);
      rects.set([r.left, r.top, r.width, r.height], n * 4);
      params.set([Math.min(rad, r.height / 2, r.width / 2), it.hover, it.alpha, side ? 1 : 0], n * 4);
      n++;
    }
    gl.uniform2f(uRes, W, H); gl.uniform1f(uDpr, dpr); gl.uniform1f(uTime, reduce ? 0 : (now - t0) / 1000);
    gl.uniform2f(uMouse, mx, my); gl.uniform1i(uN, n);
    gl.uniform4fv(uRect, rects); gl.uniform4fv(uP, params);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  requestAnimationFrame(frame);
  return true;
}
