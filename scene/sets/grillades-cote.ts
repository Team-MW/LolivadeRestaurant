import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LEAVES, leafGeometry, twigGeometry } from "../geometry";
import { toScene } from "../geometry-space";
import { ALLOYS } from "../gold";
import { STEM } from "../logo-data";
import type { Kit } from "../types";
import type { EmberLight } from "./grillades-lumiere";
import { around, glsl, noise, paint, smooth, stitch, TAU } from "./grillades-outils";

/*
 * Repère de la côte : l’origine au centre de la noix, à mi-épaisseur.
 * +x suit l’os vers sa poignée, +z va vers la couverture de gras, +y est la face grillée.
 * Les tables se lisent tous les 15°, de +x vers +z.
 */
const RADIUS = [1.3, 1.26, 1.24, 1.23, 1.18, 1.12, 1.09, 1.1, 1.15, 1.22, 1.29, 1.34, 1.36, 1.35, 1.28, 1.16, 1.03, 0.94, 0.9, 0.94, 1.07, 1.28, 1.38, 1.34];
/** Hauteur du dessus à l’approche du bord : la côte est plus épaisse du côté de l’os. */
const TOP = [0.38, 0.36, 0.34, 0.33, 0.32, 0.31, 0.31, 0.32, 0.33, 0.34, 0.36, 0.38, 0.4, 0.42, 0.44, 0.45, 0.46, 0.46, 0.46, 0.45, 0.45, 0.45, 0.44, 0.41];
/** Largeur du liseré de gras sur le dessus ; négative, le flanc est en viande. */
const FAT_RIM = [0.01, 0.04, 0.08, 0.1, 0.11, 0.12, 0.12, 0.13, 0.14, 0.15, 0.15, 0.13, 0.09, 0, -0.35, -0.9, -0.9, -0.9, -0.9, -0.9, -0.9, -0.9, -0.9, -0.35];

/** Section : une superellipse, plate dessus, ronde sur la tranche. */
const FLAT = 9;
const ROUND = 2.7;
export const BOTTOM = 0.37;

const seamRadius = (angle: number) => {
  const degrees = ((((angle / TAU) % 1) + 1) % 1) * 360;
  const t = (degrees - 15) / 190;
  return t <= 0 || t >= 1 ? 1.4 : 1.03 - 0.5 * Math.sin(Math.PI * t) ** 0.8;
};

/** Dessus de la viande : la noix et sa couverture gonflent de part et d’autre de la couture de gras. */
function topHeight(x: number, z: number, rho: number, angle: number) {
  const seam = (rho - seamRadius(angle)) * around(RADIUS, angle);
  return (
    THREE.MathUtils.lerp(0.45, around(TOP, angle), rho * rho) -
    0.045 * Math.exp(-((seam / 0.1) ** 2)) +
    0.022 * noise(x * 1.7, z * 1.7, 3) +
    0.01 * noise(x * 4.1, z * 4.1, 8)
  );
}

/** Hauteur de la face grillée, pour y poser l’olive et la garniture. */
export function steakTop(x: number, z: number) {
  const angle = Math.atan2(z, x);
  const rho = Math.min(Math.hypot(x, z) / around(RADIUS, angle), 0.999);
  return (1 - rho ** FLAT) ** (1 / ROUND) * topHeight(x, z, rho, angle);
}

/** Part de ciel que la côte cache à un point situé juste dessous, dans son repère. */
export function steakShadow(x: number, z: number) {
  const rho = Math.hypot(x, z) / around(RADIUS, Math.atan2(z, x));
  let gap = Infinity;
  for (const [bx, , bz] of BONE) gap = Math.min(gap, Math.hypot(x - bx, z - bz));
  return Math.max(smooth(1.18, 0.86, rho), 0.75 * smooth(0.62, 0.2, gap));
}

