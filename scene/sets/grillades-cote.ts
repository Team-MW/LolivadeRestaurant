import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LEAVES, leafGeometry, twigGeometry } from "../geometry";
import { toScene } from "../geometry-space";
import { ALLOYS } from "../gold";
import { STEM } from "../logo-data";
import type { Kit } from "../types";
import type { EmberLight } from "./grillades-lumiere";
import { around, glsl, noise, paint, ridge, smooth, stitch, TAU } from "./grillades-outils";

/*
 * Repère de la côte : l’origine au centre de la noix, à mi-épaisseur.
 * +x suit l’os vers sa poignée, +z va vers la couverture de gras, +y est la face grillée.
 * Les tables se lisent tous les 15°, de +x vers +z.
 */
const RADIUS = [1.3, 1.25, 1.23, 1.22, 1.18, 1.12, 1.09, 1.1, 1.15, 1.22, 1.29, 1.34, 1.36, 1.35, 1.28, 1.16, 1.03, 0.94, 0.9, 0.95, 1.1, 1.4, 1.74, 1.52];
/** Hauteur du dessus à l’approche du bord : épaisse du côté de l’os, amincie là où la chair s’étire vers lui. */
const TOP = [0.37, 0.35, 0.34, 0.33, 0.32, 0.31, 0.31, 0.32, 0.33, 0.34, 0.36, 0.38, 0.4, 0.42, 0.44, 0.45, 0.46, 0.46, 0.46, 0.45, 0.44, 0.42, 0.39, 0.37];
/** Largeur du liseré de gras sur le dessus ; négative, la tranche est toute en viande. */
const FAT_RIM = [0.02, 0.05, 0.08, 0.1, 0.11, 0.12, 0.13, 0.14, 0.15, 0.15, 0.14, 0.12, 0.08, 0, -0.35, -0.9, -0.9, -0.9, -0.9, -0.9, -0.9, -0.9, -0.9, -0.35];
/** Hauteur de gras sur la tranche, depuis l’arête : la couverture est épaisse à gauche, elle s’efface vers l’os. */
const FAT_DEPTH = [0.03, 0.06, 0.1, 0.13, 0.15, 0.17, 0.2, 0.24, 0.28, 0.29, 0.26, 0.2, 0.13, 0.06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

/** Section : une superellipse. C’est une tranche coupée : dessus plat, arête nette, flanc à peine bombé. */
const FLAT = 15;
const ROUND = 3.8;
export const BOTTOM = 0.37;

/** Contour : deux encoches, là où la couture de gras rejoint le bord. */
const outline = (angle: number) => around(RADIUS, angle) - 0.07 * ridge(angle, 0.3, 0.095) - 0.06 * ridge(angle, 3.55, 0.095);

const seamRadius = (angle: number) => {
  const degrees = ((((angle / TAU) % 1) + 1) % 1) * 360;
  const t = (degrees - 15) / 190;
  return t <= 0 || t >= 1 ? 1.4 : 1.03 - 0.5 * Math.sin(Math.PI * t) ** 0.8;
};

/** Dessus de la viande : la noix et sa couverture gonflent de part et d’autre de la couture de gras. */
function topHeight(x: number, z: number, rho: number, seam: number, edge: number) {
  return (
    THREE.MathUtils.lerp(0.45, edge, rho * rho) -
    0.045 * Math.exp(-((seam / 0.1) ** 2)) +
    0.022 * noise(x * 1.7, z * 1.7, 3) +
    0.01 * noise(x * 4.1, z * 4.1, 8)
  );
}

/** Hauteur de la face grillée, pour y poser l’olive et la garniture ; −∞ hors de la viande. */
export function steakTop(x: number, z: number) {
  const angle = Math.atan2(z, x);
  const r = outline(angle);
  const rho = Math.hypot(x, z) / r;
  if (rho >= 1) return -Infinity;
  return (1 - rho ** FLAT) ** (1 / ROUND) * topHeight(x, z, rho, (rho - seamRadius(angle)) * r, around(TOP, angle));
}

/** Part de ciel que la côte cache à un point situé juste dessous, dans son repère. */
export function steakShadow(x: number, z: number) {
  const rho = Math.hypot(x, z) / outline(Math.atan2(z, x));
  let gap = Infinity;
  for (const [bx, , bz] of BONE) gap = Math.min(gap, Math.hypot(x - bx, z - bz));
  return Math.max(smooth(1.18, 0.86, rho), 0.75 * smooth(0.62, 0.2, gap));
}

/** L’os, dans le plan de la côte : une côte est convexe du côté de la viande et s’en écarte vers sa poignée. */
const BONE: readonly (readonly [x: number, y: number, z: number, halfWidth: number, halfHeight: number])[] = [
  [-0.9, 0, -0.62, 0.13, 0.19],
  [-0.4, 0.02, -0.68, 0.16, 0.22],
  [0.2, 0.06, -0.74, 0.165, 0.235],
  [0.9, 0.12, -0.8, 0.16, 0.235],
  [1.6, 0.17, -0.9, 0.142, 0.212],
  [2.3, 0.24, -1.02, 0.13, 0.196],
  [2.95, 0.34, -1.2, 0.134, 0.202],
  [3.44, 0.45, -1.4, 0.152, 0.235],
  [3.82, 0.555, -1.59, 0.18, 0.28],
];

interface Section {
  center: THREE.Vector3;
  tangent: THREE.Vector3;
  side: THREE.Vector3;
  up: THREE.Vector3;
  width: number;
  height: number;
}

class BoneCurve {
  private readonly axis = new THREE.CatmullRomCurve3(BONE.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, "centripetal");
  private readonly size = new THREE.CatmullRomCurve3(BONE.map(([, , , w, h], i) => new THREE.Vector3(i, w, h)), false, "centripetal");
  readonly length = this.axis.getLength();

  /** Centre, demi-axes et repère de la section, à la fraction t de la longueur. */
  at(t: number): Section {
    const u = this.axis.getUtoTmapping(t, 0);
    const center = this.axis.getPoint(u);
    const tangent = this.axis.getTangent(u);
    const { y: width, z: height } = this.size.getPoint(u);
    const side = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    const up = new THREE.Vector3().crossVectors(side, tangent).normalize();
    return { center, tangent, side, up, width, height };
  }
}

interface Ring extends Section {
  along: number;
  /** Décalage le long de l’axe, pour un bord biais ou déchiré. */
  slide?: (side: number, up: number, angle: number) => number;
}

/** Où le tube se referme : derrière et dessous, là où personne ne verra la couture. */
const HIDDEN = 3.9;

/** Tube de section elliptique ; un anneau de rayon nul referme le bout. */
function tube(rings: Ring[], segments: number, bumps: (angle: number, along: number) => number) {
  const positions: number[] = [], uvs: number[] = [], index: number[] = [];
  const p = new THREE.Vector3();
  for (const ring of rings) {
    for (let k = 0; k <= segments; k++) {
      const a = HIDDEN - ((k % segments) / segments) * TAU;
      const scale = 1 + bumps(a, ring.along);
      const c = Math.cos(a) * ring.width * scale, s = Math.sin(a) * ring.height * scale;
      p.copy(ring.center).addScaledVector(ring.side, c).addScaledVector(ring.up, s);
      p.addScaledVector(ring.tangent, ring.slide?.(c, s, a) ?? 0);
      positions.push(p.x, p.y, p.z);
      uvs.push(ring.along, (k / segments) * 1.25);
    }
  }
  stitch(rings.length - 1, segments, index);
  return finish(positions, uvs, index, rings.length, segments);
}

function finish(positions: number[], uvs: number[], index: number[], rings: number, segments: number) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // recoud les normales là où le premier et le dernier segment se touchent
  const n = geometry.getAttribute("normal");
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < rings; i++) {
    const first = i * (segments + 1), last = first + segments;
    a.fromBufferAttribute(n, first).add(b.fromBufferAttribute(n, last)).normalize();
    n.setXYZ(first, a.x, a.y, a.z);
    n.setXYZ(last, a.x, a.y, a.z);
  }
  return geometry;
}

