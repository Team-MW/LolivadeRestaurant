import * as THREE from "three";
import { LEAVES, OLIVE, OLIVE_DOTS, STALK, STEM, type LeafOutline, type Vec2 } from "./logo-data";
import { LOGO_SCALE, toScene } from "./geometry-space";

/** Échantillonne une suite de Bézier cubiques à pas régulier (longueur d’arc). */
export function sampleBezier(points: readonly Vec2[], count: number): THREE.Vector2[] {
  const dense: THREE.Vector2[] = [];
  for (let i = 0; i + 3 < points.length; i += 3) {
    const [p0, p1, p2, p3] = [points[i], points[i + 1], points[i + 2], points[i + 3]].map(toScene);
    for (let k = i === 0 ? 0 : 1; k <= 24; k++) {
      const t = k / 24;
      const m = 1 - t;
      dense.push(
        new THREE.Vector2(
          m * m * m * p0.x + 3 * m * m * t * p1.x + 3 * m * t * t * p2.x + t * t * t * p3.x,
          m * m * m * p0.y + 3 * m * m * t * p1.y + 3 * m * t * t * p2.y + t * t * t * p3.y,
        ),
      );
    }
  }
  return resample(dense, count);
}

export function resample(points: THREE.Vector2[], count: number): THREE.Vector2[] {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + points[i].distanceTo(points[i - 1]));
  const total = lengths[lengths.length - 1];
  const out: THREE.Vector2[] = [];
  let j = 0;
  for (let i = 0; i <= count; i++) {
    const target = (i / count) * total;
    while (j < lengths.length - 2 && lengths[j + 1] < target) j++;
    const span = lengths[j + 1] - lengths[j] || 1;
    out.push(points[j].clone().lerp(points[j + 1], (target - lengths[j]) / span));
  }
  return out;
}

function indexedGrid(rings: number, segments: number, offset: number, index: number[]) {
  for (let i = 0; i < rings; i++) {
    for (let k = 0; k < segments; k++) {
      const a = offset + i * (segments + 1) + k;
      const b = a + segments + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
}

export interface LeafGeometryOptions {
  steps?: number;
  /** Bombé maximal, en unités de scène. */
  thickness?: number;
  /** Courbure de la feuille vers l’avant (+) ou l’arrière (−), de la base à la pointe. */
  bend?: number;
}

/**
 * Une feuille du logo, en relief : deux lobes bombés de part et d’autre de la nervure ajourée.
 * Vue de face, sa silhouette est exactement celle de l’enseigne. L’origine est à la base du pétiole.
 */
export function leafGeometry(leaf: LeafOutline, options: LeafGeometryOptions = {}) {
  const { steps = 44, thickness = 0.12, bend = 0 } = options;
  const FRONT = 12;
  const BACK = 5;
  const segments = FRONT + BACK;
  const edgeA = sampleBezier(leaf.a, steps);
  const edgeB = sampleBezier(leaf.b, steps);
  const v0 = toScene(leaf.vein.from);
  const v1 = toScene(leaf.vein.to);
  const axis = v1.clone().sub(v0);
  const axisLength2 = axis.lengthSq();
  const gapMax = leaf.vein.width * LOGO_SCALE * 0.62;
  const pivot = edgeA[0].clone().add(edgeB[0]).multiplyScalar(0.5);

  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const cross = (a: THREE.Vector2, b: THREE.Vector2) => a.x * b.y - a.y * b.x;

  for (const side of [0, 1]) {
    const offset = positions.length / 3;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const a = edgeA[i];
      const b = edgeB[i];
      const ab = b.clone().sub(a);
      // où la nervure coupe-t-elle cette traverse ?
      const denom = cross(ab, axis);
      let f = Math.abs(denom) > 1e-6 ? cross(v0.clone().sub(a), axis) / denom : 0.5;
      f = THREE.MathUtils.clamp(f, 0.3, 0.7);
      f = THREE.MathUtils.lerp(0.5, f, THREE.MathUtils.smoothstep(u, 0.12, 0.35));
      const mid = a.clone().addScaledVector(ab, f);
      const s = THREE.MathUtils.clamp(mid.clone().sub(v0).dot(axis) / axisLength2, 0, 1);
      const width = ab.length();
      const gap = Math.min(3 * s * (1 - s) * gapMax, width * 0.3);
      const dir = width > 1e-6 ? ab.clone().divideScalar(width) : new THREE.Vector2(1, 0);
      const inner = mid.clone().addScaledVector(dir, side === 0 ? -gap : gap);
      const outer = side === 0 ? a : b;
      const lobe = outer.distanceTo(inner);
      const height = Math.min(lobe * 0.4, thickness);
      const open = Math.min(1, gap / (gapMax * 0.35)); // 0 : simple pli, 1 : nervure ajourée
      const lift = bend * u * u;

      for (let k = 0; k <= segments; k++) {
        const front = k <= FRONT;
        const v = front ? k / FRONT : 1 - (k - FRONT) / BACK; // 0 = bord, 1 = nervure
        const p = outer.clone().lerp(inner, v);
        // montée arrondie depuis le bord, crête près de la nervure, puis retombée
        const CREST = 0.8;
        const rise = Math.sqrt(Math.max(0, 1 - (1 - Math.min(v / CREST, 1)) ** 2));
        const fall = v > CREST ? ((v - CREST) / (1 - CREST)) ** 2 : 0;
        const z = (front ? 1 : -0.45) * height * (rise - fall * (0.35 + 0.65 * open));
        positions.push(p.x - pivot.x, p.y - pivot.y, z + lift);
        uvs.push(p.x, p.y);
      }
    }
    const start = index.length;
    indexedGrid(steps, segments, offset, index);
    if (side === 1) {
      for (let t = start; t < index.length; t += 3) [index[t + 1], index[t + 2]] = [index[t + 2], index[t + 1]];
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  fixWinding(geometry);
  smoothNormals(geometry);
  return { geometry, pivot };
}

/** Normales lissées. Aux pointes, un sommet sans surface n’en a pas : il prend celle de son voisin. */
function smoothNormals(geometry: THREE.BufferGeometry) {
  geometry.computeVertexNormals();
  const n = geometry.getAttribute("normal");
  const missing = (i: number) => i < 0 || i >= n.count || Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) < 0.5;
  for (let i = 0; i < n.count; i++) {
    if (!missing(i)) continue;
    const j = missing(i - 1) ? i + 1 : i - 1;
    if (!missing(j)) n.setXYZ(i, n.getX(j), n.getY(j), n.getZ(j));
  }
}

/** Retourne les triangles si la face avant regarde vers −z. */
function fixWinding(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute("position");
  const idx = geometry.getIndex()!;
  let balance = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < idx.count; i += 3) {
    a.fromBufferAttribute(p, idx.getX(i));
    b.fromBufferAttribute(p, idx.getX(i + 1));
    c.fromBufferAttribute(p, idx.getX(i + 2));
    // volume signé
    balance += a.dot(b.clone().cross(c));
  }
  if (balance < 0) {
    for (let i = 0; i < idx.count; i += 3) {
      const t = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, t);
    }
  }
}

