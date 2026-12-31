/** L’olive du logo : demi-axes et pente de son grand axe. Le mot « L’Olivade » mesure 1000 de ces unités. */
const LONG = 42.31;
const COURT = 30.69;
const PENTE = 0.6004;
/** Largeur du dessin de l’olive, dans les mêmes unités (voir components/logo.tsx). */
const DESSIN = 86;

/** Une olive n’est pas ronde : hauteur de son centre au-dessus du fil quand elle a tourné de `angle`. */
const hauteur = (angle: number) => Math.hypot(LONG * Math.sin(angle + PENTE), COURT * Math.cos(angle + PENTE));

const entre = (a: number, b: number, t: number) => a + (b - a) * t;

/** Où l’olive doit se poser : centre à l’écran, taille d’une unité du logo en pixels, inclinaison en radians. */
export interface Branche {
  x: number;
  y: number;
  unit: number;
  angle: number;
}

/** Une portion du chemin : position au cours du temps, en partant avec l’élan déjà pris. */
interface Trajet {
  de: number;
  a: number;
  duree: number;
  elan: number;
}

const position = ({ de, a, duree, elan }: Trajet, t: number) => de + (a - de) * t * t * (3 - 2 * t) + elan * duree * t * (1 - t) ** 2;
const vitesse = ({ de, a, duree, elan }: Trajet, t: number) => ((a - de) * 6 * t * (1 - t)) / duree + elan * (1 - t) * (1 - 3 * t);

/**
 * Fait rouler l’olive du chargement, sans glisser, à mesure que la scène se prépare.
 * Chaque mouvement est calculé d’avance puis confié au navigateur : il reste fluide même quand la page travaille.
 */
export class OliveRoulante {
  private readonly olive: HTMLElement;
  private readonly trace: HTMLElement;
  /** Pixels par unité du logo, pour l’olive qui roule. */
  private readonly unite: number;
  private animations: Animation[] = [];
  private trajet: Trajet | null = null;

  constructor(private readonly racine: HTMLElement) {
    this.olive = racine.querySelector<HTMLElement>("[data-olive]")!;
    this.trace = racine.querySelector<HTMLElement>("[data-trace]")!;
    this.unite = this.olive.offsetWidth / DESSIN;
  }

  private ici() {
    const m = new DOMMatrixReadOnly(getComputedStyle(this.olive).transform);
    return { x: m.m41, y: m.m42, angle: Math.atan2(m.m12, m.m11) };
  }

  private jouer(element: HTMLElement, images: Keyframe[], duration: number) {
    return element.animate(images, { duration, fill: "forwards" });
  }

  /** Roule jusqu’à `x`, compté depuis le début du fil. */
  rouler(x: number, duree: number): Promise<unknown> {
    const largeur = this.trace.offsetWidth;
    if (!largeur) return Promise.resolve(); // les images fixes ont pris la place : plus rien à voir
    const { x: de, angle: depart } = this.ici();
    if (x - de < 1) return this.animations[0]?.finished ?? Promise.resolve();
    const avant = this.animations[0]?.effect?.getComputedTiming().progress;
    const elan = this.trajet && avant != null ? vitesse(this.trajet, avant) : 0;
    const trajet: Trajet = { de, a: x, duree, elan: Math.min(Math.max(elan, 0), (2.8 * (x - de)) / duree) };

    const images: Keyframe[] = [];
    const n = Math.max(16, Math.ceil((x - de) / (this.unite * 7)));
    let angle = depart;
    let precedent = de;
    for (let i = 0; i <= n; i++) {
      const ici = position(trajet, i / n);
      angle += (ici - precedent) / (hauteur(angle) * this.unite);
      precedent = ici;
      images.push({ transform: `translate(${ici}px, ${-hauteur(angle) * this.unite}px) rotate(${angle}rad)` });
    }
    const fil = Array.from({ length: 13 }, (_, i) => ({ transform: `scaleX(${position(trajet, i / 12) / largeur})` }));
    this.remplacer([this.jouer(this.olive, images, duree), this.jouer(this.trace, fil, duree)]);
    this.trajet = trajet;
    return this.animations[0].finished;
  }

  /** Prend appui sur le fil et bondit sur la branche. */
  bondir(branche: Branche, duree: number) {
    const cadre = this.racine.getBoundingClientRect();
    const { x, y, angle } = this.ici();
    const cible = { x: branche.x - cadre.left, y: branche.y - cadre.top, taille: branche.unit / this.unite };
    const tour = Math.PI * 2;
    const arrivee = branche.angle + tour * Math.ceil((angle + 2.6 - branche.angle) / tour);
    const pose = (offset: number, px: number, py: number, sx: number, sy: number, a: number): Keyframe => ({
      offset,
      transform: `translate(${px}px, ${py}px) scale(${sx}, ${sy}) rotate(${a}rad)`,
    });

    const appui = 0.16;
    const images = [pose(0, x, y, 1, 1, angle), pose(appui, x, y * 0.82, 1.1, 0.82, angle)];
    const n = 16;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const monte = 1 - (1 - t) ** 2;
      const taille = entre(1, cible.taille, monte);
      const etire = 0.12 * (1 - t) ** 3;
      images.push(pose(appui + (1 - appui) * t, entre(x, cible.x, t), entre(y, cible.y, monte), taille * (1 - etire), taille * (1 + etire), entre(angle, arrivee, monte)));
    }
    const fil = [{ transform: getComputedStyle(this.trace).transform }, { transform: "scaleX(1)" }];
    this.remplacer([this.jouer(this.olive, images, duree), this.jouer(this.trace, fil, duree)]);
  }

  private remplacer(animations: Animation[]) {
    const anciennes = this.animations;
    this.animations = animations;
    anciennes.forEach((a) => a.cancel());
  }

  arreter() {
    this.remplacer([]);
    this.trajet = null;
  }
}
