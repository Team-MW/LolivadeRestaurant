import * as THREE from "three";
import { LEAVES, leafGeometry } from "../geometry";
import type { Kit } from "../types";
import { lightForFood, type Studio } from "./pizza-light";
import type { ContactShade } from "./pizza-map";
import { cheeseHeight, seeded, WEDGE } from "./pizza-recipe";

const { clamp, smoothstep } = THREE.MathUtils;

/** Durée de chute d’une garniture, en p. */
const FALL = 0.11;

/** Une garniture posée : centre, orientation et emprise au sol (demi-longueur, demi-largeur). */
interface Spot {
  kind: "leaf" | "ring" | "olive";
  x: number;
  z: number;
  /** Direction du grand axe dans le plan XZ. */
  angle: number;
  length: number;
  width: number;
  /** Feuille du logo employée. */
  model?: number;
}

const at = (kind: Spot["kind"], r: number, degrees: number, angle: number, length: number, width: number, model?: number): Spot => {
  const a = THREE.MathUtils.degToRad(degrees);
  return { kind, x: Math.cos(a) * r, z: Math.sin(a) * r, angle: THREE.MathUtils.degToRad(angle), length, width, model };
};

/** L’olive tombée du logo, au centre, couchée en diagonale comme sur l’enseigne : elle aussi laisse son ombre. */
export const HERO = { length: 0.42, width: 0.31, angle: 0.88 };

/** Mise en place : trois paires de feuilles en triangle, les olives dans les vides. */
const SPOTS: readonly Spot[] = [
  // l’olive suit le plat avec du retard : son ombre est prise à mi-chemin
  { kind: "olive", x: 0, z: 0, angle: HERO.angle + 0.22, length: HERO.length * 0.8, width: HERO.width * 0.8 },
  at("leaf", 1.16, 50, 14, 0.62, 0.235, 2),
  at("leaf", 1.36, 80, 128, 0.54, 0.21, 0),
  at("leaf", 1.2, 172, 232, 0.62, 0.235, 3),
  at("leaf", 1.4, 205, 160, 0.54, 0.21, 1),
  at("leaf", 1.2, 290, 2, 0.62, 0.235, 2),
  at("leaf", 1.36, 324, 262, 0.54, 0.21, 0),
  at("ring", 1.52, 20, 0, 0.2, 0.2),
  at("ring", 1.02, 112, 0, 0.17, 0.17),
  at("ring", 1.56, 144, 0, 0.19, 0.19),
  at("ring", 0.94, 238, 0, 0.18, 0.18),
  at("ring", 1.6, 260, 0, 0.2, 0.2),
  at("ring", 0.9, 350, 0, 0.17, 0.17),
];
const RING_RADIUS = 0.186;

/** Position d’un point dans le repère d’une garniture : u le long de son grand axe (±1 aux bouts), v en travers. */
const local = (s: Spot, x: number, z: number) => {
  const dx = x - s.x, dz = z - s.z;
  return {
    u: (dx * Math.cos(s.angle) + dz * Math.sin(s.angle)) / s.length,
    v: -dx * Math.sin(s.angle) + dz * Math.cos(s.angle),
  };
};

export interface Topping {
  mesh: THREE.Mesh;
  slice: number;
  rest: THREE.Vector3;
  tilt: THREE.Euler;
  /** Instant (en p) où la garniture touche la pizza. */
  time: number;
  /** Écart horizontal au départ de la chute. */
  drift: THREE.Vector3;
  /** Tournoiement pendant la chute. */
  spin: THREE.Vector3;
}