/** Tige : un tube aplati dont la largeur suit celle du logo. */
export function twigGeometry(profile: readonly (readonly [number, number, number])[], segments = 14, depth = 0.85, origin?: THREE.Vector2) {
  const curve = new THREE.CatmullRomCurve3(
    profile.map(([x, y, w]) => {
      const p = toScene([x, y]);
      return new THREE.Vector3(p.x, p.y, w * LOGO_SCALE);
    }),
    false,
    "centripetal",
  );
  const steps = profile.length * 7;
  const pts = curve.getSpacedPoints(steps);
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const o = origin ?? new THREE.Vector2();
  const CAP = 5;
  const rings: { x: number; y: number; w: number; tx: number; ty: number }[] = [];
  const tangent = (i: number) => {
    const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, steps)];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return [(b.x - a.x) / l, (b.y - a.y) / l] as const;
  };
  const [sx, sy] = tangent(0);
  for (let c = 0; c < CAP; c++) {
    const t = (c / CAP) * (Math.PI / 2);
    const w = pts[0].z;
    rings.push({ x: pts[0].x - sx * w * Math.cos(t), y: pts[0].y - sy * w * Math.cos(t), w: w * Math.sin(t), tx: sx, ty: sy });
  }
  for (let i = 0; i <= steps; i++) {
    const [tx, ty] = tangent(i);
    rings.push({ x: pts[i].x, y: pts[i].y, w: pts[i].z, tx, ty });
  }
  const [ex, ey] = tangent(steps);
  for (let c = CAP - 1; c >= 0; c--) {
    const t = (c / CAP) * (Math.PI / 2);
    const w = pts[steps].z;
    rings.push({ x: pts[steps].x + ex * w * Math.cos(t), y: pts[steps].y + ey * w * Math.cos(t), w: w * Math.sin(t), tx: ex, ty: ey });
  }
  for (const r of rings) {
    for (let k = 0; k <= segments; k++) {
      const t = (k / segments) * Math.PI * 2;
      positions.push(r.x - r.ty * r.w * Math.cos(t) - o.x, r.y + r.tx * r.w * Math.cos(t) - o.y, r.w * depth * Math.sin(t));
      uvs.push(r.x, r.y);
    }
  }
  indexedGrid(rings.length - 1, segments, 0, index);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  fixWinding(geometry);
  smoothNormals(geometry);
  return geometry;
}

export interface OliveParts {
  /** Groupe centré sur l’olive ; l’axe long suit celui du logo. */
  group: THREE.Group;
  body: THREE.Mesh;
}

/** L’olive du logo, avec ses deux points. */
export function createOlive(gold: THREE.Material, dark: THREE.Material): OliveParts {
  const rx = OLIVE.rx * LOGO_SCALE;
  const ry = OLIVE.ry * LOGO_SCALE;
  const rz = rx * 0.98;
  const geometry = new THREE.SphereGeometry(1, 64, 48);
  geometry.scale(rx, ry, rz);
  geometry.rotateZ(-THREE.MathUtils.degToRad(OLIVE.rotation));
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 1.5);
  const body = new THREE.Mesh(geometry, gold);
  const group = new THREE.Group();
  group.add(body);

  const center = toScene(OLIVE.center);
  const a = -THREE.MathUtils.degToRad(OLIVE.rotation);
  const toLocal = (x: number, y: number) => [x * Math.cos(-a) - y * Math.sin(-a), x * Math.sin(-a) + y * Math.cos(-a)];
  for (const [x, y, r] of OLIVE_DOTS) {
    const p = toScene([x, y]).sub(center);
    const [lx, ly] = toLocal(p.x, p.y);
    const z = rz * Math.sqrt(Math.max(0, 1 - (lx / rx) ** 2 - (ly / ry) ** 2));
    const normal = new THREE.Vector3(lx / (rx * rx), ly / (ry * ry), z / (rz * rz)).normalize().applyAxisAngle(new THREE.Vector3(0, 0, 1), a);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(r * LOGO_SCALE, 20, 12), dark);
    dot.scale.z = 0.34;
    dot.position.set(p.x, p.y, z);
    dot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    group.add(dot);
  }
  return { group, body };
}

export const OLIVE_POSITION = toScene(OLIVE.center);
export const stemGeometry = () => twigGeometry(STEM);
export const stalkGeometry = () => twigGeometry(STALK, 12, 0.85);
export { LEAVES };
