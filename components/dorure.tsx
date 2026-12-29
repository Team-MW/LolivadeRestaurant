"use client";

import { useEffect } from "react";

/** Dore les titres un à un, quand ils entrent dans l’écran. */
export function Dorure() {
  useEffect(() => {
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
