import * as THREE from "three";
import type { Ambience, Kit, StageSet } from "../types";
import { createGlints, createHalo, createWake, createWeather, fallingBlur, fallingLeaf, fallingOlive } from "./olivade-chute";
import { leafLowPoly, leafSoft, MODEST, SHARP, smallOlive } from "./olivade-feuilles";

const DISTANCE = 13;
const HEIGHT = 2;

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
  /** Creux au centre : 1 = répartition égale, plus petit = tout vers les bords. */
  hollow: number;
}

/** Générateur à graine : la même pluie à chaque visite. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sow({ count, depth, size, hollow }: Layer, random: () => number): Flake[] {
  const between = ([a, b]: readonly [number, number], t: number) => a + (b - a) * t;
  return Array.from({ length: count }, (_, i) => {
    const s = ((i + random()) / count) * 2 - 1;
    return {
      place: [Math.sign(s) * Math.abs(s) ** hollow * 1.1, random(), between(depth, random()), between(size, random())],
      seed: [random(), random(), random(), random()],
    };
  });
}

/**
 * Les feuilles qu’on voit de près sont posées à la main, comme on compose une image : elles longent les bords du cadre
 * et se relaient de haut en bas. Du même côté, même allure : elles ne se rattrapent jamais.
 */
const GRAND: readonly (Flake & { shape: number })[] = [
  { shape: 2, place: [0.72, 0.06, 0.7, 0.86], seed: [0.42, 0.31, 0.62, 0.35] },
  { shape: 0, place: [0.93, 0.4, 0.66, 0.8], seed: [0.42, 0.77, 0.12, 0.74] },
  { shape: 5, place: [0.8, 0.73, 0.74, 0.95], seed: [0.42, 0.12, 0.8, 0.22] },
  { shape: 1, place: [-0.88, 0.24, 0.72, 0.84], seed: [0.3, 0.55, 0.7, 0.81] },
  { shape: 6, place: [-0.76, 0.58, 0.68, 0.88], seed: [0.3, 0.05, 0.2, 0.44] },
  { shape: 3, place: [-0.95, 0.9, 0.7, 0.9], seed: [0.3, 0.86, 0.9, 0.12] },
];
/** Celles-ci frôlent l’objectif, hors foyer. */
const CLOSE: readonly (Flake & { shape: number })[] = [
  { shape: 0, place: [0.98, 0.12, 0.34, 0.72], seed: [0.3, 0.2, 0.55, 0.32] },
  { shape: 2, place: [1.04, 0.62, 0.34, 0.8], seed: [0.3, 0.65, 0.15, 0.7] },
  { shape: 2, place: [0.84, 0.4, 0.52, 0.6], seed: [0.6, 0.9, 0.4, 0.2] },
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
  const group = new THREE.Group();
  const ambience: Ambience = {
    top: new THREE.Color(0.006, 0.008, 0.02),
    bottom: new THREE.Color(0.002, 0.002, 0.006),
    glow: new THREE.Color(0.01, 0.009, 0.012),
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
  for (let shape = 0; shape < 7; shape++) {
    const rain = sow({ count: light ? 4 : 7, depth: [0.75, 1.35], size: [0.4, 0.85], hollow: 0.62 }, random);
    add(leafLowPoly(shape, light ? MODEST : SHARP), [...rain, ...GRAND.filter((flake) => flake.shape === shape)], leafGold);
  }
  const oliveGold = fallingOlive(gold.make({ roughness: 0.28, relief: 0.4 }), weather);
  add(smallOlive(light ? 16 : 24), sow({ count: light ? 12 : 16, depth: [0.8, 1.8], size: [0.3, 0.55], hollow: 0.55 }, random), oliveGold);

  // --- lointain
  const farGold = fallingBlur(gold.make({ roughness: 0.32, relief: 0, repeat: 0.02 }), weather, 0.045);
  for (const shape of [1, 3]) {
    add(leafSoft(shape, 8, 8), sow({ count: light ? 45 : 75, depth: [1.5, 3.2], size: [0.18, 0.4], hollow: 0.8 }, random), farGold, 1);
  }
  const speck = new THREE.PlaneGeometry(2, 2);
  const glints = createGlints(weather);
  add(speck, sow({ count: light ? 500 : 1300, depth: [1, 3.8], size: [0.022, 0.07], hollow: 0.85 }, random), glints, 2);

  // --- l’olive : son aura et son sillage
  const wake = createWake(weather);
  add(speck, sow({ count: light ? 140 : 280, depth: [1, 1], size: [0.022, 0.034], hollow: 1 }, random), wake, 3);
  const aura = createHalo();
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), aura);
  halo.scale.setScalar(3);
  group.add(halo);
  geometries.push(speck, halo.geometry);

  // --- tout contre l’objectif
  const nearGold = fallingBlur(gold.make({ roughness: 0.5, relief: 0, repeat: 0.02 }), weather, 0.16);
  for (const shape of [0, 2]) add(leafSoft(shape), CLOSE.filter((flake) => flake.shape === shape), nearGold, 4);

  let time = 0;
  return {
    group,
    ambience,
    update(p, frame) {
      time = frame.time;
      weather.uTime.value = time;
      weather.uP.value = p;
      weather.uRush.value = THREE.MathUtils.clamp(frame.velocity, -3, 3);
      weather.uPointer.value.set(frame.pointer.x, frame.pointer.y);
      // même recul que la scène en portrait
      weather.uLens.value.set(DISTANCE * Math.max(1, 1 / (frame.aspect * 1.12)), HEIGHT / DISTANCE);
      // le texte se lit au centre gauche en paysage, dans la moitié basse en portrait
      const wide = THREE.MathUtils.smoothstep(frame.aspect, 0.7, 1.4);
      weather.uCalm.value.set(-0.22 * wide, -0.5 * (1 - wide), THREE.MathUtils.lerp(1.05, 0.62, wide), 0.55);
      halo.position.copy(olivePosition(p, weather.uOlive.value)).setZ(-1.5);
    },
    camera(p, out) {
      out.position.set(Math.sin((p - 0.5) * 2) * 0.35, HEIGHT + 0.5 - p, DISTANCE);
      out.target.set(0, 0, 0);
    },
    olive(p, out) {
      olivePosition(p, out.position);
      // elle roule sur elle-même à mesure qu’elle tombe ; ses deux points passent devant nous au milieu de la lecture
      out.rotation.set((0.6 - out.position.y) * 0.5, Math.sin(time * 0.24) * 0.6, 0);
      out.scale = 1;
    },
    dispose() {
      [glints, wake, aura].forEach((m) => m.dispose());
      geometries.forEach((g) => g.dispose());
    },
  };
}

/** Trajectoire de l’olive : elle entre vite, semble flotter à droite du centre pendant la lecture, puis repart. */
function olivePosition(p: number, out: THREE.Vector3) {
  const hold = THREE.MathUtils.smootherstep(p, 0, 0.28) * (1 - THREE.MathUtils.smootherstep(p, 0.72, 1));
  const drift = THREE.MathUtils.lerp(1.6, -0.4, (p - 0.25) / 0.5);
  const enter = 1 - THREE.MathUtils.clamp(p / 0.27, 0, 1);
  const leave = THREE.MathUtils.clamp((p - 0.73) / 0.27, 0, 1);
  return out.set(1.2 * hold, drift + 4.4 * enter * enter - 5.6 * leave * leave, 0);
}