/** L’os, dans le plan de la côte : une côte est convexe du côté de la viande et s’en écarte vers sa poignée. */
const BONE: readonly (readonly [x: number, y: number, z: number, halfWidth: number, halfHeight: number])[] = [
  [-0.9, 0, -0.62, 0.13, 0.19],
  [-0.4, 0.02, -0.68, 0.16, 0.22],
  [0.2, 0.06, -0.76, 0.17, 0.24],
  [0.9, 0.12, -0.85, 0.165, 0.245],
  [1.6, 0.16, -0.95, 0.15, 0.235],
  [2.35, 0.23, -1.05, 0.145, 0.225],
  [3.1, 0.34, -1.24, 0.15, 0.235],
  [3.75, 0.47, -1.48, 0.168, 0.26],
  [4.2, 0.58, -1.69, 0.19, 0.29],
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

/** Tube de section elliptique ; un anneau de rayon nul referme le bout. */
function tube(rings: Ring[], segments: number, bumps: (angle: number, along: number) => number) {
  const positions: number[] = [], uvs: number[] = [], index: number[] = [];
  const p = new THREE.Vector3();
  for (const ring of rings) {
    for (let k = 0; k <= segments; k++) {
      const a = -((k % segments) / segments) * TAU;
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
  const geometry = tube(rings, segments, (a, along) => 0.045 * noise(Math.cos(a) * 1.4 + along * 1.6, Math.sin(a) * 1.4, 21) + 0.02 * noise(along * 5, a * 1.5, 5));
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
function meatGeometry(light: boolean) {
  const rings = light ? 46 : 84;
  const segments = light ? 96 : 168;
  const profile = profileTable(rings);
  const perimeter = [0];
  for (let k = 1; k <= segments; k++) perimeter.push(perimeter[k - 1] + (around(RADIUS, (k / segments) * TAU) * TAU) / segments);
  const positions: number[] = [], uvs: number[] = [], fat: number[] = [], occ: number[] = [], side: number[] = [], index: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const { rho, up, arc } = profile[i];
    for (let k = 0; k <= segments; k++) {
      const angle = ((k % segments) / segments) * TAU;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const r = around(RADIUS, angle);
      const seam = (rho - seamRadius(angle)) * r;
      // la tranche n’est jamais lisse : bourrelets de gras, fibres qui se rétractent
      const lumps = (1 - Math.abs(up)) * (0.04 * noise(cos * r * 2.2, up * 1.4, sin * r * 2.2) + 0.02 * noise(cos * r * 5.5, up * 3, sin * r * 5.5 + 9));
      const x = cos * (r * rho + lumps), z = sin * (r * rho + lumps);
      const top = topHeight(cos * r * rho, sin * r * rho, rho, angle);
      positions.push(x, up > 0 ? up * top : up * BOTTOM, z);
      uvs.push(cos * arc * r, sin * arc * r);
      const inset = up > 0 ? (1 - rho) * r - (1 - up) * 0.3 : -0.3 + up * 0.2;
      const rim = around(FAT_RIM, angle);
      // le gras coiffe l’arête ; plus bas, la tranche est saisie comme le dessus
      const drip = 0.24 + 0.1 * noise(perimeter[k] * 1.7, 4) + 0.06 * noise(perimeter[k] * 5, 9);
      fat.push(seam, Math.max(inset - rim, -drip * Math.max(rim, 0) * 8 - inset), up > 0 ? smooth(0.05, 0.2, (1 - rho) * r) : 0);
      side.push(perimeter[k], up);
      const open = 0.16 + 0.84 * smooth(-0.8, 0.6, up);
      occ.push(open * (1 - 0.3 * Math.exp(-((seam / 0.06) ** 2))), up > 0.6 ? 0 : 1);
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

/** Le col : là où l’os a été dégagé, la chair s’amincit et finit en lambeaux. */
function collarGeometry(curve: BoneCurve, light: boolean) {
  const profile = [[0.27, 0.06], [0.31, 0.13], [0.35, 0.15], [0.39, 0.14], [0.425, 0.115], [0.455, 0.082], [0.482, 0.05], [0.505, 0.024], [0.522, 0.006], [0.525, -0.02]];
  const torn = (angle: number) => 0.2 * noise(Math.cos(angle) * 2.6, Math.sin(angle) * 2.6, 14);
  const rings = profile.map(([t, extra]): Ring => {
    const s = curve.at(t);
    const amount = smooth(0.4, 0.5, t);
    return { ...s, width: s.width + extra, height: s.height + extra * 0.7, along: t * curve.length, slide: (_, __, a) => torn(a) * amount };
  });
  const geometry = tube(rings, light ? 18 : 34, (a, along) => 0.1 * noise(Math.cos(a) * 1.9, Math.sin(a) * 1.9, along * 1.8));
  paint(geometry, "aFat", 3, () => [1, 0.3, 0]);
  // les fibres filent le long de l’os
  const uv = geometry.getAttribute("uv");
  geometry.setAttribute("aSide", new THREE.Float32BufferAttribute(Array.from({ length: uv.count }, (_, i) => [uv.getY(i), uv.getX(i) * 0.8]).flat(), 2));
  return paint(geometry, "aOcc", 2, (_, n) => [0.3 + 0.7 * smooth(-0.8, 0.3, n.y), 1]);
}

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
  return geometry;
}

const SUET = glsl(new THREE.Color(ALLOYS.clair).lerp(new THREE.Color(ALLOYS.blanc), 0.2));
const ROSE = glsl(ALLOYS.rose);
const COPPER = glsl(ALLOYS.cuivre);
const CARAMEL = glsl(ALLOYS.brule, 1.5);
const BURNT = glsl(ALLOYS.brule, 0.2);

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

// Un filet de persillé : là où le bruit s’annule. Diviser par la pente donne une largeur constante.
float vein(vec3 n, float scale, float width){
  float d = abs(n.x) / (length(n.yz) * scale + .35);
  return 1. - smoothstep(width, width + .010, d);
}

// Une rangée de barreaux imprimée dans la viande : noircit, creuse un sillon.
void sear(vec2 q, vec2 across, float shift, float strength, inout float burn, inout vec2 slope){
  float along = dot(q, vec2(-across.y, across.x));
  float c = dot(q, across) + shift + (vnoise(vec3(q * 2.1, shift * 9.)) - .5) * .06;
  float id = floor(c / SEAR_STEP + .5);
  float d = c - id * SEAR_STEP;
  float w = .062 + .034 * (vnoise(vec3(along * 2.6, id * 5.3, shift * 7.)) - .5);
  float press = strength * smoothstep(.10, .32, vnoise(vec3(along * 1.4 + 4., id * 3.7, shift * 5.)));
  burn = max(burn, (1. - smoothstep(w * .6, w, abs(d))) * press);
  float lip = smoothstep(w * .45, w, abs(d)) * (1. - smoothstep(w, w * 1.8, abs(d)));
  slope += across * sign(d) * lip * press * .6;
}`;

const MEAT_SURFACE = /* glsl */ `
vec2 q = vLocal.xz;
vec3 wobble = slopeNoise(q * 3.3);
vec3 broad = slopeNoise(q * 1.25 + 60.);

float burn = 0.;
vec2 slope = vec2(0.);
if (vFat.z > 0.) {
  sear(q, SEAR_A, .11, 1., burn, slope);
  sear(q, SEAR_B, .23, .86, burn, slope);
  burn *= smoothstep(0., .7, vFat.z + wobble.x * .5);
  slope *= vFat.z;
}

float seam = abs(vFat.x + wobble.x * .06) - (.022 + .030 * max(broad.x + .35, 0.));
float rim = vFat.y + wobble.x * .07;
float fat = max((1. - smoothstep(-.010, .012, seam)) * step(.001, vFat.z), 1. - smoothstep(-.014, .018, rim));

vec2 qw = q + .15 * vec2(slopeNoise(q * 1.9 + 3.).x, slopeNoise(q * 1.9 + 11.).x);
vec3 v1 = slopeNoise(qw * 2.4 + 20.), v2 = slopeNoise(qw * 5.2 + 40.);
float rich = smoothstep(-.30, .30, broad.x);
float veins = max(vein(v1, 2.4, .010 * rich) * smoothstep(-.12, .10, wobble.x), vein(v2, 5.2, .006 * rich)) * step(.02, rich) * step(.001, vFat.z);

// la tranche : gras blond bruni par endroits, chair saisie aux fibres verticales
float bare = 1. - vFat.z;
float crisp = vnoise(vLocal * vec3(3.4, 5., 3.4) + 5.);
float toast = smoothstep(.40, .78, crisp * .8 + .30 * smoothstep(.2, .9, vSide.y) * bare);
float fibre = vnoise(vec3(vSide.x * 17., vSide.y * 2.2, 3.)) * .6 + vnoise(vec3(vSide.x * 41., vSide.y * 3., 8.)) * .4;

float grain = slopeNoise(q * 13.).x;
vec3 meat = mix(${COPPER}, ${ROSE}, clamp(.38 + broad.x * .7 + grain * .3, 0., 1.));
meat = mix(meat, mix(${CARAMEL}, ${COPPER}, fibre) * 1.15, bare);
vec3 suet = mix(${SUET}, ${CARAMEL} * 1.4, toast * bare * .7);
diffuseColor.rgb = mix(meat, suet, max(fat, veins)) * texelRoughness.r;
diffuseColor.rgb = mix(diffuseColor.rgb, ${BURNT} * (.45 + .55 * smoothstep(1., .4, burn)), burn);
roughnessFactor *= mix(mix(1. + .35 * bare, .80, max(fat, veins)), 1.5, burn);`;

const MEAT_RELIEF = /* glsl */ `
slope += (slopeNoise(q * 6.5 + 80.).yz * .10 + slopeNoise(q * 13.).yz * .05) * vFat.z;
// la tranche se ride dans les deux sens : gras saisi, fibres rétractées
vec2 rind = slopeNoise(vec2(vSide.x * 5.5, vSide.y * 2.6)).yz * .22 + slopeNoise(vec2(vSide.x * 15., vSide.y * 6. + 30.)).yz * .13;
rind.x += (fibre - .5) * .55 * (1. - fat);
vec2 round = normalize(vec2(-q.y, q.x));
vec3 tilt = normalMatrix * vec3(slope.x + round.x * rind.x * bare, rind.y * bare, slope.y + round.y * rind.x * bare);
normal = normalize(normal - tilt + dot(tilt, normal) * normal + (tbn[0] * mapN.x + tbn[1] * mapN.y) * bare * 1.2);`;

/** Le jus vernit la chair, pas les marques brûlées. */
const MEAT_COAT = /* glsl */ `material.clearcoat *= 1. - .95 * burn;`;

const MEAT_EMISSION = /* glsl */ `
if (uSear > 0.) {
  float heat = burn * uSear * (.50 + .42 * vnoise(vec3(q * 5., uTime * .7)));
  totalEmissiveRadiance += incandescence(heat) * smoothstep(.0, .25, heat);
}`;

const BONE_SURFACE = /* glsl */ `
// près de la viande, l’os garde la teinte de la chair ; au bout, la moelle est poreuse
float pores = smoothstep(.45, .75, vnoise(vLocal * 34.) * .6 + vnoise(vLocal * 17.) * .5);
diffuseColor.rgb = mix(diffuseColor.rgb, ${ROSE}, vBone.x * .8);
diffuseColor.rgb *= mix(vec3(1.), vec3(.95, .62, .42) * (1. - .75 * pores), vBone.y);
roughnessFactor = mix(roughnessFactor * (.85 + .4 * vnoise(vLocal * vec3(2., 16., 16.))), .6, vBone.y);`;

export interface SteakOptions {
  /** Direction des barreaux dans le repère de la côte. */
  bars: THREE.Vector2;
  /** Pas des marques, proche de celui des barreaux. */
  step: number;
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
    const defines = `#define SEAR_STEP ${options.step.toFixed(3)}\n#define SEAR_A ${vec2(across)}\n#define SEAR_B ${vec2(crossed)}\n`;

    const meat = light.lit(kit.gold.make({ alloy: "rose", roughness: 0.36, relief: 0.35, repeat: 0.3 }), {
      name: "viande",
      panel: 1.5,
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
    const bone = light.lit(kit.gold.make({ color: ivory, roughness: 0.34, relief: 0.4, repeat: 0.36 }), {
      name: "os",
      gilded: true,
      panel: 1.4,
      vertexPars: "attribute vec2 aBone;\nvarying vec2 vBone;",
      vertexMain: "vBone = aBone;",
      pars: "varying vec2 vBone;",
      surface: BONE_SURFACE,
    });
    const sage = new THREE.Color(ALLOYS.vert).lerp(new THREE.Color(ALLOYS.jaune), 0.3);
    const leaf = light.lit(kit.gold.make({ color: sage, roughness: 0.26, relief: 0.4, repeat: 0.5 }), { name: "or", gilded: true, panel: 0.9 });

    const parts = [meatGeometry(kit.light), collarGeometry(curve, kit.light)];
    this.add(mergeGeometries(parts), meat);
    parts.forEach((part) => part.dispose());
    this.add(boneGeometry(curve, kit.light), bone);

    const garnish = this.add(paint(sprigGeometry(kit.light), "aOcc", 2, (_, n) => [0.35 + 0.65 * smooth(-0.3, 0.6, n.z), 0.1]), leaf);
    garnish.rotation.set(-Math.PI / 2, 0, 0.2);
    garnish.scale.setScalar(0.56);
    garnish.position.set(-0.3, steakTop(-0.3, -0.25) + 0.05, -0.25);
  }

  private add(geometry: THREE.BufferGeometry, material: THREE.Material) {
    const mesh = new THREE.Mesh(geometry, material);
    this.geometries.push(geometry);
    this.group.add(mesh);
    return mesh;
  }

  dispose() {
    this.geometries.forEach((g) => g.dispose());
  }
}
