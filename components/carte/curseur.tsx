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

    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          corps.querySelectorAll("[data-famille]").forEach((lien) => {
            if (lien.getAttribute("data-famille") === target.id) lien.setAttribute("aria-current", "true");
            else lien.removeAttribute("aria-current");
          });
        }
      },
      { rootMargin: "-35% 0px -60% 0px" },
    );
    corps.querySelectorAll("section[id]").forEach((famille) => observer.observe(famille));

    return () => {
      corps.removeEventListener("pointerover", survol);
      corps.removeEventListener("pointerleave", sortie);
      observer.disconnect();
    };
  }, []);
  return null;
}