/** Fraction de la longueur où l’os sort de la viande. */
const EXIT = 0.43;

function boneGeometry(curve: BoneCurve, light: boolean) {
  const steps = light ? 56 : 96;
  const segments = light ? 18 : 30;
  // trait de scie en biais, tourné vers le visiteur : on voit la moelle
  const bias = (side: number, up: number) => -1.25 * side - 0.85 * up;
  const rings: Ring[] = [];
  const cut: number[] = [];
  const push = (t: number, shift: number, shrink: number, inside: number) => {
    const s = curve.at(t);
    const amount = smooth(0.86, 1, t);
    rings.push({
      ...s,
      center: s.center.addScaledVector(s.tangent, shift),
      width: s.width * shrink,
      height: s.height * shrink,
      along: t * curve.length + (1 - shrink) * 0.3,
      slide: (side, up) => bias(side, up) * amount,
    });
    cut.push(inside);
  };
  push(0, 0, 0, 0);
  for (let i = 0; i <= steps; i++) push(i / steps, 0, 1, 0);
  for (const [shift, shrink, inside] of [[0.022, 0.975, 0], [0.036, 0.9, 0], [0.038, 0.78, 0.1], [0.022, 0.7, 0.8], [0.012, 0.6, 1], [0.012, 0.3, 1], [0.012, 0, 1]]) {
    push(1, shift, shrink, inside);
  }
  // la gouttière qui court le long d’une côte, sur sa face avant
  const geometry = tube(rings, segments, (a, along) => 0.05 * noise(Math.cos(a) * 1.4 + along * 1.6, Math.sin(a) * 1.4, 21) + 0.025 * noise(along * 5, a * 1.5, 5) - 0.09 * ridge(a, 0.15, 0.42));
  const exit = curve.at(EXIT).center.x;
  paint(geometry, "aOcc", 2, (p, n) => {
    const outside = smooth(-0.1, 0.42, p.x - exit);
    return [(0.4 + 0.6 * smooth(-0.9, 0.2, n.y)) * (0.25 + 0.75 * outside), 0.2 + 0.8 * outside];
  });
  const bone = new Float32Array(rings.length * (segments + 1) * 2);
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    bone[i * 2] = smooth(0.75, 0, x - exit + 0.16 * noise(x * 3, position.getY(i) * 5, position.getZ(i) * 5));
    bone[i * 2 + 1] = cut[Math.floor(i / (segments + 1))];
  }
  geometry.setAttribute("aBone", new THREE.BufferAttribute(bone, 2));
  return geometry;
}

