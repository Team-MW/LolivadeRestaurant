/** Une portion du chemin : position au cours du temps, en partant avec l’élan déjà pris. */
interface Trajet {
  de: number;
  a: number;
  duree: number;
  elan: number;
}

const position = ({ de, a, duree, elan }: Trajet, t: number) => de + (a - de) * t * t * (3 - 2 * t) + elan * duree * t * (1 - t) ** 2;
const vitesse = ({ de, a, duree, elan }: Trajet, t: number) => ((a - de) * 6 * t * (1 - t)) / duree + elan * (1 - t) * (1 - 3 * t);

/** Nombre d’images clés par mouvement : le navigateur relie les points. */
const PAS = 24;

/**
 * Fait avancer la lumière sur le logo gravé, à mesure que la scène se prépare, puis l’efface derrière la dorure.
 * Chaque mouvement est calculé d’avance puis confié au navigateur : il reste fluide même quand la page travaille.
 */
export class Trace {
  private readonly dessin: HTMLElement;
  private readonly cadre: HTMLElement;
  private readonly lumiere: HTMLElement;
  private animation: Animation | null = null;
  private trajet: Trajet | null = null;

  constructor(private readonly racine: HTMLElement) {
    this.dessin = racine.querySelector<HTMLElement>("[data-dessin]")!;
    this.cadre = racine.querySelector<HTMLElement>("[data-cadre]")!;
    this.lumiere = racine.querySelector<HTMLElement>("[data-lumiere]")!;
  }

  /** Amène la lumière à `part` du dessin : 0 au bord gauche, 1 au bord droit. */
  avancer(part: number, duree: number): Promise<unknown> {
    const largeur = this.dessin.offsetWidth;
    if (!largeur) return Promise.resolve(); // les images fixes ont pris la place : plus rien à voir
    const a = part * largeur;
    const de = new DOMMatrixReadOnly(getComputedStyle(this.lumiere).transform).m41;
    if (a - de < 1) return this.animation?.finished ?? Promise.resolve();
    const avant = this.animation?.effect?.getComputedTiming().progress;
    const elan = this.trajet && avant != null ? vitesse(this.trajet, avant) : 0;
    const trajet: Trajet = { de, a, duree, elan: Math.min(Math.max(elan, 0), (2.8 * (a - de)) / duree) };
    const images = Array.from({ length: PAS + 1 }, (_, i) => ({ transform: `translateX(${position(trajet, i / PAS)}px)` }));
    const ancienne = this.animation;
    this.animation = this.lumiere.animate(images, { duration: duree, fill: "forwards" });
    ancienne?.cancel();
    this.trajet = trajet;
    return this.animation.finished;
  }

  /** Efface le tracé de gauche à droite. `front(t)` : part du dessin déjà dorée à l’instant t, de 0 à 1. */
  effacer(front: (t: number) => number, duration: number) {
    const parts = Array.from({ length: PAS + 1 }, (_, i) => front(i / PAS) * 100);
    const temps = { duration, fill: "forwards" } as const;
    // le cadre avance, le dessin recule d’autant : il ne bouge pas, il est seulement découvert
    this.cadre.animate(parts.map((p) => ({ transform: `translateX(${p}%)` })), temps);
    this.cadre.firstElementChild?.animate(parts.map((p) => ({ transform: `translateX(${-p}%)` })), temps);
  }

  arreter() {
    this.racine.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
    this.animation = this.trajet = null;
  }
}
