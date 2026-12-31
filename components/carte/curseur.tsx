"use client";

import { useEffect } from "react";

/**
 * Deux petites choses vivantes sur la carte : l’olive roule jusqu’au plat survolé,
 * et le repère de gauche suit la famille en cours de lecture.
 */
export function Curseur() {
  useEffect(() => {
    const corps = document.querySelector<HTMLElement>("[data-carte]");
    if (!corps) return;

    const survol = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const plat = (event.target as Element).closest<HTMLElement>("[data-plat]");
      if (!plat) {
        delete corps.dataset.survol;
        return;
      }
      corps.dataset.survol = "";
      corps.style.setProperty("--y", `${plat.offsetTop + plat.offsetHeight / 2}px`);
      // l’olive roule : un tour pour une circonférence parcourue
      corps.style.setProperty("--tour", `${(plat.offsetTop + plat.offsetHeight / 2) * 1.6}deg`);
    };
    const sortie = () => delete corps.dataset.survol;
    corps.addEventListener("pointerover", survol);
    corps.addEventListener("pointerleave", sortie);

    const familles = [...corps.querySelectorAll("section[id]")];
    const observer = new IntersectionObserver(
      () => {
        // la dernière famille dont le titre a passé la ligne, même si la page a sauté par-dessus les autres
        const courante = familles.filter((famille) => famille.getBoundingClientRect().top < window.innerHeight * 0.4).at(-1) ?? familles[0];
        corps.querySelectorAll("[data-famille]").forEach((lien) => {
          if (lien.getAttribute("data-famille") === courante?.id) lien.setAttribute("aria-current", "true");
          else lien.removeAttribute("aria-current");
        });
      },
      { rootMargin: "-35% 0px -60% 0px" },
    );
    familles.forEach((famille) => observer.observe(famille));

    return () => {
      corps.removeEventListener("pointerover", survol);
      corps.removeEventListener("pointerleave", sortie);
      observer.disconnect();
    };
  }, []);
  return null;
}
