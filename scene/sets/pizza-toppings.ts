import * as THREE from "three";
import { LEAVES, leafGeometry } from "../geometry";
import type { Kit } from "../types";
import { lightForFood, type Studio } from "./pizza-light";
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

/** L’olive tombée du logo, au centre : elle aussi laisse son ombre. */
export const HERO = { length: 0.42, width: 0.31 };

/** Mise en place : trois paires de feuilles en triangle, les olives dans les vides. */
const SPOTS: readonly Spot[] = [
  { kind: "olive", x: 0, z: 0, angle: 0, length: HERO.length * 0.8, width: HERO.width * 0.8 },
  at("leaf", 1.16, 50, 14, 0.62, 0.235, 2),
  at("leaf", 1.36, 80, 128, 0.54, 0.21, 0),
  at("leaf", 1.2, 172, 232, 0.62, 0.235, 3),
  at("leaf", 1.4, 205, 160, 0.54, 0.21, 1),
  at("leaf", 1.2, 290, 2, 0.62, 0.235, 2),
  at("leaf", 1.36, 324, 262, 0.54, 0.21, 0),
  at("ring", 1.52, 20, 0, 0.18, 0.18),
  at("ring", 1.02, 112, 0, 0.18, 0.18),
  at("ring", 1.56, 144, 0, 0.18, 0.18),
  at("ring", 0.94, 238, 0, 0.18, 0.18),
  at("ring", 1.6, 260, 0, 0.18, 0.18),
  at("ring", 0.9, 350, 0, 0.18, 0.18),
];

const footprint = (s: Spot, x: number, z: number) => {
  const dx = x - s.x, dz = z - s.z;
  const u = (dx * Math.cos(s.angle) + dz * Math.sin(s.angle)) / s.length;
  const v = Math.abs(-dx * Math.sin(s.angle) + dz * Math.cos(s.angle));
  return { u, v, width: s.width * Math.sqrt(Math.max(0, 1 - u * u)) };
};

export interface Topping {
  mesh: THREE.Mesh;
  slice: number;
  rest: THREE.Vector3;
  tilt: THREE.Euler;
  /** Instant (en p) où la garniture touche la pizza. */
  time: number;
  /** Trajectoire de chute : dérive et tournoiement propres à chacune. */
  drift: THREE.Vector3;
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
    const { u, v: across } = footprint(spot, x, z);
    // pointe à peine relevée, bords légèrement roulés
    p.setY(i, v.y + cheeseHeight(x, z) * 0.8 + 0.03 * u * u + 0.035 * u * u * u + across * across * 0.7);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Rondelle d’olive : section presque carrée, arêtes adoucies, large trou. */
function ringGeometry(light: boolean) {
  const steps = light ? 12 : 20;
  const squared = (v: number) => Math.sign(v) * Math.abs(v) ** 0.6;
  const profile = Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * Math.PI * 2;
    return new THREE.Vector2(0.132 + squared(Math.cos(t)) * 0.05, -squared(Math.sin(t)) * 0.046);
  });
  return new THREE.LatheGeometry(profile, light ? 24 : 44);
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
  /** Ombre de contact à cuire dans la pâte. */
  shadeAt(x: number, z: number, out: { shade: number; time: number }): void;
  dispose(): void;
}

/** `landing` : instant où l’olive touche la pâte ; `arrival` : instant où la pizza est faite à une distance du centre. */
export function createToppings(kit: Kit, studio: Studio, landing: number, arrival: (radius: number) => number): Toppings {
  const { gold, light } = kit;
  const green = lightForFood(gold.make({ alloy: "vert", roughness: 0.34, relief: 0.35, repeat: 0.34 }), studio);
  const dark = lightForFood(gold.make({ color: 0x8a5f26, roughness: 0.2, relief: 0.2, repeat: 0.34 }), studio);
  const random = seeded(5);
  const ring = ringGeometry(light);
  const geometries: THREE.BufferGeometry[] = [ring];

  const times = SPOTS.map((spot) => (spot.kind === "olive" ? landing : arrival(Math.hypot(spot.x, spot.z)) + random() * 0.012));
  const items = SPOTS.flatMap((spot, i): Topping[] => {
    if (spot.kind === "olive") return [];
    const isLeaf = spot.kind === "leaf";
    const geometry = isLeaf ? laidLeaf(spot, light) : ring;
    if (isLeaf) geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, isLeaf ? green : dark);
    const lean = isLeaf ? 0 : 0.24;
    const tilt = new THREE.Euler((random() - 0.5) * lean, 0, (random() - 0.5) * lean);
    const rest = new THREE.Vector3(spot.x, isLeaf ? 0.05 : restingHeight(spot.x, spot.z, 0.13) + 0.065, spot.z);
    const angle = (Math.atan2(spot.z, spot.x) + Math.PI * 2) % (Math.PI * 2);
    const drift = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(2);
    return [{ mesh, rest, tilt, drift, slice: Math.floor(angle / WEDGE), time: times[i] }];
  });

  return {
    items,
    /** Elles pleuvent depuis le décor précédent, touchent la pizza et rebondissent à peine. */
    update(p) {
      for (const { mesh, rest, tilt, time, drift } of items) {
        const high = Math.max(0, (time - p) / FALL);
        const after = clamp((p - time) / 0.03, 0, 1);
        const hop = 0.09 * Math.sin(after * Math.PI) * (1 - after);
        mesh.visible = high < 1;
        mesh.position.set(rest.x + drift.x * high * 0.9, rest.y + 6.4 * high ** 1.35 + hop, rest.z + drift.z * high * 0.9);
        mesh.rotation.set(tilt.x + drift.x * high * 4.2 + hop * drift.z * 1.6, drift.y * high * 2.6, tilt.z + drift.z * high * 4.2 - hop * drift.x * 1.6);
      }
    },
    shadeAt(x, z, out) {
      out.shade = 0;
      out.time = 1;
      SPOTS.forEach((spot, i) => {
        if (Math.hypot(x - spot.x, z - spot.z) > spot.length + 0.2) return;
        // l’ombre glisse un peu vers l’avant droit, à l’opposé du panneau
        const { u, v, width } = footprint(spot, x - 0.012, z - 0.02);
        const edge = Math.max(v - width, 0) + Math.max(Math.abs(u) - 1, 0) * spot.length;
        const shade = (spot.kind === "leaf" ? 0.58 : 0.75) * (1 - smoothstep(edge, 0, 0.09)) ** 2;
        if (shade > out.shade) {
          out.shade = shade;
          out.time = times[i];
        }
      });
    },
    dispose() {
      geometries.forEach((g) => g.dispose());
    },
  };
}
