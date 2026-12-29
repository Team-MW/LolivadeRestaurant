import * as THREE from "three";
import { LEAVES, leafGeometry } from "../geometry";
import { LOGO_SCALE, toScene } from "../geometry-space";
import { ALLOYS } from "../gold";
import { OLIVE, OLIVE_DOTS } from "../logo-data";

/** Colonnes de leafGeometry sur chaque lobe : 0 = bord, 12 = nervure (devant), 17 = bord (derrière). */
const VEIN = 12;
const LAST = 17;
const FINE_ROWS = 48;
/** Épaisseur par rapport aux feuilles de l’enseigne. */
const THINNESS = 0.55;

export interface Detail {
  /** Une ligne gardée sur `every`, parmi 48. */
  every: number;
  columns: readonly number[];
}
export const SHARP: Detail = { every: 3, columns: [0, 1, 3, 6, 9, 10, 12, 14, 17] };
export const MODEST: Detail = { every: 4, columns: [0, 1, 4, 8, 10, 12, 17] };

/** Feuille du logo en relief fin, couchée le long de +y et centrée sur son milieu : elle tournera autour de lui. */
function fineLeaf(shape: number): THREE.BufferGeometry {
  const { geometry } = leafGeometry(LEAVES[shape], { steps: FINE_ROWS, thickness: 0.13 });
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  detach(position);
  // une feuille tombée est mince : ses lobes presque plats prennent la lumière d’un seul coup, là où un boudin n’en garde qu’un filet
  geometry.scale(1, 1, THINNESS);
  geometry.computeVertexNormals();
  const tip = new THREE.Vector2().fromBufferAttribute(position, FINE_ROWS * (LAST + 1));
  geometry.rotateZ(Math.PI / 2 - tip.angle());
  geometry.translate(0, -tip.length() / 2, 0);
  return geometry;
}

/** Sur le logo, la base s’évase contre la tige. Une feuille tombée n’a plus de tige : on l’affine en pétiole. */
function detach(position: THREE.BufferAttribute) {
  const lobe = (FINE_ROWS + 1) * (LAST + 1);
  const left = new THREE.Vector2(), right = new THREE.Vector2();
  for (let i = 0; i < FINE_ROWS * 0.24; i++) {
    const row = i * (LAST + 1);
    const slim = THREE.MathUtils.lerp(0.13, 1, THREE.MathUtils.smoothstep(i / FINE_ROWS, 0.015, 0.24));
    const center = left.fromBufferAttribute(position, row).add(right.fromBufferAttribute(position, lobe + row)).multiplyScalar(0.5);
    for (const start of [row, lobe + row]) {
      for (let k = start; k <= start + LAST; k++) {
        position.setXYZ(k, center.x + (position.getX(k) - center.x) * slim, center.y + (position.getY(k) - center.y) * slim, position.getZ(k) * slim);
      }
    }
  }
}

/**
 * Allège une feuille : les normales viennent du relief fin, seuls quelques sommets sont gardés.
 * `aSpan` dit où l’on est en travers d’un lobe : 0 au bord, 1 à la nervure.
 * Dessus d’or jaune, revers d’or blanc, comme les vraies feuilles d’olivier qui s’argentent en se retournant.
 */
export function leafLowPoly(shape: number, { every, columns }: Detail): THREE.BufferGeometry {
  const fine = fineLeaf(shape);
  const source = { position: fine.getAttribute("position"), normal: fine.getAttribute("normal"), uv: fine.getAttribute("uv") };
  const rows = FINE_ROWS / every;
  const front = new THREE.Color(ALLOYS.jaune);
  const back = new THREE.Color(ALLOYS.clair).lerp(new THREE.Color(ALLOYS.blanc), 0.2);
  const position: number[] = [], normal: number[] = [], uv: number[] = [], color: number[] = [], span: number[] = [], index: number[] = [];

  for (const side of [0, 1]) {
    const lobe = side * (FINE_ROWS + 1) * (LAST + 1);
    const start = position.length / 3;
    for (let i = 0; i <= rows; i++) {
      for (const k of columns) {
        const v = lobe + i * every * (LAST + 1) + k;
        position.push(source.position.getX(v), source.position.getY(v), source.position.getZ(v));
        // à la pointe la surface se réduit à rien, sa normale aussi : on reprend celle de la ligne d’avant
        const n = i === rows ? v - (LAST + 1) : v;
        normal.push(source.normal.getX(n), source.normal.getY(n), source.normal.getZ(n));
        uv.push(source.uv.getX(v), source.uv.getY(v));
        span.push(k <= VEIN ? k / VEIN : 1 - (k - VEIN) / (LAST - VEIN));
        // le pétiole reste dans l’ombre
        const shade = 0.55 + 0.45 * THREE.MathUtils.smoothstep(i / rows, 0, 0.18);
        const metal = k <= VEIN ? front : back;
        color.push(metal.r * shade, metal.g * shade, metal.b * shade);
      }
    }
    const width = columns.length;
    for (let i = 0; i < rows; i++) {
      for (let k = 0; k < width - 1; k++) {
        const a = start + i * width + k;
        index.push(a, a + width, a + 1, a + width, a + width + 1, a + 1);
      }
    }
  }
  fine.dispose();

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute("aSpan", new THREE.Float32BufferAttribute(span, 1));
  geometry.setIndex(facing(position, normal, index));
  return geometry;
}