/** La viande : anneaux du centre du dessus jusqu’au centre du dessous, resserrés sur la tranche. */
function meatGeometry(light: boolean, garnish: (x: number, z: number) => number) {
  const rings = light ? 46 : 84;
  const segments = light ? 96 : 168;
  const profile = profileTable(rings);
  // tout ce qui ne dépend que de l’angle, calculé une seule fois
  let perimeter = 0;
  const spokes = Array.from({ length: segments + 1 }, (_, k) => {
    const angle = ((k % segments) / segments) * TAU;
    const r = outline(angle);
    if (k > 0) perimeter += (r * TAU) / segments;
    const depth = around(FAT_DEPTH, angle) + 0.06 * noise(perimeter * 1.7, 4) + 0.045 * noise(perimeter * 5, 9) + 0.02 * noise(perimeter * 13, 2);
    return { cos: Math.cos(angle), sin: Math.sin(angle), r, perimeter, depth, seamAt: seamRadius(angle), edge: around(TOP, angle), rim: around(FAT_RIM, angle) };
  });
  const positions: number[] = [], uvs: number[] = [], fat: number[] = [], occ: number[] = [], side: number[] = [], index: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const { rho, up, arc } = profile[i];
    for (const { cos, sin, r, perimeter, depth, seamAt, edge, rim } of spokes) {
      const seam = (rho - seamAt) * r;
      // la tranche n’est jamais lisse : bourrelets de gras, fibres qui se rétractent
      const lumps = up > 0.999 ? 0 : (1 - Math.abs(up)) * (0.04 * noise(cos * r * 2.2, up * 1.4, sin * r * 2.2) + 0.02 * noise(cos * r * 5.5, up * 3, sin * r * 5.5 + 9));
      const x = cos * (r * rho + lumps), z = sin * (r * rho + lumps);
      positions.push(x, up > 0 ? up * topHeight(cos * r * rho, sin * r * rho, rho, seam, edge) : up * BOTTOM, z);
      uvs.push(cos * arc * r, sin * arc * r);
      const inset = up > 0 ? (1 - rho) * r - (1 - up) * 0.3 : -0.3 + up * 0.2;
      fat.push(seam, Math.max(inset - rim, -inset - depth), up > 0 ? smooth(0.03, 0.17, (1 - rho) * r) : 0);
      side.push(perimeter, up);
      const open = 0.16 + 0.84 * smooth(-0.8, 0.6, up);
      const shade = up > 0.6 ? 0.78 * garnish(x + 0.02, z - 0.05) : 0;
      occ.push(open * (1 - 0.3 * Math.exp(-((seam / 0.06) ** 2))) * (1 - shade), up > 0.6 ? 0 : 0.4 + 0.6 * smooth(-0.4, -0.92, up));
    }
  }
  stitch(rings, segments, index);
  const geometry = finish(positions, uvs, index, rings + 1, segments);
  geometry.setAttribute("aFat", new THREE.Float32BufferAttribute(fat, 3));
  geometry.setAttribute("aOcc", new THREE.Float32BufferAttribute(occ, 2));
  geometry.setAttribute("aSide", new THREE.Float32BufferAttribute(side, 2));
  const normal = geometry.getAttribute("normal");
  for (let k = 0; k <= segments; k++) normal.setXYZ(k, 0, 1, 0);
  return geometry;
}

