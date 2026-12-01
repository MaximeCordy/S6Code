// ============================================================
// TUTO DE PREMIÈRE VISITE
// ============================================================
// Affiché une seule fois (mémorisé dans le navigateur) à la première arrivée sur l'accueil :
// un projecteur éclaire tour à tour les commandes du site, avec une courte explication.
// Usage : import { initTour } from "./tour.js";  puis initTour(lenis) une fois l'arrivée terminée.
// Pour le revoir : ouvrir index.html?tour (ou effacer la clé STORAGE_KEY du stockage local).

import gsap from "gsap";
import { t } from "./i18n.js";

const STORAGE_KEY = "gds-tour-v1";

// Étapes : cible (sélecteur, ou null = carte centrée) + texte. `reveal` : la commande peut être
// masquée par le site hors contexte (ex. audio sans récit), on l'affiche le temps de l'étape.
const STEPS = [
  {
    // accueil : on reprend la phrase d'introduction du héros, sans commande éclairée
    welcome: true,
    target: null,
    title: "Bienvenue",
    text: "Bienvenue dans la Galerie des Souvenirs, un musée immersif, où chaque salle raconte une histoire et chaque œuvre devient un indice, où l'art de William révèle peu à peu un destin tragique.",
  },
  {
    target: "#tl-nav",
    title: "Les salles de la galerie",
    text: "Chaque petite maison est une salle différente, où le lieu et l'ambiance se prêtent à l'histoire. Parcourez-les en cliquant dessus, mais il est préférable de suivre l'histoire dans son cours.",
  },
  {
    target: "#lang-toggle",
    title: "La langue",
    text: "Vous pouvez changer de langue si vous le souhaitez.",
  },
  {
    target: "#audio-toggle",
    reveal: true,
    title: "Le récit audio",
    text: "Le bouton AUDIO vous guide dans la visite grâce au récit de la femme de William.",
  },
  {
    target: "#info-toggle",
    reveal: true,
    title: "Les informations",
    text: "Le bouton INFO vous permet de découvrir des informations sur les œuvres d’art et leur époque.",
  },
  {
    target: null,
    final: true,
    title: "Bonne visite",
    // une phrase par ligne
    text: [
      "Pour découvrir la galerie, scrollez vers le bas.",
      "À la fin d'une salle, scrollez pour passer à la suivante.",
      "Scrollez dans l'autre sens pour revenir.",
      "Que votre visite soit inoubliable.",
    ],
  },
];

function seen() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false; // stockage indisponible (navigation privée...) : on montre le tuto
  }
}
function markSeen() {
  try {
    localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    /* sans stockage, le tuto reviendra à la prochaine visite */
  }
}

// Même animation que les textes du site (data-animate-text) : chaque mot monte de derrière
// un masque, l'un après l'autre (voir text-animation-addon.js).
function revealWords(el, { delay = 0.2, animate = true } = {}) {
  const words = el.textContent.split(/(\s+)/);
  el.textContent = "";
  const spans = [];
  for (const word of words) {
    if (word.trim() === "") {
      el.appendChild(document.createTextNode(word));
      continue;
    }
    const wrapper = document.createElement("span");
    wrapper.style.cssText = "display:inline-block;overflow:hidden;vertical-align:bottom";
    const span = document.createElement("span");
    span.textContent = word;
    span.style.display = "inline-block";
    wrapper.appendChild(span);
    el.appendChild(wrapper);
    spans.push(span);
  }
  if (!animate) return spans;
  gsap.set(spans, { y: "100%" });
  gsap.to(spans, { y: "0%", duration: 2, stagger: 0.03, ease: "power4.out", delay });
  return spans;
}

