// ============================================================
// PIXEL TOUCH - les pixels d'une image sont poussés par la souris
// ============================================================
// Usage : import { initPixelTouch } from "./pixel-touch.js"; initPixelTouch();  (une seule fois)
//
// Principe "sans interférence" : au repos, RIEN n'est modifié dans la page. Au survol d'une
// image, un <canvas> WebGL est inséré juste après l'<img> (même parent, donc il hérite des
// transformations / de l'opacité / du clip des animations GSAP des parents) et recopie les
// transform / filter / opacity de l'<img>. Le contenu de l'<img> est masqué avec object-position
// (l'élément reste en place : outline, box-shadow, :hover et transitions CSS continuent à
// fonctionner). Quand l'effet est retombé, le canvas est retiré et tout redevient comme avant.
// Exclure une image : attribut data-no-pixel sur l'<img> ou sur un parent.

const PAD_MAX = 56;        // débordement max (px) des pixels hors du cadre
const STRENGTH = 20;       // amplitude de la déformation (px, identique pour toutes les images)
const RADIUS = 50;         // taille de la zone touchée (px, identique pour toutes les images)
const DECAY = 0.955;       // retour au calme de la déformation (souris sur l'image)
const ERASE_DECAY = 0.9965;// retour de l'assombrissement (souris sur l'image)
const LEAVE_DECAY = 0.94;  // retour au calme quand la souris a quitté l'image
const ERASE_MAX = 0.55;    // assombrissement max
const DARKEN = 0;          // assombrissement de la zone touchée (0 = aucun ; 0.3 = léger)
const DRIFT = 0.12;        // dérive des pixels (cendre)
const GRID = 112;           // résolution de la carte de déplacement
const IDLE_MS = 700;       // souris immobile plus longtemps que ça = on laisse retomber
const MIN_SIZE = 48;       // images plus petites (px) ignorées
const POOL_MAX = 3;        // nombre max d'images animées en même temps

const VERT = `attribute vec2 p; varying vec2 vUv;
void main(){ vUv = p*.5+.5; vUv.y = 1.-vUv.y; gl_Position = vec4(p,0.,1.); }`;
const FRAG = `precision highp float;
varying vec2 vUv;
uniform sampler2D uImg, uFlow;
uniform vec2 uPad, uScale, uPos;
uniform vec2 uStrength, uDrift, uSize;
uniform float uDarken;
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }
vec2 toTex(vec2 s){ return (s-uPos)*uScale+uPos; }
float inside(vec2 t){ vec2 e = min(t, 1.-t); return smoothstep(0., .006, min(e.x, e.y)); }
void main(){
  vec2 iuv = (vUv - uPad) / (1. - 2.*uPad);          // coordonnées dans la boîte de l'image
  vec3 fl = texture2D(uFlow, vUv).rgb;
  vec2 f = fl.rg*2.-1.;
  float er = fl.b;
  vec2 turb = (vec2(fbm(iuv*uSize/60.), fbm(iuv*uSize/60.+9.)) - .5) * er * uDrift;
  vec2 s = iuv - (f * uStrength + turb);
  vec2 t = toTex(s);
  vec4 c = texture2D(uImg, t);                        // alpha pré-multiplié
  float m = inside(s) * inside(t);
  c.rgb *= 1. - er*uDarken;
  gl_FragColor = c * m;
}`;

const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = matchMedia("(hover: hover) and (pointer: fine)");

let started = false;
const pool = [];           // renderers (canvas + contexte WebGL) réutilisables
const active = new Map();  // img -> instance en cours d'animation
const cache = new WeakMap(); // img -> true/false : éligible ?

// ---------- renderer WebGL réutilisable ----------
function makeRenderer() {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.pixelTouch = "";
  canvas.style.cssText = "position:absolute;pointer-events:none;margin:0;padding:0;border:0;";
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) return null;
  const sh = (t, s) => {
    const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o));
    return o;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const mk = (unit) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  mk(0); mk(1);
  const U = (n) => gl.getUniformLocation(prog, n);
  gl.uniform1i(U("uImg"), 0); gl.uniform1i(U("uFlow"), 1);
      gl.uniform1f(U("uDarken"), DARKEN);
  return { canvas, gl, busy: false, img: null,
    u: { pad: U("uPad"), scale: U("uScale"), pos: U("uPos"), size: U("uSize"), strength: U("uStrength"), drift: U("uDrift") } };
}