/** Points du profil à pas régulier : fraction du rayon, hauteur relative, longueur parcourue. */
function profileTable(rings: number) {
  const samples = 600;
  const raw: { rho: number; up: number; arc: number; weight: number }[] = [];
  let arc = 0, weight = 0;
  for (let i = 0; i <= samples; i++) {
    const a = Math.PI / 2 - (i / samples) * Math.PI;
    const rho = Math.max(Math.cos(a), 0) ** (2 / FLAT);
    const up = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** (2 / ROUND);
    if (i > 0) {
      const last = raw[i - 1];
      const step = Math.hypot(rho - last.rho, (up - last.up) * 0.33);
      arc += step;
      weight += step * (up < -0.7 ? 0.25 : 1);
    }
    raw.push({ rho, up, arc, weight });
  }
  let j = 0;
  return Array.from({ length: rings + 1 }, (_, i) => {
    const target = (i / rings) * weight;
    while (j < samples - 1 && raw[j + 1].weight < target) j++;
    const a = raw[j], b = raw[j + 1];
    const t = THREE.MathUtils.clamp((target - a.weight) / (b.weight - a.weight || 1), 0, 1);
    return { rho: a.rho + (b.rho - a.rho) * t, up: a.up + (b.up - a.up) * t, arc: a.arc + (b.arc - a.arc) * t };
  });
}

/** Le col : là où l’os a été dégagé, la chair s’amincit, se rétracte et finit en bourrelet. */
function collarGeometry(curve: BoneCurve, light: boolean) {
  const profile = [[0.2, 0], [0.26, 0.07], [0.32, 0.12], [0.37, 0.13], [0.415, 0.112], [0.45, 0.08], [0.474, 0.06], [0.492, 0.052], [0.504, 0.046], [0.512, 0.034], [0.516, 0.016], [0.514, -0.02]];
  const torn = (angle: number) => 0.17 * noise(Math.cos(angle) * 1.5, Math.sin(angle) * 1.5, 14) + 0.045 * noise(Math.cos(angle) * 4, Math.sin(angle) * 4, 3);
  const rings = profile.map(([t, extra]): Ring => {
    const s = curve.at(t);
    const amount = smooth(0.4, 0.5, t);
    return { ...s, width: s.width + extra, height: s.height + extra * 0.7, along: t * curve.length, slide: (_, __, a) => torn(a) * amount };
  });
  const geometry = tube(rings, light ? 36 : 72, (a, along) => 0.09 * noise(Math.cos(a) * 1.9, Math.sin(a) * 1.9, along * 1.8) + 0.035 * noise(Math.cos(a) * 5, Math.sin(a) * 5, along * 2.6));
  paint(geometry, "aFat", 3, () => [1, 0.3, 0]);
  // les fibres filent le long de l’os
  const uv = geometry.getAttribute("uv");
  geometry.setAttribute("aSide", new THREE.Float32BufferAttribute(Array.from({ length: uv.count }, (_, i) => [uv.getY(i), uv.getX(i) * 0.8]).flat(), 2));
  return paint(geometry, "aOcc", 2, (_, n) => [0.3 + 0.7 * smooth(-0.8, 0.3, n.y), 1]);
}

