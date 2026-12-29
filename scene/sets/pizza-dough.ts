import * as THREE from "three";
import {
  BASE_Y,
  cheeseField,
  crustHeight,
  crustPuff,
  crustSection,
  crustWidth,
  edgeRadius,
  noise2,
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

/** Ombre portée des garnitures sur la surface : intensité et instant où elles se posent. */
export type ShadeAt = (x: number, z: number, out: { shade: number; time: number }) => void;
/** Instant (en p) où la roulette passe : diamètre 0 à 3, position signée sur ce diamètre. */
export type CutTime = (diameter: number, along: number) => number;

const DISC_RADIUS = 2.34;
const DISC_TOP = 0.03;
const DISC_EDGE = 0.052;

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
  readonly foot: Float32Array;

  constructor(start: number, private readonly detail: DoughDetail) {
    const { angular, inner, crust } = detail;
    const section = crustSection(crust);
    this.rows = inner + crust + 1;
    this.columns = angular + 3;
    const size = this.rows * this.columns;
    this.disc = new Float32Array(size * 3);
    this.pizza = new Float32Array(size * 3);
    this.flat = new Float32Array(size * 2);
    this.foot = new Float32Array(this.columns);
    const discFoot = DISC_RADIUS - 0.62;

    for (let k = 0; k < this.columns; k++) {
      const angle = start + ((k - 1) / angular) * WEDGE;
      const c = Math.cos(angle), s = Math.sin(angle);
      const edge = edgeRadius(angle), width = crustWidth(angle), height = crustHeight(angle);
      const foot = edge - section[0].inset * width;
      this.foot[k] = foot;
      for (let j = 0; j < this.rows; j++) {
        const o = j * this.columns + k;
        let r0: number, y0: number, r1: number, y1: number, unrolled: number;
        if (j <= inner) {
          const t = j / inner;
          r0 = t * discFoot;
          y0 = DISC_TOP;
          r1 = unrolled = t * foot;
          y1 = section[0].y + noise2(c * r1 * 2.3, s * r1 * 2.3) * 0.014 * smooth(1, 0.8, t);
        } else {
          const t = (j - inner) / crust;
          const point = section[j - inner];
          // le disc : plat, puis un bord fin arrondi
          const turn = THREE.MathUtils.clamp((t - 0.62) / 0.38, 0, 1) * Math.PI;
          r0 = t < 0.62 ? THREE.MathUtils.lerp(discFoot, DISC_RADIUS - DISC_EDGE, t / 0.62) : DISC_RADIUS - DISC_EDGE + Math.sin(turn) * DISC_EDGE;
          y0 = DISC_TOP - DISC_EDGE + Math.cos(turn) * DISC_EDGE;
          unrolled = foot + point.length * width;
          const swell = smooth(0.1, 0.5, point.length) * smooth(1.4, 0.95, point.length);
          const d = crustPuff(c * unrolled, s * unrolled) * swell;
          r1 = edge - point.inset * width + point.outward * d;
          y1 = (point.y > DISC_TOP ? DISC_TOP + (point.y - DISC_TOP) * height : point.y) + point.up * d;
          y1 = Math.max(y1, BASE_Y);
        }
        this.disc.set([r0 * c, y0, r0 * s], o * 3);
        this.pizza.set([r1 * c, y1, r1 * s], o * 3);
        this.flat.set([unrolled * c, unrolled * s], o * 2);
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

  /** Dérivée centrée d’un état, le long de l’anneau (dj) ou du rayon (dk). */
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
export function sliceGeometry(index: number, detail: DoughDetail, shadeAt: ShadeAt, cutTime: CutTime): THREE.BufferGeometry {
  const { angular, inner, wall } = detail;
  const sheet = new Sheet(index * WEDGE, detail);
  const { rows, columns, disc, pizza, flat } = sheet;
  const across = angular + 1;
  const total = rows * across + 2 * rows * (wall + 1) + across + 1;

  const position = new Float32Array(total * 3);
  const target = new Float32Array(total * 3);
  const along0 = new Float32Array(total * 3);
  const along1 = new Float32Array(total * 3);
  const around1 = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const field = new Float32Array(total * 3);
  const zone = new Float32Array(total * 4);
  const cut = new Float32Array(total * 3);
  const part = new Float32Array(total * 3);
  const indices: number[] = [];

  const v = new THREE.Vector3();
  const topping = { shade: 0, time: 1 };
  const EPS = 0.012;
  let n = 0;

  /** Copie un point de la nappe ; `lift` le descend vers le dessous pour former la tranche. */
  const push = (j: number, k: number, kind: number, lift: number) => {
    const o = j * columns + k;
    for (const [state, out] of [[disc, position], [pizza, target]] as const) {
      out[n * 3] = state[o * 3];
      out[n * 3 + 1] = lift < 1 ? THREE.MathUtils.lerp(sheet.floor(state, j, k), state[o * 3 + 1], lift) : state[o * 3 + 1];
      out[n * 3 + 2] = state[o * 3 + 2];
    }
    sheet.slope(disc, j, k, "along", v).toArray(along0, n * 3);
    sheet.slope(pizza, j, k, "along", v).toArray(along1, n * 3);
    sheet.slope(pizza, j, k, "around", v).toArray(around1, n * 3);
    const x = flat[o * 2], z = flat[o * 2 + 1];
    uv[n * 2] = x;
    uv[n * 2 + 1] = z;
    if (j <= inner) {
      const f = cheeseField(x, z);
      const inside = smooth(1, 0.9, j / inner);
      field[n * 3] = f * inside;
      field[n * 3 + 1] = ((cheeseField(x + EPS, z) - f) / EPS) * inside;
      field[n * 3 + 2] = ((cheeseField(x, z + EPS) - f) / EPS) * inside;
    }
    shadeAt(x, z, topping);
    const beyond = Math.hypot(x, z) - sheet.foot[k];
    zone[n * 4] = beyond;
    zone[n * 4 + 1] = THREE.MathUtils.clamp(0.3 + noise2(x * 0.9 + 40, z * 0.9) * 0.7 + crustPuff(x, z) * 5, 0, 1);
    zone[n * 4 + 2] = topping.shade;
    zone[n * 4 + 3] = topping.time;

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
  attribute("aField", field, 3);
  attribute("aZone", zone, 4);
  attribute("aCut", cut, 3);
  attribute("aPart", part, 3);
  geometry.setIndex(indices);
  // la sphère calculée sur le disque de pâte serait trop petite pour la pizza levée
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3.2);
  return geometry;
}
