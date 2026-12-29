/**
 * La recette : la forme de la pizza, en fonctions pures.
 * Repère : la pizza est posée dans le plan XZ, centrée sur l’origine, y vers le haut.
 */

export const SLICES = 8;
export const WEDGE = (Math.PI * 2) / SLICES;
export const RADIUS = 2.6;
/** Dessous de la pâte. */
export const BASE_Y = -0.12;

/** Générateur déterministe : la même pizza à chaque visite. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GRADIENTS = Array.from({ length: 32 }, (_, i) => [Math.cos((i / 32) * Math.PI * 2), Math.sin((i / 32) * Math.PI * 2)] as const);
const corner = (ix: number, iy: number, dx: number, dy: number) => {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const g = GRADIENTS[(h ^ (h >>> 16)) & 31];
  return g[0] * dx + g[1] * dy;
};
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Bruit de gradient 2D, à peu près entre −1 et 1. */
export function noise2(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fade(fx), v = fade(fy);
  const a = corner(ix, iy, fx, fy), b = corner(ix + 1, iy, fx - 1, fy);
  const c = corner(ix, iy + 1, fx, fy - 1), d = corner(ix + 1, iy + 1, fx - 1, fy - 1);
  return 1.5 * (a + u * (b - a) + v * (c - a) + u * v * (a - b - c + d));
}

/** Bruit lu sur un cercle : varie avec l’angle et se referme sans couture. */
const around = (angle: number, frequency: number, seed: number) => noise2(Math.cos(angle) * frequency + seed, Math.sin(angle) * frequency - seed);

/** Contour étiré à la main : jamais tout à fait rond. */
export const edgeRadius = (angle: number) => RADIUS + around(angle, 1.1, 4.2) * 0.055 + around(angle, 3.4, 9.1) * 0.03;
export const crustWidth = (angle: number) => 1 + around(angle, 1.7, 21.4) * 0.16;
export const crustHeight = (angle: number) => 1 + around(angle, 2.1, 33.7) * 0.2;

/** Points de contrôle d’une coupe : retrait depuis le bord, hauteur. */
type Section = readonly (readonly [number, number])[];

/** Le cornicione : la sauce, le pied, la joue intérieure, le dôme, le flanc, le dessous. */
const CRUST: Section = [
  [0.82, 0.03], [0.72, 0.03], [0.62, 0.025], [0.57, 0.12], [0.49, 0.28], [0.31, 0.38], [0.12, 0.33],
  [-0.01, 0.18], [-0.02, 0.01], [0.06, -0.1], [0.18, BASE_Y], [0.3, BASE_Y],
];

export interface SectionPoint {
  inset: number;
  y: number;
  /** Normale dans le plan de coupe (vers l’extérieur, vers le haut). */
  outward: number;
  up: number;
  /** Longueur parcourue depuis le début de la croûte. */
  length: number;
}

/** B-spline cubique uniforme : une seule courbe lisse, du pied de la croûte jusqu’au dessous. */
export function crustSection(steps: number): SectionPoint[] {
  const spans = CRUST.length - 3;
  const points: SectionPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * spans;
    const k = Math.min(Math.floor(x), spans - 1);
    const t = x - k;
    const w = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t ** 2 + 4) / 6, (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) / 6, t ** 3 / 6];
    const d = [-((1 - t) ** 2) / 2, (3 * t ** 2 - 4 * t) / 2, (-3 * t ** 2 + 2 * t + 1) / 2, t ** 2 / 2];
    let inset = 0, y = 0, dInset = 0, dy = 0;
    for (let q = 0; q < 4; q++) {
      const [ci, cy] = CRUST[k + q];
      inset += w[q] * ci;
      y += w[q] * cy;
      dInset += d[q] * ci;
      dy += d[q] * cy;
    }
    const speed = Math.hypot(dInset, dy) || 1;
    const last = points[i - 1];
    points.push({
      inset, y,
      outward: dy / speed,
      up: -dInset / speed,
      length: last ? last.length + Math.hypot(inset - last.inset, y - last.y) : 0,
    });
  }
  return points;
}

/** Bulles de fermentation, réparties sur la couronne : quelques grosses, beaucoup de petites. */
interface Bubble { x: number; z: number; radius: number; height: number }