const SPRIG = { x: -0.43, z: -0.31, turn: 0.2, scale: 0.54 };

/** Le bout de la branche du logo : quatre feuilles et leur tige, couchées sur la viande. */
function sprigGeometry(light: boolean) {
  const origin = toScene([600, -285]);
  const parts: THREE.BufferGeometry[] = [];
  const place = (geometry: THREE.BufferGeometry, x: number, y: number, z: number, tilt = 0, roll = 0) => {
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, roll, 0)));
    geometry.translate(x, y, z);
    parts.push(geometry);
  };
  place(twigGeometry(STEM.slice(9), light ? 8 : 12, 0.85, origin), 0, 0, 0);
  const pose = [[2, 0.02, 0.16, 0.12], [3, 0.05, -0.14, -0.2], [4, 0.02, 0.1, 0.16], [5, 0.04, 0.2, -0.14]];
  for (const [i, lift, tilt, roll] of pose) {
    const { geometry, pivot } = leafGeometry(LEAVES[i], { steps: light ? 18 : 32, bend: 0.16 + lift });
    place(geometry, pivot.x - origin.x, pivot.y - origin.y, lift, tilt, roll);
  }
  const geometry = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  const { x, z, turn, scale } = SPRIG;
  geometry.scale(scale, scale, scale).rotateZ(turn).rotateX(-Math.PI / 2).translate(x, steakTop(x, z) + 0.05, z);
  return paint(geometry, "aOcc", 2, (_, n) => [0.35 + 0.65 * smooth(-0.3, 0.6, n.y), 0.1]);
}

/** Ombre douce d’un objet posé sur la viande : ses sommets projetés sur une petite grille, puis floutés. */
function softShadow(geometry: THREE.BufferGeometry) {
  const SIZE = 84, EXTENT = 3.4;
  let cells = new Float32Array(SIZE * SIZE);
  const position = geometry.getAttribute("position");
  const cell = (v: number) => (v / EXTENT + 0.5) * SIZE;
  for (let i = 0; i < position.count; i++) cells[Math.floor(cell(position.getZ(i))) * SIZE + Math.floor(cell(position.getX(i)))] = 1;
  for (const step of [1, SIZE, 1, SIZE, 1, SIZE]) {
    const next = new Float32Array(cells.length);
    for (let i = SIZE; i < cells.length - SIZE; i++) next[i] = (cells[i - step] + 2 * cells[i] + cells[i + step]) / 4;
    cells = next;
  }
  return (x: number, z: number) => {
    const u = cell(x) - 0.5, v = cell(z) - 0.5;
    const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
    const at = (a: number, b: number) => cells[b * SIZE + a];
    return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g;
  };
}

const SUET = glsl(new THREE.Color(ALLOYS.clair).lerp(new THREE.Color(ALLOYS.blanc), 0.15), 0.74);
const ROSE = glsl(ALLOYS.rose);
// un rien d’or jaune dans le cuivre : pur, il tire au saumon sous le panneau
const COPPER = glsl(new THREE.Color(ALLOYS.cuivre).lerp(new THREE.Color(ALLOYS.jaune), 0.14), 0.92);
const CARAMEL = glsl(ALLOYS.brule, 1.5);
const BURNT = glsl(ALLOYS.brule, 0.14);

