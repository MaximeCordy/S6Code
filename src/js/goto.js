// ============================================================
// TÉLÉPORTATION : fait défiler la page jusqu'à une position (utilisé par le panneau d'infos)
// ============================================================
// Court et nerveux : on « saute » jusqu'à l'œuvre plutôt que de longuement glisser.
// Les sections qui placent leurs images autrement qu'en flux normal (conversation, autoportrait)
// répondent à l'évènement "artwork-goto" lancé par info.js et décident elles-mêmes de la position.

export const docTop = (el) => el.getBoundingClientRect().top + window.scrollY;

export function scrollToY(y) {
  const top = Math.max(0, Math.round(y));
  const lenis = window.__lenis;
  if (lenis) {
    lenis.scrollTo(top, {
      duration: 0.7,
      easing: (t) => 1 - Math.pow(1 - t, 4),
      force: true,
    });
  } else {
    window.scrollTo({ top, behavior: "smooth" });
  }
}