const BUBBLES: readonly Bubble[] = (() => {
  const random = seeded(29);
  const row = (count: number, reach: [number, number], radius: [number, number], height: [number, number]) =>
    Array.from({ length: count }, (_, i): Bubble => {
      const angle = ((i + random() * 1.3) / count) * Math.PI * 2;
      const r = reach[0] + random() * (reach[1] - reach[0]);
      const size = random();
      return {
        x: Math.cos(angle) * r,
        z: Math.sin(angle) * r,
        radius: radius[0] + size * (radius[1] - radius[0]),
        height: height[0] + size * (height[1] - height[0]),
      };
    });
  return [
    ...row(12, [2.35, 2.7], [0.3, 0.56], [0.06, 0.14]),
    ...row(27, [2.2, 2.95], [0.15, 0.27], [0.035, 0.065]),
    ...row(46, [2.2, 2.9], [0.07, 0.13], [0.016, 0.032]),
  ];
})();

/**
 * Relief de la croûte, le long de sa normale : union adoucie de calottes rondes.
 * Une pâte bien levée fait des coussins séparés par des plis doux, jamais des arêtes.
 */
export function crustPuff(x: number, z: number) {
  const SHARPNESS = 60;
  let sum = 1;
  for (const b of BUBBLES) {
    const q = ((x - b.x) ** 2 + (z - b.z) ** 2) / (b.radius * b.radius);
    if (q < 1) sum += Math.exp(SHARPNESS * b.height * (1 - q)) - 1;
  }
  return Math.log(sum) / SHARPNESS + noise2(x * 1.2, z * 1.2 + 5) * 0.03 - 0.045;
}

export interface Pool { x: number; z: number; radius: number }

const polar = (r: number, degrees: number, radius: number): Pool => {
  const a = (degrees * Math.PI) / 180;
  return { x: r * Math.cos(a), z: r * Math.sin(a), radius };
};

/** Mares de mozzarella, placées comme on les pose : une au centre, une couronne, puis les chutes. */
export const POOLS: readonly Pool[] = [
  polar(0.05, 40, 0.5),
  polar(1.02, 20, 0.37), polar(1.06, 88, 0.42), polar(1.0, 158, 0.34), polar(1.08, 226, 0.42), polar(1.02, 300, 0.37),
  polar(1.55, 54, 0.3), polar(1.62, 352, 0.27), polar(1.56, 122, 0.32), polar(1.55, 190, 0.34), polar(1.62, 258, 0.3), polar(1.56, 326, 0.27),
  polar(0.62, 122, 0.17), polar(0.64, 262, 0.15), polar(1.72, 24, 0.15), polar(1.74, 88, 0.16), polar(1.76, 156, 0.15), polar(1.74, 226, 0.16),
];

/** Bord des mares : le champ y vaut toujours cette valeur. */
export const POOL_EDGE = 0.35;
const FALLOFF = Math.log(1 / POOL_EDGE);

/** Champ des mares : 1 au cœur, POOL_EDGE au bord ; deux mares voisines se rejoignent d’elles-mêmes. */
export function cheeseField(x: number, z: number) {
  const wx = x + noise2(x * 1.9 + 7.3, z * 1.9) * 0.09 + noise2(x * 4.4, z * 4.4 + 3.1) * 0.03;
  const wz = z + noise2(x * 1.9, z * 1.9 + 11.8) * 0.09 + noise2(x * 4.4 + 5.7, z * 4.4) * 0.03;
  let sum = 0;
  for (const p of POOLS) {
    const q = ((wx - p.x) ** 2 + (wz - p.z) ** 2) / (p.radius * p.radius);
    if (q < 7) sum += Math.exp(-q * FALLOFF);
  }
  return sum;
}

/** Épaisseur du fromage une fois fondu : rampe douce, partagée avec le shader. */
export function cheeseHeight(x: number, z: number) {
  const rise = cheeseField(x, z) - POOL_EDGE;
  const t = Math.min(Math.max((rise + 0.14) / 0.46, 0), 1);
  return 0.075 * t * t * (3 - 2 * t) + 0.03 * Math.max(rise, 0);
}
