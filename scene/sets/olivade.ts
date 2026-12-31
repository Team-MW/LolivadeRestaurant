import * as THREE from "three";
import { seeded } from "../random";
import type { Ambience, Kit, StageSet } from "../types";
import { createGlints, createHalo, createWake, createWeather, fallingBlur, fallingLeaf, fallingOlive } from "./olivade-chute";
import { leafLowPoly, leafSoft, MODEST, SHARP, smallOlive } from "./olivade-feuilles";

const { clamp, lerp, smoothstep, smootherstep } = THREE.MathUtils;

/** Pendant la lecture, l’olive flotte un peu à droite du centre, à l’opposé du texte. */
const ASIDE = 1.2;
/** Demi-hauteur visible dans le plan de l’olive ; la scène recule en portrait pour garder presque autant en largeur. */
const HALF_VIEW = 3.24;

type Quad = readonly [number, number, number, number];
/** Une instance : colonne, départ, profondeur, taille ; puis ses quatre hasards. */
interface Flake {
  place: Quad;
  seed: Quad;
}

interface Layer {
  count: number;
  /** Profondeur, en fraction de la distance caméra–olive (1 = plan net). */
  depth: readonly [number, number];
  size: readonly [number, number];
  /** Plus il est grand, plus les petites tailles l’emportent. */
  tail?: number;
  /** Creux au centre : 1 = répartition égale, plus petit = tout vers les bords. */
  hollow: number;
}

/** Tombe à chaque pas le plus loin possible des précédents : des feuilles semées ainsi ne font pas de paquets. */
const GOLDEN = 0.618034;

/** `lean` : part des feuilles semées à droite, à l’opposé du texte. */
function sow({ count, depth, size, tail = 1, hollow }: Layer, lean: number, random: () => number): Flake[] {
  const between = ([a, b]: readonly [number, number], t: number) => a + (b - a) * t;
  return Array.from({ length: count }, (_, i) => {
    const s = (i + 0.2 + 0.6 * random()) / count - (1 - lean);
    const column = s < 0 ? -1.1 * (-s / (1 - lean)) ** hollow : 1.1 * (s / lean) ** hollow;
    // les feuilles d’une même colonne vont à la même allure : elles ne se rattrapent pas
    const pace = 0.5 + 0.5 * Math.sin(column * 7);
    return {
      place: [column, (i * GOLDEN + 0.1 * random()) % 1, between(depth, random()), between(size, random() ** tail)],
      seed: [pace, random(), random(), random()],
    };
  });
}

/**
 * Les feuilles qu’on voit de près sont posées à la main, comme on compose une image : elles longent les bords du cadre
 * et se relaient de haut en bas. Du même côté, même allure : elles ne se rattrapent jamais.
 * À gauche, plus petites : leurs pointes ne doivent pas toucher le titre.
 */
const GRAND: readonly (Flake & { shape: number })[] = [
  { shape: 2, place: [0.72, 0.06, 0.7, 0.86], seed: [0.42, 0.31, 0.62, 0.35] },
  { shape: 0, place: [0.93, 0.4, 0.66, 0.8], seed: [0.42, 0.77, 0.12, 0.74] },
  { shape: 5, place: [0.8, 0.73, 0.74, 0.95], seed: [0.42, 0.12, 0.8, 0.22] },
  { shape: 1, place: [-0.88, 0.24, 0.72, 0.66], seed: [0.3, 0.55, 0.7, 0.81] },
  { shape: 6, place: [-0.76, 0.58, 0.68, 0.7], seed: [0.3, 0.05, 0.2, 0.44] },
  { shape: 3, place: [-0.95, 0.9, 0.7, 0.7], seed: [0.3, 0.86, 0.9, 0.12] },
];
/** Celles-ci frôlent l’objectif, hors foyer. */
const CLOSE: readonly (Flake & { shape: number })[] = [
  { shape: 0, place: [0.98, 0.12, 0.34, 0.72], seed: [0.3, 0.2, 0.55, 0.32] },
  { shape: 2, place: [1.04, 0.62, 0.34, 0.8], seed: [0.3, 0.65, 0.15, 0.7] },
  { shape: 0, place: [-1, 0.86, 0.4, 0.66], seed: [0.22, 0.7, 0.2, 0.62] },
  { shape: 2, place: [-1.04, 0.36, 0.4, 0.74], seed: [0.22, 0.35, 0.6, 0.41] },
];

function instanced(source: THREE.BufferGeometry, flakes: readonly Flake[]): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(source.getIndex());
  for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
  geometry.setAttribute("aPlace", new THREE.InstancedBufferAttribute(new Float32Array(flakes.flatMap((f) => f.place)), 4));
  geometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(flakes.flatMap((f) => f.seed)), 4));
  geometry.instanceCount = flakes.length;
  return geometry;
}

