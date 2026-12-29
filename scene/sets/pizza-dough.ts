import * as THREE from "three";
import {
  BASE_Y,
  CRUST,
  crustHeight,
  crustPuff,
  crustWidth,
  DOUGH,
  edgeRadius,
  noise2,
  RADIUS,
  sampleSection,
  SLICES,
  WEDGE,
} from "./pizza-recipe";

export interface DoughDetail {
  /** Segments d’angle par part, anneaux de garniture, anneaux de croûte, rangs de la tranche. */
  angular: number;
  inner: number;
  crust: number;
  wall: number;
}

/** Ce que la pâte emprunte à la garniture et à la roulette. */
export interface SliceOptions {
  detail: DoughDetail;
  /** Champ du fromage. */
  field(x: number, z: number): number;
  /** Instant (en p) où les garnitures, et leur ombre avec elles, se posent à une distance du centre. */
  shadeTime(radius: number): number;
  /** Instant (en p) où la roulette passe : diamètre 0 à 3, position signée sur ce diamètre. */
  cutTime(diameter: number, along: number): number;
}

/** Rayon du disque de pâte crue. */
const DISC_RADIUS = 2.36;

/** Transition douce de a vers b ; a peut être plus grand que b, contrairement à celle de three. */
const smooth = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Une grille (anneau × angle) des deux états de la pâte, avec un rang de débord pour dériver aux coutures. */
class Sheet {
  readonly rows: number;
  readonly columns: number;
  readonly disc: Float32Array;
  readonly pizza: Float32Array;
  readonly flat: Float32Array;
  readonly puff: Float32Array;
  readonly foot: Float32Array;

  constructor(index: number, private readonly detail: DoughDetail) {
    const { angular, inner, crust } = detail;
    const baked = sampleSection(CRUST, crust), raw = sampleSection(DOUGH, crust);
    this.rows = inner + crust + 1;
    this.columns = angular + 3;
    const size = this.rows * this.columns;
    this.disc = new Float32Array(size * 3);
    this.pizza = new Float32Array(size * 3);
    this.flat = new Float32Array(size * 2);
    this.puff = new Float32Array(size);
    this.foot = new Float32Array(this.columns);

    for (let k = 0; k < this.columns; k++) {
      // le même angle au bit près dans les deux parts voisines : aucun jour entre elles avant la coupe
      const step = (index * angular + k - 1 + SLICES * angular) % (SLICES * angular);
      const angle = (step / (SLICES * angular)) * Math.PI * 2;
      const c = Math.cos(angle), s = Math.sin(angle);
      const edge = edgeRadius(angle), width = crustWidth(angle), height = crustHeight(angle);
      const rawEdge = DISC_RADIUS + (edge - RADIUS) * 0.7;
      const foot = edge - baked[0].inset * width;
      this.foot[k] = foot;
      for (let j = 0; j < this.rows; j++) {
        const o = j * this.columns + k;
        let r0: number, y0: number, r1: number, y1: number, unrolled: number;
        if (j <= inner) {
          const t = j / inner;
          r0 = t * (rawEdge - raw[0].inset);
          y0 = raw[0].y;
          r1 = unrolled = t * foot;
          y1 = baked[0].y + noise2(c * r1 * 2.3, s * r1 * 2.3) * 0.014 * smooth(1, 0.8, t);
        } else {
          const point = baked[j - inner];
          r0 = rawEdge - raw[j - inner].inset;
          y0 = raw[j - inner].y;
          unrolled = foot + point.length * width;
          const swell = smooth(0.1, 0.42, point.length) * smooth(1.42, 1, point.length);
          this.puff[o] = crustPuff(c * unrolled, s * unrolled);
          const d = this.puff[o] * swell;
          r1 = edge - point.inset * width + point.outward * d;
          y1 = (point.y > baked[0].y ? baked[0].y + (point.y - baked[0].y) * height : point.y) + point.up * d;
          y1 = Math.max(y1, BASE_Y);
        }
        this.disc.set([r0 * c, y0, r0 * s], o * 3);
        this.pizza.set([r1 * c, y1, r1 * s], o * 3);
        // jamais nul : la pointe aussi a une direction
        this.flat.set([Math.max(unrolled, 1e-3) * c, Math.max(unrolled, 1e-3) * s], o * 2);
      }
    }
  }

  /** Hauteur du dessous de la pâte à l’aplomb d’un point du dessus : plat, puis remontant sous le bord rond. */
  floor(state: Float32Array, j: number, k: number) {
    const at = (row: number) => (row * this.columns + k) * 3;
    const reach = (row: number) => Math.hypot(state[at(row)], state[at(row) + 2]);
    const r = reach(j);
    let low = this.rows - 1;
    if (r <= reach(low)) return state[at(low) + 1];
    while (low > j && reach(low - 1) < r && reach(low - 1) > reach(low)) low--;
    if (low <= j) return state[at(j) + 1];
    const r0 = reach(low), r1 = reach(low - 1);
    return THREE.MathUtils.lerp(state[at(low) + 1], state[at(low - 1) + 1], THREE.MathUtils.clamp((r - r0) / (r1 - r0 || 1), 0, 1));
  }

  /** Dérivée centrée d’un état, le long du profil (de la pointe vers le bord) ou autour de la pizza. */
  slope(state: Float32Array, j: number, k: number, direction: "along" | "around", out: THREE.Vector3) {
    const n = this.columns;
    const j0 = direction === "along" ? Math.max(j - 1, 0) : j, j1 = direction === "along" ? Math.min(j + 1, this.rows - 1) : j;
    const k0 = direction === "around" ? k - 1 : k, k1 = direction === "around" ? k + 1 : k;
    const a = (j0 * n + k0) * 3, b = (j1 * n + k1) * 3;
    const step = direction === "along" ? j1 - j0 : (2 * WEDGE) / this.detail.angular;
    return out.set(state[b] - state[a], state[b + 1] - state[a + 1], state[b + 2] - state[a + 2]).divideScalar(step);
  }
}

