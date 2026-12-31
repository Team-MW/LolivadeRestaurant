"use client";

import { useEffect } from "react";

/** Un titre changé dans content/textes.ts n’a plus la largeur prévue : on la remesure, pour qu’il tienne dans sa colonne. */
function ajuster(titre: HTMLElement) {
  const texte = titre.lastElementChild;
  if (!texte) return;
  const zone = document.createRange();
  zone.selectNodeContents(texte);
  const em = zone.getBoundingClientRect().width / parseFloat(getComputedStyle(texte).fontSize);
  const prevu = Number(titre.style.getPropertyValue("--em"));
  if (em > 0 && Math.abs(em / prevu - 1) > 0.03) titre.style.setProperty("--em", em.toFixed(3));
}

/** Dore les titres un à un, quand ils entrent dans l’écran. */
export function Dorure() {
  useEffect(() => {
    document.fonts.ready.then(() => document.querySelectorAll<HTMLElement>("[data-dore]").forEach(ajuster));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          (target as HTMLElement).dataset.dore = "oui";
          observer.unobserve(target);
        }
      },
      { threshold: 0.6 },
    );
    document.querySelectorAll('[data-dore=""]').forEach((titre) => observer.observe(titre));
    return () => observer.disconnect();
  }, []);
  return null;
}