/** Oriente chaque triangle du côté de ses normales. */
function facing(position: number[], normal: number[], index: number[]): number[] {
  const at = (list: number[], i: number, out: THREE.Vector3) => out.fromArray(list, i * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let t = 0; t < index.length; t += 3) {
    at(position, index[t], a);
    at(position, index[t + 1], b).sub(a);
    at(position, index[t + 2], c).sub(a);
    n.set(0, 0, 0);
    for (let j = 0; j < 3; j++) n.add(at(normal, index[t + j], a));
    if (b.cross(c).dot(n) < 0) [index[t + 1], index[t + 2]] = [index[t + 2], index[t + 1]];
  }
  return index;
}

/** Milieu d’un carré de feuille d’or à l’échelle des lames floues : aucun raccord ne les traverse. */
const CENTERED = 1.67;

/**
 * Feuille hors foyer : une nappe plate, d’un bord à l’autre, qui débordera de son contour de la largeur du flou.
 * `position.xy` = point du bord, `position.z` = avancée 0..1 vers l’autre bord ;
 * `aAcross` = direction de la traverse ; `aCuts` = abscisses des deux lèvres de la nervure, de l’autre bord,
 * puis distance à l’extrémité la plus proche.
 */
export function leafSoft(shape: number, rows = 28, columns = 14): THREE.BufferGeometry {
  const fine = fineLeaf(shape);
  const source = fine.getAttribute("position") as THREE.BufferAttribute;
  const lobe = (FINE_ROWS + 1) * (LAST + 1);
  const position: number[] = [], across: number[] = [], cuts: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
  const left = new THREE.Vector2(), right = new THREE.Vector2(), lip = new THREE.Vector2();
  const half = source.getY(FINE_ROWS * (LAST + 1));
  for (let i = 0; i <= rows; i++) {
    const row = Math.round((i / rows) * FINE_ROWS) * (LAST + 1);
    left.fromBufferAttribute(source, row);
    right.fromBufferAttribute(source, lobe + row);
    const first = lip.fromBufferAttribute(source, row + VEIN).distanceTo(left);
    const second = lip.fromBufferAttribute(source, lobe + row + VEIN).distanceTo(left);
    const width = right.distanceTo(left);
    right.sub(left);
    if (width > 1e-5) right.divideScalar(width);
    else right.set(1, 0);
    for (let k = 0; k <= columns; k++) {
      position.push(left.x, left.y, k / columns);
      across.push(right.x, right.y);
      cuts.push(first, second, width, (1 - Math.abs((2 * i) / rows - 1)) * half);
      normal.push(0, 0, 1);
      uv.push(left.x + CENTERED, left.y + CENTERED);
      if (i < rows && k < columns) {
        const a = i * (columns + 1) + k, b = a + columns + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  fine.dispose();

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("aAcross", new THREE.Float32BufferAttribute(across, 2));
  geometry.setAttribute("aCuts", new THREE.Float32BufferAttribute(cuts, 4));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

const RX = OLIVE.rx * LOGO_SCALE;
const RY = OLIVE.ry * LOGO_SCALE;
const RZ = RX * 0.98;

/** Petite olive : le même ellipsoïde que celle du logo, son grand axe le long de +y. */
export function smallOlive(segments: number): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(1, segments, Math.round(segments * 0.7));
  geometry.scale(RX, RY, RZ);
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 1.5);
  return geometry;
}

/** Le grand point sombre, dans le repère de la petite olive (xyz, rayon) : il est peint dans le shader. */
export const OLIVE_SPOT = (() => {
  const [x, y, r] = OLIVE_DOTS[0];
  const p = toScene([x, y]).sub(toScene(OLIVE.center)).rotateAround(new THREE.Vector2(), THREE.MathUtils.degToRad(OLIVE.rotation));
  const z = RZ * Math.sqrt(Math.max(0, 1 - (p.x / RX) ** 2 - (p.y / RY) ** 2));
  return new THREE.Vector4(p.x, p.y, z, r * LOGO_SCALE);
})();