function acquire() {
  let r = pool.find((x) => !x.busy);
  if (!r) {
    if (pool.length >= POOL_MAX) {                       // plus de renderer libre : on termine le plus ancien
      const oldest = [...active.values()][0];
      if (oldest) oldest.finish();
      r = pool.find((x) => !x.busy);
    }
    if (!r) { r = makeRenderer(); if (r) pool.push(r); }
  }
  if (r) r.busy = true;
  return r;
}

// ---------- styles ----------
function injectStyle() {
  if (document.getElementById("pixel-touch-style")) return;
  const st = document.createElement("style");
  st.id = "pixel-touch-style";
  // masque seulement le BITMAP de l'image (pas l'élément) : outline, box-shadow, :hover, transitions restent
  // .pixel-touch-snap : coupe les transitions CSS pendant 2 images, uniquement au moment où on masque / ré-affiche
  // le bitmap, pour qu'il ne "glisse" pas (images qui ont transition: all).
  st.textContent =
    ".pixel-touch-on{object-fit:none!important;object-position:300vw 300vh!important}" +
    ".pixel-touch-snap{transition:none!important}";
  document.head.appendChild(st);
}

function toggleBitmap(img, hide) {
  img.classList.add("pixel-touch-snap");
  img.classList.toggle("pixel-touch-on", hide);
  requestAnimationFrame(() => requestAnimationFrame(() => img.classList.remove("pixel-touch-snap")));
}

// ---------- éligibilité ----------
function eligible(img) {
  if (cache.has(img)) {
    const c = cache.get(img);
    if (c === false) return false;
  }
  const ok = (() => {
    if (!img.isConnected || !img.complete || !img.naturalWidth) return null; // pas prête : on réessaiera
    if (img.closest("[data-no-pixel]")) return false;
    const src = (img.currentSrc || img.src || "").split("?")[0].toLowerCase();
    if (src.endsWith(".svg") || src.startsWith("data:image/svg")) return false;
    if (img.offsetWidth < MIN_SIZE || img.offsetHeight < MIN_SIZE) return false;
    if (!img.offsetParent) return false;                 // display:none ou position:fixed
    const cs = getComputedStyle(img);
    if (cs.position === "fixed") return false;
    if (parseFloat(cs.borderTopLeftRadius) > 1 || cs.clipPath !== "none") return false; // forme non rectangulaire
    return true;
  })();
  if (ok === null) return false;
  cache.set(img, ok);
  return ok;
}

