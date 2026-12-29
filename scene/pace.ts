import { MathUtils } from "three";

export interface Quality {
  /** Échantillons par pixel, pour lisser les bords. */
  samples: number;
  /** Part des pixels de l’écran, en largeur comme en hauteur. */
  finesse: number;
}

/** De la plus belle à la plus légère. `cost` : temps relatif d’une image, relevé sur les décors du site. */
const QUALITIES: (Quality & { cost: number })[] = [
  { samples: 4, finesse: 1, cost: 1 },
  { samples: 2, finesse: 1, cost: 0.65 },
  { samples: 2, finesse: 0.85, cost: 0.47 },
  { samples: 2, finesse: 0.72, cost: 0.34 },
  { samples: 0, finesse: 0.72, cost: 0.22 },
  { samples: 0, finesse: 0.6, cost: 0.155 },
  { samples: 0, finesse: 0.5, cost: 0.11 },
];
const LAST = QUALITIES.length - 1;

/** Part du temps d’une image laissée à la scène ; le navigateur a besoin du reste. */
const SHARE = 0.6;
/** Au-delà de ce temps par image, en millisecondes, mieux vaut des images fixes qu’une animation qui saccade. */
export const TOO_SLOW = 45;

/** La prochaine image ; dans un onglet en arrière-plan, qui n’en dessine pas, on avance sans l’attendre. */
export const nextFrame = () =>
  new Promise<number>((resolve) => {
    if (document.hidden) setTimeout(() => resolve(performance.now()));
    else requestAnimationFrame(resolve);
  });

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1];

/** Durée d’un rafraîchissement de l’écran, relevée au repos, en millisecondes. */
async function refresh() {
  const gaps: number[] = [];
  let before = await nextFrame();
  for (let i = 0; i < 9; i++) {
    const now = await nextFrame();
    gaps.push(now - before);
    before = now;
  }
  return MathUtils.clamp(median(gaps), 4, 34);
}

/** Accorde la qualité de l’image à ce que l’appareil sait dessiner entre deux rafraîchissements de l’écran. */
export class Pace {
  private level: number;
  private period = 1000 / 60;
  /** Une image dessinée tous les `stride` rafraîchissements. */
  private stride = 1;
  private tick = 0;
  /** Durée des dernières images, en millisecondes. */
  private gaps: number[] = [];
  /** Images à laisser passer avant de juger : le temps de l’ouverture, puis d’un changement. */
  private wait = 180;
  /** Tentatives de retour à une meilleure qualité, de plus en plus espacées. */
  private raises = 0;

  /** `finest` : la meilleure qualité utile sur cet écran. `measure` chronomètre une image à une position de la page. */
  constructor(
    private readonly finest: 0 | 1,
    private readonly measure: (scroll: number) => number,
    private readonly apply: (quality: Quality) => void,
  ) {
    this.level = finest;
  }

  get quality(): Quality {
    return QUALITIES[this.level];
  }

  private get budget() {
    return this.period * this.stride * SHARE;
  }

  /** Faut-il dessiner à ce rafraîchissement-ci ? */
  due() {
    return ++this.tick % this.stride === 0;
  }

  /** Se règle avant l’ouverture sur les passages les plus lourds. Répond `false` si l’appareil ne peut pas suivre. */
  async tune(heavy: number[]) {
    const cost = async () => {
      let worst = 0;
      for (const scroll of heavy) {
        await nextFrame();
        worst = Math.max(worst, this.measure(scroll));
      }
      return worst;
    };
    let ms = await cost();
    this.period = await refresh();
    // un deuxième avis avant de réduire la qualité : la machine était peut-être occupée ailleurs
    if (ms > this.budget) ms = Math.min(ms, await cost());
    this.stride = this.rhythm(ms);
    while (ms > this.budget && this.level < LAST) {
      this.settle(ms, this.level + 1, LAST);
      ms = await cost();
    }
    // rien n’y suffit : trente images par seconde bien régulières
    if (ms > this.period * this.stride * 0.9) this.stride *= 2;
    return ms < TOO_SLOW;
  }

  /** À chaque image. Si elles traînent, on allège ; si l’on avait allégé pour rien, on se ravise dès que la page est calme. */
  watch(seconds: number, scroll: number, calm: boolean) {
    if (this.wait > 0) {
      this.wait--;
      return;
    }
    if (seconds > 0.25) return;
    this.gaps.push(seconds * 1000);
    if (this.gaps.length < 50) return;
    const { gaps } = this;
    this.gaps = [];
    const late = gaps.reduce((sum, gap) => sum + gap) / gaps.length > this.period * this.stride * 1.17;
    if (!late && !(calm && this.level > this.finest && this.raises < 6)) return;

    const ms = this.measure(scroll);
    this.wait = 60;
    if (!late) {
      this.stride = this.rhythm(ms);
      this.settle(ms * 1.15, this.finest, this.level);
      this.wait = 90 * 2 ** this.raises++;
    } else if (ms > this.budget && this.level < LAST) this.settle(ms, this.level + 1, LAST);
    else {
      // la scène n’y est pour rien : économiseur de batterie, autre écran… on en prend acte
      this.period = Math.min(median(gaps) / this.stride, 34);
      this.stride = this.rhythm(ms);
      this.wait = 600;
    }
  }

  /** Un écran rapide n’a pas besoin de toutes ses images : une sur deux, régulière, vaut mieux qu’une cadence qui hésite. */
  private rhythm(ms: number) {
    let stride = 1;
    while (ms > this.period * stride * SHARE && this.period * (stride + 1) < 17.5) stride++;
    return stride;
  }

  /** La meilleure qualité qui tienne dans le budget, entre deux niveaux, d’après la durée `ms` d’une image actuelle. */
  private settle(ms: number, from: number, to: number) {
    const unit = ms / QUALITIES[this.level].cost;
    let level = from;
    while (level < to && unit * QUALITIES[level].cost > this.budget) level++;
    if (level === this.level) return;
    this.level = level;
    this.apply(this.quality);
  }
}
