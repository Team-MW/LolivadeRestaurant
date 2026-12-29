import * as THREE from "three";

export const TAU = Math.PI * 2;

/** Tirage reproductible : le décor est identique à chaque visite. */
export function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lattice(x: number, y: number, z: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
}

const mixX = (i: number, j: number, k: number, u: number) => {
  const a = lattice(i, j, k);
  return a + (lattice(i + 1, j, k) - a) * u;
};

/** Bruit de valeur lissé, de −1 à 1. */
export function noise(x: number, y: number, z = 0) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const fx = x - i, fy = y - j, fz = z - k;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const near = mixX(i, j, k, u) * (1 - v) + mixX(i, j + 1, k, u) * v;
  const far = mixX(i, j, k + 1, u) * (1 - v) + mixX(i, j + 1, k + 1, u) * v;
  return near + (far - near) * w;
}

/** Valeur d’une table régulière tout autour d’un cercle (Catmull-Rom périodique). */
export function around(table: readonly number[], angle: number) {
  const n = table.length;
  const u = (((angle / TAU) % 1) + 1) * n;
  const i = Math.floor(u), f = u - i;
  const a = table[(i + n - 1) % n], b = table[i % n], c = table[(i + 1) % n], d = table[(i + 2) % n];
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}

/** Passage adouci de 0 à 1 entre deux bornes, dans un sens ou dans l’autre. */
export function smooth(from: number, to: number, x: number) {
  const t = THREE.MathUtils.clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Bosse : 0 → 1 → 0, montée entre a et b, retombée entre b et c. */
export const bump = (a: number, b: number, c: number, x: number) => smooth(a, b, x) * (1 - smooth(b, c, x));

/** Bosse centrée sur l’angle `at`, de largeur `width`, insensible au passage par zéro. */
export const ridge = (angle: number, at: number, width: number) =>
  Math.exp(-((Math.atan2(Math.sin(angle - at), Math.cos(angle - at)) / width) ** 2));

/** Grille de triangles entre deux anneaux successifs de (segments + 1) sommets. */
export function stitch(rings: number, segments: number, index: number[], offset = 0) {
  for (let i = 0; i < rings; i++) {
    for (let k = 0; k < segments; k++) {
      const a = offset + i * (segments + 1) + k;
      const b = a + segments + 1;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
}

/** Remplit un attribut à partir de la position et de la normale de chaque sommet. */
export function paint(
  geometry: THREE.BufferGeometry,
  name: string,
  size: number,
  value: (p: THREE.Vector3, n: THREE.Vector3) => readonly number[],
) {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const data = new Float32Array(position.count * size);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    data.set(value(p.fromBufferAttribute(position, i), n.fromBufferAttribute(normal, i)), i * size);
  }
  geometry.setAttribute(name, new THREE.BufferAttribute(data, size));
  return geometry;
}

/** Couleur d’alliage, prête à écrire dans un shader (linéaire). */
export function glsl(color: THREE.ColorRepresentation, power = 1) {
  const c = new THREE.Color(color).multiplyScalar(power);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
}
