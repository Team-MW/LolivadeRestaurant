import type Lenis from "lenis";

let lenis: Lenis | null = null;

export function utiliserLenis(instance: Lenis | null) {
  lenis = instance;
}

const douceur = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Défile jusqu’à une ancre : plus c’est loin, plus la chute est longue, sans jamais faire attendre. */
export function allerA(ancre: string) {
  const cible = document.getElementById(ancre.replace(/^.*#/, ""));
  if (!cible) return false;
  if (cible.tabIndex < 0) cible.tabIndex = -1;
  if (lenis) {
    const y = cible.getBoundingClientRect().top + window.scrollY - parseFloat(getComputedStyle(cible).scrollMarginTop || "0");
    const ecrans = Math.abs(y - window.scrollY) / window.innerHeight;
    lenis.scrollTo(y, { duration: Math.min(3.4, 1 + ecrans * 0.2), easing: douceur, force: true, onComplete: () => cible.focus({ preventScroll: true }) });
  } else {
    cible.scrollIntoView();
    cible.focus({ preventScroll: true });
  }
  return true;
}

/** Arrête l’élan sur place : la page suivante s’ouvre en haut, sans glisser. */
export function figer() {
  lenis?.scrollTo(window.scrollY, { immediate: true, force: true });
}