/** Une feuille du logo, couchée, orientée, qui épouse mollement ce qu’elle recouvre. */
function laidLeaf(spot: Spot, light: boolean): THREE.BufferGeometry {
  const outline = LEAVES[spot.model ?? 0];
  const { geometry } = leafGeometry(outline, { steps: light ? 16 : 30, thickness: 0.13 });
  geometry.rotateX(-Math.PI / 2);
  const p = geometry.getAttribute("position") as THREE.BufferAttribute;
  // le pétiole est à l’origine, la pointe est le point le plus lointain
  const tip = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) if (v.fromBufferAttribute(p, i).setY(0).lengthSq() > tip.lengthSq()) tip.copy(v);
  geometry.translate(-tip.x / 2, 0, -tip.z / 2);
  const scale = (spot.length * 2) / tip.length();
  // grand axe sur x : on élargit un peu, la vue plongeante l’écrase
  geometry.rotateY(Math.atan2(tip.z, tip.x));
  geometry.scale(scale, scale * 0.9, scale * 1.45);
  geometry.rotateY(-spot.angle);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const x = spot.x + v.x, z = spot.z + v.z;
    const { u, v: across } = local(spot, x, z);
    // pointe à peine relevée, bords légèrement roulés
    p.setY(i, v.y + cheeseHeight(x, z) * 0.8 + 0.03 * u * u + 0.035 * u * u * u + across * across * 0.7);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** La silhouette d’une feuille posée : l’étendue en travers, tranche par tranche, de la base à la pointe. */
function silhouette(geometry: THREE.BufferGeometry, spot: Spot) {
  const BINS = 20;
  const low = new Float32Array(BINS + 1).fill(Infinity), high = new Float32Array(BINS + 1).fill(-Infinity);
  const p = geometry.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const { u, v } = local(spot, spot.x + p.getX(i), spot.z + p.getZ(i));
    const bin = Math.round(clamp((u + 1) / 2, 0, 1) * BINS);
    low[bin] = Math.min(low[bin], v);
    high[bin] = Math.max(high[bin], v);
  }
  return (u: number) => {
    const x = clamp((u + 1) / 2, 0, 1) * BINS, i = Math.min(Math.floor(x), BINS - 1), f = x - i;
    return { low: low[i] * (1 - f) + low[i + 1] * f, high: high[i] * (1 - f) + high[i + 1] * f };
  };
}