const MEAT_PARS = /* glsl */ `
varying vec3 vFat;
varying vec2 vSide;
uniform float uSear;

vec2 spoke(vec2 i){ float a = 6.2831853 * hash12(i); return vec2(cos(a), sin(a)); }
// bruit de gradient et sa pente : la pente donne le relief sans différences finies
vec3 slopeNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.);
  vec2 ga = spoke(i), gb = spoke(i + vec2(1., 0.)), gc = spoke(i + vec2(0., 1.)), gd = spoke(i + vec2(1., 1.));
  float a = dot(ga, f), b = dot(gb, f - vec2(1., 0.)), c = dot(gc, f - vec2(0., 1.)), d = dot(gd, f - vec2(1., 1.));
  return vec3(a + u.x * (b - a) + u.y * (c - a) + u.x * u.y * (a - b - c + d),
    ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * (a - b - c + d) + vec2(b, c) - a));
}

// Persillé : des éclats de gras effilés, couchés dans le sens de la fibre.
float flecks(vec2 q, float angle, vec2 density, float cut){
  vec2 d = vec2(cos(angle), sin(angle));
  return smoothstep(cut - .05, cut + .07, slopeNoise(vec2(dot(q, d), dot(q, vec2(-d.y, d.x))) * density).x);
}

// Une rangée de barreaux imprimée dans la viande : noircit, creuse un sillon.
void sear(vec2 q, vec2 across, float shift, float strength, inout float burn, inout vec2 ember, inout vec2 slope){
  float along = dot(q, vec2(-across.y, across.x));
  float c = dot(q, across) + shift + (vnoise(vec3(q * 2.1, shift * 9.)) - .5) * .05;
  float id = floor(c / SEAR_STEP + .5);
  float d = c - id * SEAR_STEP;
  float w = .066 + .030 * (vnoise(vec3(along * 2.6, id * 5.3, shift * 7.)) - .5);
  float press = strength * smoothstep(.06, .24, vnoise(vec3(along * 1.4 + 4., id * 3.7, shift * 5.)));
  burn = max(burn, (1. - smoothstep(w * .70, w, abs(d))) * press);
  ember = max(ember, vec2(1. - abs(d) / w, exp(-abs(d) * 11.)) * press);
  float lip = smoothstep(w * .5, w, abs(d)) * (1. - smoothstep(w, w * 1.7, abs(d)));
  slope += across * sign(d) * lip * press * .6;
}`;

const MEAT_SURFACE = /* glsl */ `
vec2 q = vLocal.xz;
vec3 wobble = slopeNoise(q * 3.3), broad = slopeNoise(q * 1.25 + 60.);
float bare = 1. - vFat.z; // 0 sur le dessus, 1 sur la tranche
float top = step(.001, vFat.z);
float burn = 0., marbling = 0., toast = 0., fibre = .5;
vec2 ember = vec2(0.), slope = vec2(0.); // ember : cœur du trait, lueur alentour
vec3 g1 = vec3(0.), g2 = vec3(0.), g3 = vec3(0.), r1 = vec3(0.), r2 = vec3(0.);

if (bare < 1.) {
  // le dessus : les marques, le persillé, et une croûte granuleuse dont le relief accroche la lumière
  sear(q, SEAR_A, .11, 1., burn, ember, slope);
  sear(q, SEAR_B, .23, .92, burn, ember, slope);
  burn *= smoothstep(0., .45, vFat.z + wobble.x * .3);
  slope *= vFat.z;
  vec2 bent = q + .16 * vec2(wobble.x, slopeNoise(q * 2.1 + 11.).x);
  marbling = max(flecks(bent, .7, vec2(2.4, 8.5), .22), .8 * flecks(bent + 7., -.4, vec2(4.6, 15.), .26)) * smoothstep(-.42, .12, broad.x);
  g1 = slopeNoise(q * 6.5 + 80.);
  g2 = slopeNoise(q * 14.);
  g3 = slopeNoise(q * 33.);
}
if (bare > 0.) {
  // la tranche : gras blond bruni par endroits, chair saisie aux fibres verticales
  float crisp = vnoise(vLocal * vec3(3.4, 5., 3.4) + 5.);
  toast = smoothstep(.42, .80, crisp * .8 + .34 * smoothstep(.1, .9, vSide.y));
  fibre = vnoise(vec3(vSide.x * 17., vSide.y * 2.2, 3.)) * .6 + vnoise(vec3(vSide.x * 41., vSide.y * 3., 8.)) * .4;
  r1 = slopeNoise(vec2(vSide.x * 7., vSide.y * 2.8));
  r2 = slopeNoise(vec2(vSide.x * 21., vSide.y * 8. + 30.));
  // là où elle repose sur un barreau, elle a noirci aussi
  float rest = abs(mod(dot(vSet.xz, BAR_ACROSS) + .5 * BAR_STEP, BAR_STEP) - .5 * BAR_STEP);
  burn = max(burn, (1. - smoothstep(.075, .13, rest + wobble.x * .03)) * smoothstep(-.35, -.8, vSide.y + wobble.y * .1));
}

float seam = abs(vFat.x + wobble.x * .06) - (.020 + .032 * max(broad.x + .35, 0.));
float rim = vFat.y + wobble.x * .06;
float fat = max((1. - smoothstep(-.010, .012, seam)) * top, 1. - smoothstep(-.014, .018, rim));
// les creux du relief restent sombres
float pits = smoothstep(-.06, .42, -mix(g1.x * .5 + g2.x * .6 + g3.x * .5, r1.x * .6 + r2.x * .8, bare));
vec3 crust = mix(${CARAMEL}, ${COPPER}, clamp(.45 + broad.x * .9 + g2.x * .6, 0., 1.));
crust = mix(crust, ${ROSE}, .22 * smoothstep(.05, .5, wobble.x + g2.x * .5));
crust = mix(crust, mix(${CARAMEL} * .7, ${COPPER} * 1.05, smoothstep(.34, .68, fibre)), bare);
vec3 suet = mix(${SUET} * mix(1., .8, bare), ${CARAMEL} * 1.5, toast * bare * .8);
diffuseColor.rgb = mix(crust, suet, max(fat, marbling * .85)) * texelRoughness.r;
diffuseColor.rgb = mix(diffuseColor.rgb, ${BURNT} * (.45 + .55 * smoothstep(1., .4, burn)), burn) * (1. - .62 * pits);
roughnessFactor *= mix(mix(.9, 1.3, bare), mix(.85, 1.4, bare), max(fat, marbling)) * (1. + .5 * burn);
hollow = 1. - .72 * burn;`;

