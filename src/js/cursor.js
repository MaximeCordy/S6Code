// ============================================================
// CURSEUR "FIL"
// ============================================================
// Usage : import { initCursor } from "./cursor.js";  puis initCursor(namespace) à chaque page.
// - Traînée : petit fil à 5 points (ressort + frottement) qui suit la souris, comme au début.
//   Souris uniquement (rien au doigt), et sans animation si l'utilisateur les réduit.
// - Écran d'accueil de chaque page (desktop) : le curseur devient le mot « Scroll » (à la place de
//   l'ancien indice en bas de l'écran). Voir initScrollLabel.
// - Plus de dessin au clic : le fond n'est plus gribouillable.

// Réglages de la traînée (ressort / frottement)
const TRAIL = {
  index: { spring: 0.4, friction: 0.5 },
};
const POINTS = 5; // longueur de la traînée (plus petit = plus court)
const WIDTH = 0.5; // épaisseur de la traînée

// Couleur : celle de la typographie de la page (la même pour le fil et pour « Scroll »)
const PAGE_COLOR = {
  index: "#313131",
  dante: "#313131",
  conversation: "#313131",
  maladie: "#6e6e6e", // --maladie
  autoportrait: "#585858", // --auto-text
};
let color = PAGE_COLOR.index;

const IDLE_DELAY = 6000; // sans souris : le fil se remet à se promener seul

const isMouse = () => matchMedia("(hover: hover) and (pointer: fine)").matches;

let started = false;
const params = TRAIL.index;

const pointer = { x: 0.5 * innerWidth, y: 0.5 * innerHeight };
let moved = false;
let idleTimer = null;

function start() {
  started = true;

  const trailCv = document.createElement("canvas");
  trailCv.setAttribute("aria-hidden", "true");
  trailCv.style.cssText =
    "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483000";
  document.body.appendChild(trailCv);
  const ctx = trailCv.getContext("2d");

  let W = 0,
    H = 0;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth;
    H = innerHeight;
    trailCv.width = W * dpr;
    trailCv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      moved = true;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => (moved = false), IDLE_DELAY);
    },
    { passive: true },
  );
  addEventListener("resize", resize);
  resize();

  // Chaîne de points reliés par des ressorts
  const trail = Array.from({ length: POINTS }, () => ({
    x: pointer.x,
    y: pointer.y,
    dx: 0,
    dy: 0,
  }));

  function frame(t) {
    if (!moved) {
      // sans souris : le fil se promène seul
      pointer.x = (0.5 + 0.3 * Math.cos(0.0008 * t) * Math.sin(0.002 * t)) * innerWidth;
      pointer.y = (0.5 + 0.2 * Math.cos(0.002 * t) + 0.1 * Math.cos(0.004 * t)) * innerHeight;
    }
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = color;

    trail.forEach((p, i) => {
      const prev = i === 0 ? pointer : trail[i - 1];
      const spring = i === 0 ? 0.4 * params.spring : params.spring;
      p.dx += (prev.x - p.x) * spring;
      p.dy += (prev.y - p.y) * spring;
      p.dx *= params.friction;
      p.dy *= params.friction;
      p.x += p.dx;
      p.y += p.dy;
    });

    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(trail[0].x, trail[0].y);
    for (let i = 1; i < trail.length - 1; i++) {
      const xc = 0.5 * (trail[i].x + trail[i + 1].x);
      const yc = 0.5 * (trail[i].y + trail[i + 1].y);
      ctx.quadraticCurveTo(trail[i].x, trail[i].y, xc, yc);
      ctx.lineWidth = WIDTH * (POINTS - i);
      ctx.stroke();
    }
    ctx.lineTo(trail[trail.length - 1].x, trail[trail.length - 1].y);
    ctx.stroke();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// ---- Curseur « Scroll » sur l'écran d'accueil (héros) de chaque salle ----
const HERO = ".hero_index, .hero_dante, .hero_conversation, .hero_maladie";
// éléments cliquables / interface : on y garde le curseur normal
const KEEP_CURSOR =
  'a[href], button, input, select, textarea, label, summary, [role="button"], .bubble, #info-panel, #tl-nav, .tour, .audio-popup, .header-index';
let labelStarted = false;

function initScrollLabel() {
  if (labelStarted) return;
  labelStarted = true;
  const root = document.documentElement;
  const label = document.createElement("div");
  label.setAttribute("aria-hidden", "true");
  label.textContent = "Scroll";
  label.style.cssText =
    "position:fixed;left:0;top:0;pointer-events:none;z-index:2147483002;opacity:0;" +
    "font:500 13px/1 Poppins,sans-serif;letter-spacing:0.2em;text-transform:uppercase;" +
    "transition:opacity 0.2s ease;will-change:transform";
  document.body.appendChild(label);

  let x = -100,
    y = -100,
    target = null,
    on = false;
  const desktop = matchMedia("(min-width: 1025px)");

  function update() {
    let show = false;
    if (desktop.matches && !root.classList.contains("tour-open")) {
      const hero = document.querySelector(HERO);
      if (hero) {
        const r = hero.getBoundingClientRect();
        show = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      }
      if (show && target?.closest?.(KEEP_CURSOR)) show = false;
    }
    if (show) {
      label.style.color = color;
      label.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
    }
    if (show !== on) {
      on = show;
      label.style.opacity = show ? "1" : "0";
      root.classList.toggle("scroll-cursor", show);
    }
  }

  addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      x = e.clientX;
      y = e.clientY;
      target = e.target;
      update();
    },
    { passive: true },
  );
  addEventListener("scroll", update, { passive: true }); // le héros défile sous un curseur immobile
  root.addEventListener("pointerleave", () => {
    x = y = -100;
    update();
  });
  root.classList.add("has-scroll-cursor"); // masque l'ancien indice « Scroll » (voir _layout.scss)
}

export function initCursor(namespace) {
  // Souris uniquement ; rien si l'utilisateur réduit les animations
  if (!isMouse()) return;
  const ns = namespace || document.querySelector("[data-barba-namespace]")?.dataset.barbaNamespace;
  color = PAGE_COLOR[ns] || PAGE_COLOR.index;
  initScrollLabel();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (!started) start();
}