// ---------- instance (une image en cours d'animation) ----------
function activate(img) {
  if (active.has(img) || reduce.matches || !finePointer.matches) return null;
  if (!eligible(img)) return null;
  const r = acquire();
  if (!r) return null;
  const { gl, canvas } = r;

  // texture (alpha pré-multiplié pour les PNG/WebP transparents)
  gl.activeTexture(gl.TEXTURE0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); }
  catch (e) { r.busy = false; cache.set(img, false); return null; }   // image bloquée (CORS...)

  const fx = new Float32Array(GRID * GRID), fy = new Float32Array(GRID * GRID), er = new Float32Array(GRID * GRID);
  const bytes = new Uint8Array(GRID * GRID * 4);
  const st = { w: 0, h: 0, pad: 0, hover: true, last: null, lastMove: performance.now(), prev: 0, raf: 0, done: false };
  const inst = { img, r, finish };

  function layout() {
    const w = img.offsetWidth, h = img.offsetHeight;
    const cs = getComputedStyle(img);
    if (w !== st.w || h !== st.h || !st.pad) {
      st.w = w; st.h = h;
      st.pad = Math.max(6, Math.min(PAD_MAX, 0.12 * Math.min(w, h)));
      const dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.style.width = w + st.pad * 2 + "px";
      canvas.style.height = h + st.pad * 2 + "px";
      canvas.width = Math.round((w + st.pad * 2) * dpr);
      canvas.height = Math.round((h + st.pad * 2) * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(r.u.size, w, h);
      gl.uniform2f(r.u.strength, STRENGTH / w, STRENGTH / h);
      gl.uniform2f(r.u.drift, DRIFT * 300 / w, DRIFT * 300 / h);
      gl.uniform2f(r.u.pad, st.pad / (w + st.pad * 2), st.pad / (h + st.pad * 2));
      // object-fit / object-position de l'image
      const fit = cs.objectFit, ca = w / h, ia = img.naturalWidth / img.naturalHeight;
      let sc = [1, 1];
      if (fit === "cover") sc = ca > ia ? [1, ia / ca] : [ca / ia, 1];
      else if (fit === "contain" || fit === "scale-down") sc = ca > ia ? [ca / ia, 1] : [1, ia / ca];
      const pp = cs.objectPosition.split(" ").map((v) => (v.endsWith("%") ? parseFloat(v) / 100 : 0.5));
      gl.uniform2f(r.u.scale, sc[0], sc[1]);
      gl.uniform2f(r.u.pos, pp[0] ?? 0.5, pp[1] ?? 0.5);
    }
    // position + recopie des styles propres à l'<img> (les parents s'appliquent d'eux-mêmes)
    canvas.style.left = img.offsetLeft - st.pad + "px";
    canvas.style.top = img.offsetTop - st.pad + "px";
    canvas.style.transform = cs.transform === "none" ? "" : cs.transform;
    canvas.style.translate = cs.translate === "none" ? "" : cs.translate;
    canvas.style.rotate = cs.rotate === "none" ? "" : cs.rotate;
    canvas.style.scale = cs.scale === "none" ? "" : cs.scale;
    const [ox, oy] = cs.transformOrigin.split(" ").map(parseFloat);
    canvas.style.transformOrigin = `${ox + st.pad}px ${oy + st.pad}px`;
    canvas.style.opacity = cs.opacity;
    canvas.style.filter = cs.filter === "none" ? "" : cs.filter;
    canvas.style.mixBlendMode = cs.mixBlendMode;
    canvas.style.zIndex = cs.zIndex === "auto" ? "" : cs.zIndex;
  }

  function splat(x, y, vx, vy) {
    const W = st.w + st.pad * 2, H = st.h + st.pad * 2;
    const gx = x / W * GRID, gy = y / H * GRID;
    const rad = RADIUS / W * GRID;
    const x0 = Math.max(0, Math.floor(gx - rad * 2.5)), x1 = Math.min(GRID - 1, Math.ceil(gx + rad * 2.5));
    const y0 = Math.max(0, Math.floor(gy - rad * 2.5)), y1 = Math.min(GRID - 1, Math.ceil(gy + rad * 2.5));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const dx = (i + 0.5 - gx) / rad, dy = (j + 0.5 - gy) / rad;
      const wgt = Math.exp(-(dx * dx + dy * dy));
      const k = j * GRID + i;
      fx[k] = Math.max(-1, Math.min(1, fx[k] + vx * wgt));
      fy[k] = Math.max(-1, Math.min(1, fy[k] + vy * wgt));
      er[k] = Math.min(ERASE_MAX, er[k] + wgt * (0.015 + 0.09 * Math.hypot(vx, vy)));
    }
  }

  inst.move = (x, y) => {            // x,y : coordonnées locales dans la boîte de l'image (px)
    st.lastMove = performance.now(); st.hover = true;
    if (st.last) {
      const vx = Math.max(-1, Math.min(1, (x - st.last.x) / 28));
      const vy = Math.max(-1, Math.min(1, (y - st.last.y) / 28));
      splat(x + st.pad, y + st.pad, vx, vy);
    }
    st.last = { x, y };
  };
  inst.leave = () => { st.hover = false; st.last = null; };

  function frame(now) {
    if (st.done) return;
    if (!img.isConnected) { finish(); return; }         // page changée (barba) : on nettoie
    if (st.hover && now - st.lastMove > IDLE_MS) { st.hover = false; st.last = null; }
    layout();
    let energy = 0;
    // retour au calme indépendant de la fréquence d'écran (60 / 120 / 144 Hz) : même durée partout
    const k = st.prev ? Math.min(3, (now - st.prev) / 16.67) : 1;
    st.prev = now;
    const fd = Math.pow(st.hover ? DECAY : Math.min(DECAY, LEAVE_DECAY), k);
    const ed = Math.pow(st.hover ? ERASE_DECAY : LEAVE_DECAY, k);
    for (let i = 0; i < GRID * GRID; i++) {
      fx[i] *= fd; fy[i] *= fd; er[i] *= ed;
      energy += Math.abs(fx[i]) + Math.abs(fy[i]) + er[i];
      bytes[i * 4] = Math.max(0, Math.min(255, (fx[i] * 0.5 + 0.5) * 255));
      bytes[i * 4 + 1] = Math.max(0, Math.min(255, (fy[i] * 0.5 + 0.5) * 255));
      bytes[i * 4 + 2] = Math.max(0, Math.min(255, er[i] * 255));
      bytes[i * 4 + 3] = 255;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GRID, GRID, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!st.hover && energy < 0.4) { finish(); return; }
    st.raf = requestAnimationFrame(frame);
  }

  function finish() {
    if (st.done) return;
    st.done = true;
    cancelAnimationFrame(st.raf);
    active.delete(img);
    // on ré-affiche l'image d'abord, et on retire le canvas 2 images plus tard : pas de trou ni de saut
    toggleBitmap(img, false);
    requestAnimationFrame(() => requestAnimationFrame(() => { canvas.remove(); r.busy = false; }));
  }

  // mise en place : 1re image dessinée AVANT de masquer l'<img> (pas de flash)
  layout();
  gl.activeTexture(gl.TEXTURE1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GRID, GRID, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(GRID * GRID * 4).fill(128));
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  img.after(canvas);
  toggleBitmap(img, true);
  active.set(img, inst);
  st.raf = requestAnimationFrame(frame);
  return inst;
}