const MEAT_RELIEF = /* glsl */ `
slope += (g1.yz * .15 + g2.yz * .15 + g3.yz * .12) * vFat.z * (1. - .5 * burn);
// la laque est lisse : l’or révèle le grain
slope *= mix(.4, 1., gilded);
// la tranche se ride dans les deux sens : gras saisi, fibres rétractées
vec2 rind = r1.yz * .14 + r2.yz * .13;
rind.x += (fibre - .5) * .6 * (1. - fat);
rind *= mix(.35, 1., gilded);
vec2 round = normalize(vec2(-q.y, q.x));
vec3 tilt = normalMatrix * vec3(slope.x + round.x * rind.x * bare, rind.y * bare, slope.y + round.y * rind.x * bare);
normal = normalize(normal - tilt + dot(tilt, normal) * normal + (tbn[0] * mapN.x + tbn[1] * mapN.y) * bare * .5);`;

/** Le jus vernit le dessus, pas les marques brûlées ; la tranche reste satinée. */
const MEAT_COAT = /* glsl */ `
material.clearcoat *= (1. - .95 * burn) * (1. - .85 * bare);
// sans cela, le brûlé blanchirait aux angles rasants
material.specularF90 = 1. - .85 * burn;`;

const MEAT_EMISSION = /* glsl */ `
if (uSear > 0.) {
  // vive au milieu du trait, rougeoyante sur ses bords, inégale comme un fer qui refroidit
  float uneven = vnoise(vec3(q * 5., uTime * .5)) * .6 + vnoise(vec3(q * 13., uTime * .9)) * .4;
  float heat = pow(max(ember.x, 0.), .55) * uSear * (.14 + .92 * uneven);
  totalEmissiveRadiance += (incandescence(heat) * burn + vec3(.42, .060, .005) * ember.y * uSear * uSear * vFat.z) * top;
}`;

