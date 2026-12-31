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
export const edgeRadius = (angle: number) => RADIUS + around(angle, 1.1, 4.2) * 0.06 + around(angle, 3.4, 9.1) * 0.035;
export const crustWidth = (angle: number) => 1 + around(angle, 1.7, 21.4) * 0.2 + around(angle, 5.2, 13.6) * 0.09;
export const crustHeight = (angle: number) => 1 + around(angle, 2.1, 33.7) * 0.26;

/** Points de contrôle d’une coupe, de la garniture au dessous : retrait depuis le bord, hauteur. */
export type Section = readonly (readonly [number, number])[];

/** Le cornicione cuit : la sauce, le pied, la joue intérieure, le dôme, le flanc, le dessous. */
export const CRUST: Section = [
  [0.82, 0.03], [0.72, 0.03], [0.6, 0.02], [0.555, 0.1], [0.5, 0.29], [0.32, 0.41], [0.12, 0.36],
  [-0.01, 0.19], [-0.02, 0.01], [0.06, -0.1], [0.18, BASE_Y], [0.3, BASE_Y],
];

/** La même coupe avant cuisson : un disque mince, étalé du centre vers le bord, où la pâte s’est amassée. */
export const DOUGH: Section = [
  [0.8, 0.02], [0.7, 0.02], [0.6, 0.024], [0.49, 0.06], [0.37, 0.13], [0.24, 0.172], [0.1, 0.15],
  [0.005, 0.07], [-0.005, -0.012], [0.05, -0.068], [0.16, -0.08], [0.3, -0.08],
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
export function sampleSection(section: Section, steps: number): SectionPoint[] {
  const spans = section.length - 3;
  const points: SectionPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * spans;
    const k = Math.min(Math.floor(x), spans - 1);
    const t = x - k;
    const w = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t ** 2 + 4) / 6, (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) / 6, t ** 3 / 6];
    const d = [-((1 - t) ** 2) / 2, (3 * t ** 2 - 4 * t) / 2, (-3 * t ** 2 + 2 * t + 1) / 2, t ** 2 / 2];
    let inset = 0, y = 0, dInset = 0, dy = 0;
    for (let q = 0; q < 4; q++) {
      const [ci, cy] = section[k + q];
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

/** Une cloque de la croûte, repérée à plat (rayon déroulé). */
interface Bubble { x: number; z: number; radius: number; height: number }

const BUBBLES: readonly Bubble[] = (() => {
  const random = seeded(41);
  const row = (count: number, reach: [number, number], radius: [number, number], height: [number, number]) =>
    Array.from({ length: count }, (_, i): Bubble => {
      const angle = ((i + random() * 1.1) / count) * Math.PI * 2;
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
    ...row(17, [2.34, 2.7], [0.18, 0.4], [0.06, 0.16]),
    ...row(38, [2.2, 2.95], [0.1, 0.2], [0.03, 0.075]),
    ...row(70, [2.16, 3], [0.06, 0.11], [0.014, 0.034]),
  ];
})();

/**
 * Relief de la croûte le long d’un rayon (cos, sin de son angle), en fonction de la distance au centre.
 * Des cloques rondes, gonflées, qui se touchent en un pli net : c’est ce pli, plus que la bosse, qui fait lire du pain.
 */
export function crustPuff(cos: number, sin: number): (radius: number) => number {
  const SHARPNESS = 90;
  // seules quelques cloques croisent ce rayon : inutile d’interroger toutes les autres à chaque point
  const near = BUBBLES.filter((b) => b.x * cos + b.z * sin > 0 && Math.abs(b.x * sin - b.z * cos) < b.radius);
  return (radius) => {
    const x = cos * radius, z = sin * radius;
    let sum = 1;
    for (const b of near) {
      const q = ((x - b.x) ** 2 + (z - b.z) ** 2) / (b.radius * b.radius);
      if (q < 1) sum += Math.exp(SHARPNESS * b.height * (1 - q) * (1 + 0.7 * q)) - 1;
    }
    return Math.log(sum) / SHARPNESS + noise2(x * 1.3, z * 1.3 + 5) * 0.035 - 0.03;
  };
}

export interface Pool { x: number; z: number; radius: number }

/**
 * Mares de mozzarella : une au centre, où l’olive se couche, puis des tranches fondues posées à la main.
 * Quelques-unes se rejoignent, les autres laissent courir la sauce entre elles.
 */
export const POOLS: readonly Pool[] = [
  { x: 0, z: 0, radius: 0.53 },
  { x: 1.2, z: 0.42, radius: 0.41 }, { x: 0.36, z: 1.14, radius: 0.4 }, { x: -0.82, z: 1.08, radius: 0.41 },
  { x: -1.3, z: 0.12, radius: 0.36 }, { x: -0.86, z: -0.8, radius: 0.41 }, { x: 0.12, z: -1.24, radius: 0.36 }, { x: 0.98, z: -0.74, radius: 0.41 },
  { x: 1.66, z: -0.14, radius: 0.2 }, { x: 1.2, z: 1.2, radius: 0.22 }, { x: -0.22, z: 1.72, radius: 0.19 }, { x: -1.6, z: 0.76, radius: 0.18 },
  { x: -1.62, z: -0.52, radius: 0.19 }, { x: -0.58, z: -1.62, radius: 0.2 }, { x: 0.8, z: -1.54, radius: 0.19 },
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