/**
 * Une part : le dessus (de la pointe au dessous du bord), ses deux tranches et son dessous.
 * Chaque sommet porte ses deux états, disque de pâte et pizza cuite ; le shader passe de l’un à l’autre.
 */
export function sliceGeometry(index: number, options: SliceOptions): THREE.BufferGeometry {
  const { detail, field, shadeTime, cutTime } = options;
  const { angular, inner, wall } = detail;
  const sheet = new Sheet(index, detail);
  const { rows, columns, disc, pizza, flat } = sheet;
  const across = angular + 1;
  const total = rows * across + 2 * rows * (wall + 1) + across + 1;

  const position = new Float32Array(total * 3);
  const target = new Float32Array(total * 3);
  const along0 = new Float32Array(total * 3);
  const along1 = new Float32Array(total * 3);
  const around1 = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const zone = new Float32Array(total * 4);
  const cut = new Float32Array(total * 3);
  const part = new Float32Array(total * 3);
  const indices: number[] = [];

  const v = new THREE.Vector3();
  let n = 0;

  /** Copie un point de la nappe ; `lift` le descend vers le dessous pour former la tranche. */
  const copy = (state: Float32Array, out: Float32Array, j: number, k: number, lift: number) => {
    const o = (j * columns + k) * 3;
    out[n * 3] = state[o];
    out[n * 3 + 1] = lift < 1 ? THREE.MathUtils.lerp(sheet.floor(state, j, k), state[o + 1], lift) : state[o + 1];
    out[n * 3 + 2] = state[o + 2];
  };
  const push = (j: number, k: number, kind: number, lift: number) => {
    const o = j * columns + k;
    copy(disc, position, j, k, lift);
    copy(pizza, target, j, k, lift);
    sheet.slope(disc, j, k, "along", v).toArray(along0, n * 3);
    sheet.slope(pizza, j, k, "along", v).toArray(along1, n * 3);
    sheet.slope(pizza, j, k, "around", v).toArray(around1, n * 3);
    const x = flat[o * 2], z = flat[o * 2 + 1];
    uv[n * 2] = x;
    uv[n * 2 + 1] = z;
    zone[n * 4] = Math.hypot(x, z) - sheet.foot[k];
    // là où la flamme lèche : au sommet des cloques, plus d’un côté du four que de l’autre
    zone[n * 4 + 1] = THREE.MathUtils.clamp(0.32 + noise2(x * 0.9 + 40, z * 0.9) * 0.6 + sheet.puff[o] * 5.5, 0, 1);
    zone[n * 4 + 2] = j <= inner ? field(x, z) * smooth(1, 0.9, j / inner) : 0;
    zone[n * 4 + 3] = shadeTime(Math.hypot(x, z));

    // le trait de roulette le plus proche
    const angle = ((k - 1) / angular) * WEDGE;
    const near = angle < WEDGE / 2;
    const r = Math.hypot(pizza[o * 3], pizza[o * 3 + 2]);
    const edge = (index + (near ? 0 : 1)) % SLICES;
    cut[n * 3] = r * Math.sin(near ? angle : WEDGE - angle);
    cut[n * 3 + 1] = near ? 1 : -1;
    cut[n * 3 + 2] = cutTime(edge % (SLICES / 2), edge < SLICES / 2 ? r : -r);
    part[n * 3] = kind;
    part[n * 3 + 1] = lift;
    part[n * 3 + 2] = pizza[o * 3 + 1] - BASE_Y;
    return n++;
  };

  // --- dessus
  for (let j = 0; j < rows; j++) for (let k = 1; k <= across; k++) push(j, k, 0, 1);
  for (let j = 0; j < rows - 1; j++) {
    for (let k = 0; k < angular; k++) {
      const a = j * across + k, b = a + across;
      if (j > 0) indices.push(a, a + 1, b);
      indices.push(a + 1, b + 1, b);
    }
  }

  // --- tranches
  for (const side of [-1, 1] as const) {
    const base = n;
    for (let j = 0; j < rows; j++) for (let w = 0; w <= wall; w++) push(j, side < 0 ? 1 : across, side, w / wall);
    for (let j = 0; j < rows - 1; j++) {
      for (let w = 0; w < wall; w++) {
        const a = base + j * (wall + 1) + w, b = a + wall + 1;
        if (side < 0) indices.push(a, a + 1, b, a + 1, b + 1, b);
        else indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }

  // --- dessous : un simple éventail
  const tip = push(0, 1, 2, 0);
  for (let k = 1; k <= across; k++) push(rows - 1, k, 2, 0);
  for (let k = 0; k < angular; k++) indices.push(tip, tip + 1 + k, tip + 2 + k);

  const geometry = new THREE.BufferGeometry();
  const attribute = (name: string, data: Float32Array, size: number) => geometry.setAttribute(name, new THREE.BufferAttribute(data, size));
  attribute("position", position, 3);
  attribute("aPizza", target, 3);
  attribute("aAlong0", along0, 3);
  attribute("aAlong1", along1, 3);
  attribute("aAround1", around1, 3);
  attribute("uv", uv, 2);
  attribute("aZone", zone, 4);
  attribute("aCut", cut, 3);
  attribute("aPart", part, 3);
  geometry.setIndex(indices);
  // la sphère calculée sur le disque de pâte serait trop petite pour la pizza levée
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3.2);
  return geometry;
}