const BONE_SURFACE = /* glsl */ `
// près de la viande, l’os garde la teinte de la chair ; au bout, la moelle est poreuse
float pores = smoothstep(.45, .75, vnoise(vLocal * 34.) * .6 + vnoise(vLocal * 17.) * .5);
diffuseColor.rgb = mix(diffuseColor.rgb, ${ROSE}, vBone.x * .8);
diffuseColor.rgb *= mix(vec3(1.), vec3(.95, .62, .42) * (1. - .75 * pores), vBone.y);
roughnessFactor = mix(roughnessFactor * (.85 + .4 * vnoise(vLocal * vec3(2., 16., 16.))), .6, vBone.y);`;

export interface SteakOptions {
  /** Direction des barreaux, dans le repère de la côte puis dans celui du décor. */
  bars: THREE.Vector2;
  along: THREE.Vector2;
  /** Écart entre les barreaux, puis entre les marques qu’ils laissent. */
  barStep: number;
  markStep: number;
}

/** La côte de bœuf : noix, os manchonné, brin d’olivier. */
export class Steak {
  readonly group = new THREE.Group();
  /** Incandescence des marques de cuisson. */
  readonly sear = { value: 0 };
  private readonly geometries: THREE.BufferGeometry[] = [];

  constructor(kit: Kit, light: EmberLight, options: SteakOptions) {
    const curve = new BoneCurve();
    const across = new THREE.Vector2(-options.bars.y, options.bars.x);
    // croisées pour dessiner des losanges une fois mises en perspective
    const crossed = across.clone().rotateAround(new THREE.Vector2(), THREE.MathUtils.degToRad(-62));
    const vec2 = (v: THREE.Vector2) => `vec2(${v.x.toFixed(4)}, ${v.y.toFixed(4)})`;
    const defines = [
      `#define SEAR_STEP ${options.markStep.toFixed(3)}`,
      `#define SEAR_A ${vec2(across)}`,
      `#define SEAR_B ${vec2(crossed)}`,
      `#define BAR_STEP ${options.barStep.toFixed(3)}`,
      `#define BAR_ACROSS ${vec2(new THREE.Vector2(-options.along.y, options.along.x))}`,
      "",
    ].join("\n");

    const meat = light.lit(kit.gold.make({ alloy: "rose", roughness: 0.36, relief: 0.35, repeat: 0.3 }), {
      name: "viande",
      panel: 1.5,
      room: 0.75,
      cold: 0,
      gilded: true,
      uniforms: { uSear: this.sear },
      vertexPars: "attribute vec3 aFat;\nattribute vec2 aSide;\nvarying vec3 vFat;\nvarying vec2 vSide;",
      vertexMain: "vFat = aFat;\nvSide = aSide;",
      pars: defines + MEAT_PARS,
      surface: MEAT_SURFACE,
      relief: MEAT_RELIEF,
      coat: MEAT_COAT,
      emission: MEAT_EMISSION,
    });
    meat.clearcoat = 0.5;
    meat.clearcoatRoughness = 0.24;

    const ivory = new THREE.Color(ALLOYS.blanc).lerp(new THREE.Color(ALLOYS.clair), 0.65);
    const bone = light.lit(kit.gold.make({ color: ivory, roughness: 0.24, relief: 0.32, repeat: 0.36 }), {
      name: "os",
      gilded: true,
      panel: 1.4,
      vertexPars: "attribute vec2 aBone;\nvarying vec2 vBone;",
      vertexMain: "vBone = aBone;",
      pars: "varying vec2 vBone;",
      surface: BONE_SURFACE,
    });
    const sage = new THREE.Color(ALLOYS.vert).lerp(new THREE.Color(ALLOYS.jaune), 0.3);
    const leaf = light.lit(kit.gold.make({ color: sage, roughness: 0.26, relief: 0.4, repeat: 0.5 }), { name: "or", gilded: true, panel: 0.75 });

    const sprig = sprigGeometry(kit.light);
    const parts = [meatGeometry(kit.light, softShadow(sprig)), collarGeometry(curve, kit.light)];
    this.add(mergeGeometries(parts), meat);
    parts.forEach((part) => part.dispose());
    this.add(boneGeometry(curve, kit.light), bone);
    this.add(sprig, leaf);
  }

  private add(geometry: THREE.BufferGeometry, material: THREE.Material) {
    this.geometries.push(geometry);
    this.group.add(new THREE.Mesh(geometry, material));
  }

  dispose() {
    this.geometries.forEach((g) => g.dispose());
  }
}