/** Rondelle d’olive : une tranche plate, percée au dénoyauteur ; la chair est mate et claire, la peau sombre. */
function ringGeometry(light: boolean) {
  const profile = [
    [0.08, -0.034], [0.077, 0], [0.078, 0.026], [0.084, 0.035], [0.098, 0.036], [0.13, 0.034], [0.16, 0.035],
    [0.173, 0.031], [0.181, 0.02], [RING_RADIUS, 0.002], [0.184, -0.016], [0.176, -0.03], [0.16, -0.036], [0.1, -0.036], [0.08, -0.034],
  ].map(([x, y]) => new THREE.Vector2(x, y)).reverse();
  const curve = new THREE.SplineCurve(profile);
  const geometry = new THREE.LatheGeometry(curve.getPoints(light ? 16 : 30), light ? 22 : 36);
  const p = geometry.getAttribute("position");
  const flesh = new THREE.Color(0xc4b566), core = new THREE.Color(0x5a3c1c), peel = new THREE.Color(0x2b1a10), c = new THREE.Color();
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    c.lerpColors(core, flesh, smoothstep(r, 0.078, 0.1)).lerp(peel, smoothstep(r, 0.17, 0.177)).toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Le fromage le plus haut sous une rondelle : c’est là-dessus qu’elle repose. */
function restingHeight(x: number, z: number, radius: number) {
  let height = 0;
  for (let i = 0; i < 12; i++) height = Math.max(height, cheeseHeight(x + Math.cos((i * Math.PI) / 6) * radius, z + Math.sin((i * Math.PI) / 6) * radius));
  return height;
}

export interface Toppings {
  items: readonly Topping[];
  update(p: number): void;
  /** Ombres de contact à cuire dans la carte. */
  shades: readonly ContactShade[];
  /** Instant où l’ombre des garnitures se pose à une distance du centre. */
  shadeTime(radius: number): number;
  dispose(): void;
}

/** `landing` : instant où l’olive touche la pâte ; `arrival` : instant où la pizza est faite à une distance du centre. */
export function createToppings(kit: Kit, studio: Studio, landing: number, arrival: (radius: number) => number): Toppings {
  const { gold, light } = kit;
  const leafGold = lightForFood(gold.make({ color: 0xb3b25e, roughness: 0.44, relief: 0.3, repeat: 0.34 }), studio);
  const oliveGold = lightForFood(gold.make({ color: 0xffffff, vertexColors: true, roughness: 0.36, relief: 0.16, repeat: 0.34 }), studio);
  const random = seeded(5);
  const ring = ringGeometry(light);
  const geometries: THREE.BufferGeometry[] = [ring];
  const shades: ContactShade[] = [];

  const items = SPOTS.flatMap((spot): Topping[] => {
    const isLeaf = spot.kind === "leaf";
    const geometry = isLeaf ? laidLeaf(spot, light) : ring;
    const outline = isLeaf ? silhouette(geometry, spot) : null;
    const strength = isLeaf ? 0.66 : 0.78;
    shades.push({
      x: spot.x,
      z: spot.z,
      reach: spot.length + 0.2,
      at(x, z) {
        // l’ombre glisse un peu vers l’avant droit, à l’opposé du panneau
        const { u, v } = local(spot, x - 0.014, z - 0.024);
        const half = spot.width * Math.sqrt(Math.max(0, 1 - u * u));
        const { low, high } = outline?.(u) ?? { low: -half, high: half };
        const edge = Math.hypot(Math.max(low - v, v - high, 0), Math.max(Math.abs(u) - 1, 0) * spot.length);
        return strength * (1 - smoothstep(edge, 0, 0.1)) ** 2;
      },
    });
    if (spot.kind === "olive") return [];
    if (isLeaf) geometries.push(geometry);

    const mesh = new THREE.Mesh(geometry, isLeaf ? leafGold : oliveGold);
    // aucune rondelle n’est tout à fait ronde, ni tout à fait à plat
    if (!isLeaf) mesh.scale.set(1, 0.9 + random() * 0.3, 0.88 + random() * 0.12).multiplyScalar(spot.length / RING_RADIUS);
    const lean = isLeaf ? 0 : 0.34;
    const tilt = new THREE.Euler((random() - 0.5) * lean, random() * Math.PI, (random() - 0.5) * lean);
    if (isLeaf) tilt.y = 0;
    const rest = new THREE.Vector3(spot.x, isLeaf ? 0.05 : restingHeight(spot.x, spot.z, 0.13) + 0.066, spot.z);
    const angle = (Math.atan2(spot.z, spot.x) + Math.PI * 2) % (Math.PI * 2);
    // elles arrivent par les côtés et par l’arrière : rien ne passe devant l’olive
    const aside = (spot.x < 0 ? -1 : 1) * (0.5 + 1.5 * Math.max(0, 1 - Math.abs(spot.x)) + random() * 0.4);
    const drift = new THREE.Vector3(aside, 0, -0.15 - random() * 0.4);
    const spin = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(2);
    return [{ mesh, rest, tilt, drift, spin, slice: Math.floor(angle / WEDGE), time: arrival(Math.hypot(spot.x, spot.z)) + random() * 0.012 }];
  });

  return {
    items,
    shades,
    shadeTime(radius) {
      return radius < HERO.length ? landing : arrival(radius);
    },
    /** Elles pleuvent depuis le décor précédent, touchent la pizza et rebondissent à peine. */
    update(p) {
      for (const { mesh, rest, tilt, time, drift, spin } of items) {
        const high = Math.max(0, (time - p) / FALL);
        const after = clamp((p - time) / 0.03, 0, 1);
        const hop = 0.09 * Math.sin(after * Math.PI) * (1 - after);
        const away = high ** 0.6;
        mesh.visible = high < 1;
        mesh.position.set(rest.x + drift.x * away, rest.y + 6.4 * high ** 1.35 + hop, rest.z + drift.z * away);
        mesh.rotation.set(tilt.x + spin.x * high * 4.2 + hop * spin.z * 1.6, tilt.y + spin.y * high * 2.6, tilt.z + spin.z * high * 4.2 - hop * spin.x * 1.6);
      }
    },
    dispose() {
      geometries.forEach((g) => g.dispose());
    },
  };
}