/** L’olivade : la récolte. Une pluie lente de feuilles d’or, et l’olive qui la traverse. */
export function createOlivadeSet(kit: Kit): StageSet {
  const { gold, light } = kit;
  const random = seeded(1937);
  const lean = light ? 0.5 : 0.66;
  const group = new THREE.Group();
  const ambience: Ambience = {
    top: new THREE.Color(0, 0, 0),
    bottom: new THREE.Color(0, 0, 0),
    glow: new THREE.Color(0.0078, 0.0056, 0.0036),
    exposure: 1,
  };
  const weather = createWeather(ambience);
  const geometries: THREE.BufferGeometry[] = [];

  const add = (source: THREE.BufferGeometry, flakes: readonly Flake[], material: THREE.Material, order = 0) => {
    const geometry = instanced(source, flakes);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    group.add(mesh);
    geometries.push(geometry);
  };

  // --- plan net : celui de l’olive
  const leafGold = fallingLeaf(gold.make({ color: 0xffffff, vertexColors: true, roughness: 0.3, relief: 0.45 }), weather);
  const rain = sow({ count: light ? 38 : 56, depth: [0.75, 1.35], size: light ? [0.5, 1] : [0.4, 0.85], hollow: 0.7 }, lean, random);
  for (let shape = 0; shape < 7; shape++) {
    const flakes = [...rain.filter((_, i) => i % 7 === shape), ...GRAND.filter((flake) => flake.shape === shape)];
    add(leafLowPoly(shape, light ? MODEST : SHARP), flakes, leafGold);
  }
  const oliveGold = fallingOlive(gold.make({ roughness: 0.28, relief: 0.4 }), weather);
  add(smallOlive(light ? 16 : 24), sow({ count: light ? 12 : 16, depth: [0.8, 1.8], size: [0.3, 0.55], hollow: 0.7 }, lean, random), oliveGold);

  // --- lointain
  const farGold = fallingBlur(gold.make({ roughness: 0.34, relief: 0, repeat: 0.02 }), weather, 0.032, 0.2);
  for (const shape of [1, 3]) {
    add(leafSoft(shape, 10, 10), sow({ count: light ? 45 : 75, depth: [1.5, 3.2], size: [0.18, 0.4], hollow: 0.8 }, lean, random), farGold, 1);
  }
  const speck = new THREE.PlaneGeometry(2, 2);
  const glints = createGlints(weather);
  add(speck, sow({ count: light ? 500 : 1300, depth: [1, 3.8], size: [0.02, 0.08], hollow: 0.85, tail: 2 }, lean, random), glints, 2);

  // --- l’olive : son aura et son sillage
  const wake = createWake(weather);
  add(speck, sow({ count: light ? 140 : 280, depth: [1, 1], size: [0.022, 0.034], hollow: 1 }, 0.5, random), wake, 3);
  const aura = createHalo(weather);
  const halo = new THREE.Mesh(speck, aura);
  halo.frustumCulled = false;
  group.add(halo);
  geometries.push(speck);

  // --- tout contre l’objectif
  const nearGold = fallingBlur(gold.make({ roughness: 0.42, relief: 0, repeat: 0.1 }), weather, 0.12, 0.25);
  for (const shape of [0, 2]) add(leafSoft(shape), CLOSE.filter((flake) => flake.shape === shape), nearGold, 4);

  let time = 0;
  return {
    group,
    ambience,
    update(p, frame) {
      time = frame.time;
      weather.uTime.value = time;
      weather.uP.value = p;
      weather.uRush.value = clamp(frame.velocity, -3, 3);
      weather.uPointer.value.set(frame.pointer.x, frame.pointer.y);
      // le texte se lit au centre gauche en paysage, dans la moitié basse en portrait ; avant et après, il défile avec la page
      const wide = smoothstep(frame.aspect, 0.7, 1.4);
      const slide = Math.max(0, 1 - p / 0.2) - Math.max(0, (p - 0.8) / 0.2);
      weather.uCalm.value.set(-0.5 * wide, lerp(-0.5, 0.04, wide) - slide, lerp(1.05, 0.54, wide), lerp(0.5, 0.46, wide));
      weather.uDensity.value = light ? 1 : clamp(frame.aspect / 1.5, 0.6, 1);
      weather.uSide.value = ASIDE / (HALF_VIEW * Math.max(frame.aspect, 0.89));
      olivePosition(p, weather.uOlive.value);
    },
    camera(p, out) {
      out.position.set(Math.sin((p - 0.5) * 2) * 0.35, 2.5 - p, 13);
      out.target.set(0, 0, 0);
    },
    olive(p, out) {
      olivePosition(p, out.position);
      // elle roule à mesure qu’elle tombe : de côté en entrant, elle nous montre ses deux points dès que le texte est là,
      // puis se détourne ; un peu plus en arrière, la jointure de sa feuille d’or leur dessinerait un sourire
      const facing = -0.25 + 0.3 * Math.sin(time * 0.24);
      const turned = p < 0.5 ? smootherstep(p, 0, 0.21) : 1 - smootherstep(p, 0.74, 1);
      out.rotation.set(0.12 + (1.6 - out.position.y) * 0.2, lerp(p < 0.5 ? 1.9 : -2.2, facing, turned), 0);
      out.scale = 1 + 0.4 * reading(p);
    },
    dispose() {
      [glints, wake, aura].forEach((m) => m.dispose());
      geometries.forEach((g) => g.dispose());
    },
  };
}

/** 0 aux deux bouts du décor, 1 pendant la lecture. */
function reading(p: number) {
  return smootherstep(p, 0, 0.28) * (1 - smootherstep(p, 0.72, 1));
}

/** Trajectoire de l’olive : elle entre vite, semble flotter à droite du centre pendant la lecture, puis repart. */
function olivePosition(p: number, out: THREE.Vector3) {
  const drift = lerp(1.6, -0.4, (p - 0.25) / 0.5);
  const enter = 1 - clamp(p / 0.27, 0, 1);
  const leave = clamp((p - 0.73) / 0.27, 0, 1);
  return out.set(ASIDE * reading(p), drift + 4.4 * enter * enter - 5.6 * leave * leave, 0);
}