// ---------- détection de l'image survolée ----------
function imageUnder(e) {
  const t = e.target;
  if (!(t instanceof Element)) return null;
  if (t.tagName === "IMG") return t;
  // images en pointer-events:none dans un conteneur (ex. .pic draggable) : on retrouve celle sous la souris
  if (t.children.length && t.children.length < 14) {
    for (const im of t.querySelectorAll("img")) {
      const r = im.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return im;
    }
  }
  return null;
}

// Position de la souris dans le repère de l'image (px de mise en page), même si l'image ou un parent est
// tourné / mis à l'échelle par une animation. On n'utilise pas e.offsetX : peu fiable selon les événements.
function linearOf(cs) {
  let m = new DOMMatrix();
  try {
    if (cs.rotate !== "none") m = m.rotate(parseFloat(cs.rotate) || 0);
    if (cs.scale !== "none") { const [sx, sy = sx] = cs.scale.split(" ").map(parseFloat); m = m.scale(sx, sy); }
    if (cs.transform !== "none") m = m.multiply(new DOMMatrix(cs.transform));
  } catch (e) { /* transformation 3D / inconnue : ignorée */ }
  return new DOMMatrix([m.a, m.b, m.c, m.d, 0, 0]);
}
function localPoint(e, img) {
  const r = img.getBoundingClientRect();
  let acc = new DOMMatrix();
  for (let n = img; n && n.nodeType === 1; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (cs.transform !== "none" || cs.rotate !== "none" || cs.scale !== "none") acc = linearOf(cs).multiply(acc);
  }
  let p;
  try { p = acc.inverse().transformPoint({ x: e.clientX - (r.left + r.width / 2), y: e.clientY - (r.top + r.height / 2) }); }
  catch (err) { p = { x: e.clientX - (r.left + r.width / 2), y: e.clientY - (r.top + r.height / 2) }; }
  return [img.offsetWidth / 2 + p.x, img.offsetHeight / 2 + p.y];
}

export function initPixelTouch() {
  if (started) return;
  started = true;
  injectStyle();

  let current = null;
  document.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || reduce.matches) return;
    const img = imageUnder(e);
    if (current && current !== img) { active.get(current)?.leave(); current = null; }
    if (!img) return;
    const inst = active.get(img) || activate(img);
    if (!inst) return;
    current = img;
    const [x, y] = localPoint(e, img);
    inst.move(x, y);
  }, { passive: true });

  document.documentElement.addEventListener("pointerleave", () => {
    if (current) { active.get(current)?.leave(); current = null; }
  });
}
