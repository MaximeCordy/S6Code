// ============================================================
// PHOTO DE L'AUTEUR AU SURVOL DU LIEN « Maxime Cordy » (pied de page)
// ============================================================
// Au survol du lien, la photo apparaît sous le curseur et le suit exactement tant qu'il reste
// sur le lien ; elle disparaît quand on le quitte. Aucune animation. Souris uniquement.

import photoUrl from "../image/maxime.jpg";

const SIZE = 40; // côté de la photo (px)

export function initCreditPhoto() {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const link = document.querySelector(".footer-credit-link");
  if (!link || link.dataset.photoReady) return;
  link.dataset.photoReady = "true";

  let img = null;

  function ensure() {
    if (img) return img;
    img = document.createElement("img");
    img.className = "credit-photo";
    img.src = photoUrl;
    img.alt = "";
    img.setAttribute("aria-hidden", "true");
    img.decoding = "async";
    img.style.width = img.style.height = SIZE + "px"; // la taille se règle ici (SIZE)
    document.body.appendChild(img);
    return img;
  }

  // la photo est centrée sur le curseur
  function place(e) {
    img.style.transform = `translate(${Math.round(e.clientX - SIZE / 2)}px, ${Math.round(e.clientY - SIZE / 2)}px)`;
  }

  link.addEventListener("mouseenter", (e) => {
    ensure();
    place(e); // d'abord à la bonne place, ensuite visible
    img.classList.add("is-on");
  });
  link.addEventListener("mousemove", (e) => img && place(e), { passive: true });
  link.addEventListener("mouseleave", () => img?.classList.remove("is-on"));
}