export function initTour(lenis) {
  // ?tour dans l'adresse (ex. index.html?tour) force l'affichage, même si déjà vu
  const forced = new URLSearchParams(location.search).has("tour");
  if ((seen() && !forced) || document.querySelector(".tour")) return;
  if (matchMedia("print").matches) return;

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let index = 0;
  let revealed = null; // commande temporairement affichée : { el }

  // ---- DOM ----
  const root = document.createElement("div");
  root.className = "tour" + (reduced ? " tour--static" : "");
  root.tabIndex = -1;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", "tour-title");
  root.innerHTML = `
    <div class="tour__spot" aria-hidden="true"></div>
    <div class="tour__card">
      <div class="tour__head">
        <h2 class="tour__title" id="tour-title"></h2>
        <span class="tour__dots" aria-hidden="true">${STEPS.map(() => "<i></i>").join("")}</span>
      </div>
      <p class="tour__text"></p>
      <div class="tour__actions">
        <button type="button" class="tour__skip"></button>
        <span class="tour__hint"></span>
      </div>
    </div>`;
  document.body.appendChild(root);
  const spot = root.querySelector(".tour__spot");
  const card = root.querySelector(".tour__card");
  const dots = [...root.querySelectorAll(".tour__dots i")];
  const titleEl = root.querySelector(".tour__title");
  const textEl = root.querySelector(".tour__text");
  const skipBtn = root.querySelector(".tour__skip");

  // Cadre de la carte : papier + filet fin, coins arrondis vers l'intérieur (comme l'accueil)
  const NS = "http://www.w3.org/2000/svg";
  const frame = document.createElementNS(NS, "svg");
  frame.setAttribute("class", "tour__frame");
  frame.setAttribute("aria-hidden", "true");
  const framePath = document.createElementNS(NS, "path");
  frame.appendChild(framePath);
  card.insertBefore(frame, card.firstChild);
  const CORNER = 28;
  function drawFrame() {
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const r = Math.min(CORNER, w / 4, h / 4);
    frame.setAttribute("viewBox", `0 0 ${w} ${h}`);
    framePath.setAttribute(
      "d",
      `M${r} 0H${w - r}A${r} ${r} 0 0 0 ${w} ${r}V${h - r}A${r} ${r} 0 0 0 ${w - r} ${h}H${r}A${r} ${r} 0 0 0 0 ${h - r}V${r}A${r} ${r} 0 0 0 ${r} 0Z`,
    );
  }
  const frameObserver = new ResizeObserver(drawFrame);
  frameObserver.observe(card);
  drawFrame();
  const hintEl = root.querySelector(".tour__hint");
  const actionsEl = root.querySelector(".tour__actions");

  document.documentElement.classList.add("tour-open");
  lenis?.stop();

  // ---- Affichage d'une étape ----
  function hideRevealed() {
    if (revealed) {
      revealed.el.classList.add("hidden");
      revealed = null;
    }
  }

  function place(rect) {
    const vw = innerWidth;
    const vh = innerHeight;
    const m = 16;
    // largeur de la carte : plus large pour l'accueil et la dernière étape (texte plus long)
    const wide = root.classList.contains("tour--welcome") ? 640 : root.classList.contains("tour--final") ? 580 : 340;
    const w = Math.min(wide, vw - 2 * m);
    card.style.width = w + "px";
    const h = card.offsetHeight;
    let x;
    let y;
    if (!rect) {
      x = (vw - w) / 2;
      y = (vh - h) / 2;
    } else if (vw < 640) {
      // petit écran : la carte passe au-dessus ou au-dessous de la commande
      x = (vw - w) / 2;
      y = rect.top > vh / 2 ? rect.top - m - h : rect.bottom + m;
    } else {
      const cy = Math.min(Math.max(rect.top + rect.height / 2 - h / 2, m), vh - h - m);
      const cx = Math.min(Math.max(rect.left + rect.width / 2 - w / 2, m), vw - w - m);
      if (rect.left - m - w >= m) {
        x = rect.left - m - w; // à gauche de la commande
        y = cy;
      } else if (rect.right + m + w <= vw - m) {
        x = rect.right + m; // à droite
        y = cy;
      } else if (rect.top - m - h >= m) {
        x = cx;
        y = rect.top - m - h; // au-dessus
      } else {
        x = cx;
        y = rect.bottom + m; // au-dessous
      }
    }
    y = Math.min(Math.max(y, m), Math.max(vh - h - m, m));
    card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  function show(i) {
    index = i;
    const step = STEPS[i];
    hideRevealed();

    const el = step.target ? document.querySelector(step.target) : null;
    if (el && step.reveal && el.classList.contains("hidden")) {
      el.classList.remove("hidden");
      revealed = { el };
    }

    root.classList.toggle("tour--welcome", !!step.welcome);
    root.classList.toggle("tour--final", !!step.final);
    gsap.killTweensOf(root.querySelectorAll(".tour__card span span"));
    titleEl.textContent = t(step.title);
    textEl.textContent = "";
    const lines = [];
    for (const line of [].concat(step.text)) {
      const span = document.createElement("span");
      span.className = "tour__line";
      span.textContent = t(line);
      textEl.append(span);
      lines.push(span);
    }
    // animation mot par mot sur le titre seulement ; le petit texte apparaît tel quel.
    // Exception : l'écran d'accueil n'a pas de titre, sa grande phrase fait office de titre.
    const animate = !reduced;
    revealWords(titleEl, { delay: 0.1, animate });
    if (step.welcome) lines.forEach((line) => revealWords(line, { delay: 0.2, animate }));
    dots.forEach((d, k) => d.classList.toggle("is-on", k === i));
    // le message « Cliquez pour continuer » n'apparaît que sur l'écran d'accueil (pas dans les cartes)
    hintEl.textContent = t("Cliquez pour continuer");
    hintEl.hidden = !step.welcome;
    skipBtn.textContent = t("Passer");
    skipBtn.hidden = i === STEPS.length - 1;
    actionsEl.hidden = !!step.final;

    // laisser le navigateur recalculer la mise en page (commande tout juste affichée)
    requestAnimationFrame(() => layout(el));
    root.focus({ preventScroll: true });
  }

  function layout(el) {
    if (!el || el.offsetParent === null && getComputedStyle(el).position !== "fixed") {
      // pas de commande à éclairer : projecteur réduit au centre (sert de fond sombre)
      spot.style.cssText = `top:${innerHeight / 2}px;left:${innerWidth / 2}px;width:0;height:0;border-radius:0`;
      place(null);
      return;
    }
    const r = el.getBoundingClientRect();
    const pad = 8;
    const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 14;
    const box = {
      top: r.top - pad,
      left: r.left - pad,
      width: r.width + 2 * pad,
      height: r.height + 2 * pad,
    };
    const rad = Math.min(radius + pad, box.width / 2, box.height / 2);
    spot.style.cssText = `top:${box.top}px;left:${box.left}px;width:${box.width}px;height:${box.height}px;border-radius:${rad}px`;
    place({ top: box.top, bottom: box.top + box.height, left: box.left, right: box.left + box.width, width: box.width, height: box.height });
  }

  function close() {
    hideRevealed();
    markSeen();
    frameObserver.disconnect();
    removeEventListener("resize", onResize);
    removeEventListener("keydown", onKey, true);
    document.documentElement.classList.remove("tour-open");
    lenis?.start();
    root.classList.add("tour--out");
    setTimeout(() => root.remove(), reduced ? 0 : 300);
  }

  const next = () => (index >= STEPS.length - 1 ? close() : show(index + 1));
  const onResize = () => {
    const step = STEPS[index];
    layout(step.target ? document.querySelector(step.target) : null);
  };
  const onKey = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowRight" || e.key === "Enter" || e.key === " ") {
      if (e.target === skipBtn) return;
      e.preventDefault();
      next();
    } else if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      show(index - 1);
    }
  };

  // un clic n'importe où (fond grisé ou carte) passe à l'étape suivante ; « Passer » ferme
  root.addEventListener("click", (e) => {
    if (e.target.closest(".tour__skip")) return;
    next();
  });
  skipBtn.addEventListener("click", close);
  addEventListener("resize", onResize);
  addEventListener("keydown", onKey, true);

  show(0);
  requestAnimationFrame(() => root.classList.add("tour--in"));
}
