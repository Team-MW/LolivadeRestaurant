import * as THREE from "three";
import type { Kit } from "../types";
import { lightForFood, type Studio } from "./pizza-light";
import { cheeseField, cheeseHeight, POOL_EDGE, seeded, SLICES, WEDGE } from "./pizza-recipe";

const VERTEX_PARS = /* glsl */ `
attribute vec3 aAnchorA, aAnchorB;
attribute vec4 aThread; // part de départ, part d’arrivée, rayon, écart de rupture
uniform mat4 uSlices[${SLICES}];
`;

/**
 * Un demi-fil, de son attache au milieu de l’écart. `position` = (angle autour, avancée 0..1, moitié 0 ou 1).
 * Tendu, il s’affine ; rompu, il se rétracte vers sa part et pend en goutte le long de la tranche.
 */
const VERTEX_SHAPE = /* glsl */ `
vec3 from = (uSlices[int(aThread.x)] * vec4(aAnchorA, 1.)).xyz;
vec3 to = (uSlices[int(aThread.y)] * vec4(aAnchorB, 1.)).xyz;
if (position.z > .5) { vec3 other = from; from = to; to = other; }
float gap = length(to - from);
vec3 toward = (to - from) / max(gap, 1e-4);
float snap = smoothstep(aThread.w, aThread.w * 1.25, gap);
float t = position.y;
float run = t * .5 * min(gap, aThread.w) * mix(1., .5, snap); // longueur de fil depuis l’attache

// tendu, il file droit avec un peu de mou ; rompu, il se couche vers le bas
float bend = max(snap * 15., .01);
float level = exp(-bend * run);
float s = run / max(gap, 1e-4);
float slack = .64 * (1. - snap);
vec3 centre = from + toward * (1. - level) / bend;
centre.y -= run - (1. - level) / bend + slack * gap * s * (1. - s);
vec3 along = normalize(toward * level - vec3(0., 1. - level + slack * (1. - 2. * s), 0.));
vec3 across = normalize(cross(toward, vec3(0., 1., 0.)) + vec3(1e-5, 0., 0.));
vec3 side = cross(along, across);

// évasé dans le fromage, fin au milieu ; une perle au bout quand il a cassé
float radius = aThread.z / (1. + min(gap, aThread.w) * 2.6) + aThread.z * 1.5 * exp(-run / .035);
radius += snap * aThread.z * .7 * smoothstep(.65, .90, t);
radius *= mix(1., sqrt(max(0., 1. - pow(t, 12.))), snap) * smoothstep(.07, .12, gap);
vec3 around = across * cos(position.x) + side * sin(position.x);
vec3 objectNormal = around;
`;

export interface Threads {
  mesh: THREE.Mesh;
  dispose(): void;
}

/** Les fils de mozzarella : un seul appel de dessin, étiré par les matrices des parts. */
export function createThreads(kit: Kit, studio: Studio, matrices: THREE.Matrix4[]): Threads {
  const { gold, light } = kit;
  const rings = light ? 9 : 16;
  const sides = light ? 5 : 7;
  const random = seeded(23);

  // là où la roulette a traversé du fromage, un fil relie les deux parts ; ils vont par petits groupes
  const anchors: number[] = [], ends: number[] = [], data: number[] = [];
  const INSET = 0.035;
  for (let edge = 0; edge < SLICES; edge++) {
    const angle = edge * WEDGE;
    const c = Math.cos(angle), s = Math.sin(angle);
    let r = 0.55 + random() * 0.3;
    while (r < 1.8) {
      if (cheeseField(c * r, s * r) > POOL_EDGE + 0.12) {
        const y = 0.02 + cheeseHeight(c * r, s * r) * 0.75;
        const slide = r + (random() - 0.5) * 0.22;
        anchors.push(c * r + s * INSET, y, s * r - c * INSET);
        ends.push(c * slide - s * INSET, y, s * slide + c * INSET);
        data.push((edge + SLICES - 1) % SLICES, edge, 0.009 + random() ** 2 * 0.017, 0.2 + random() ** 0.7 * 0.36);
      }
      r += random() < 0.45 ? 0.05 + random() * 0.05 : 0.3 + random() * 0.35;
    }
  }

  const geometry = new THREE.InstancedBufferGeometry();
  const position: number[] = [], index: number[] = [], uv: number[] = [];
  for (const half of [0, 1]) {
    const first = position.length / 3;
    for (let i = 0; i <= rings; i++) {
      for (let k = 0; k <= sides; k++) {
        position.push((k / sides) * Math.PI * 2, i / rings, half);
        uv.push((k / sides) * 0.1, (i / rings) * 0.3 + half * 0.4);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let k = 0; k < sides; k++) {
        const a = first + i * (sides + 1) + k, b = a + sides + 1;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("aAnchorA", new THREE.InstancedBufferAttribute(new Float32Array(anchors), 3));
  geometry.setAttribute("aAnchorB", new THREE.InstancedBufferAttribute(new Float32Array(ends), 3));
  geometry.setAttribute("aThread", new THREE.InstancedBufferAttribute(new Float32Array(data), 4));
  geometry.setIndex(index);
  geometry.instanceCount = data.length / 4;

  const material = gold.make({ alloy: "clair", roughness: 0.24, relief: 0.1 });
  const base = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    shader.uniforms.uSlices = { value: matrices };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <beginnormal_vertex>", VERTEX_SHAPE)
      .replace("#include <begin_vertex>", "vec3 transformed = centre + around * radius;");
  };
  lightForFood(material, studio);
  material.customProgramCacheKey = () => "pizza-threads";

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, dispose: () => geometry.dispose() };
}
