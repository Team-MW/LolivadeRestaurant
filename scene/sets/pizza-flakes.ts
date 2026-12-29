import * as THREE from "three";
import type { Kit } from "../types";
import { lightForFood, type Studio } from "./pizza-light";
import { seeded } from "./pizza-recipe";

const VERTEX_PARS = /* glsl */ `
attribute vec4 aFlight; // direction, portée, hauteur, départ
attribute vec4 aFlake;  // axe et vitesse de rotation, taille
uniform float uProgress;
`;

const VERTEX_SHAPE = /* glsl */ `
float age = clamp((uProgress - aFlight.w) / .115, 0., 1.);
float reach = .22 + aFlight.y * age * (2. - age);
vec3 centre = vec3(cos(aFlight.x) * reach, .05 + aFlight.z * 4. * age * (1. - age), sin(aFlight.x) * reach);
float size = aFlake.w * smoothstep(.0, .12, age) * (1. - smoothstep(.86, 1., age));

float turn = length(aFlake.xyz) * age;
vec3 axis = normalize(aFlake.xyz);
vec3 swung = position * cos(turn) + cross(axis, position) * sin(turn) + axis * dot(axis, position) * (1. - cos(turn));
vec3 objectNormal = normal * cos(turn) + cross(axis, normal) * sin(turn) + axis * dot(axis, normal) * (1. - cos(turn));
`;

/** Un lambeau de feuille d’or, déchiré et un peu gondolé. */
function flakeGeometry(random: () => number) {
  const geometry = new THREE.CircleGeometry(1, 7);
  const p = geometry.getAttribute("position");
  for (let i = 1; i < p.count - 1; i++) {
    const r = 0.6 + random() * 0.5;
    p.setXYZ(i, p.getX(i) * r, p.getY(i) * r * 0.75, (random() - 0.5) * 0.5);
  }
  p.setXYZ(p.count - 1, p.getX(1), p.getY(1), p.getZ(1));
  geometry.computeVertexNormals();
  return geometry;
}

export interface Flakes {
  mesh: THREE.Mesh;
  update(p: number): void;
  dispose(): void;
}

/**
 * Les éclats d’or soulevés par l’impact : ils jaillissent en couronne, retombent sur la pâte et s’y fondent.
 * Leur vol ne dépend que de l’avancement : en remontant la page, ils rentrent sous l’olive.
 */
export function createFlakes(kit: Kit, studio: Studio, progress: { value: number }, landing: number): Flakes {
  const { gold, light } = kit;
  const random = seeded(77);
  const count = light ? 40 : 84;
  const flight = new Float32Array(count * 4), flake = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const force = random();
    flight.set([random() * Math.PI * 2, 0.45 + force * 1.45, 0.18 + (1 - force) * random() * 1.1, landing + random() * 0.012], i * 4);
    const axis = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize().multiplyScalar(5 + random() * 9);
    flake.set([...axis.toArray(), 0.02 + 0.06 * random() ** 2.2], i * 4);
  }

  const torn = flakeGeometry(random);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(torn.index);
  for (const name of ["position", "normal", "uv"]) geometry.setAttribute(name, torn.getAttribute(name));
  geometry.setAttribute("aFlight", new THREE.InstancedBufferAttribute(flight, 4));
  geometry.setAttribute("aFlake", new THREE.InstancedBufferAttribute(flake, 4));
  geometry.instanceCount = count;

  const material = gold.make({ alloy: "clair", roughness: 0.2, relief: 0.2, side: THREE.DoubleSide });
  // une lueur propre : à contre-jour, un éclat noir passerait pour de la poussière
  material.emissive.set(0x8a6328);
  const base = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    shader.uniforms.uProgress = progress;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <beginnormal_vertex>", VERTEX_SHAPE)
      .replace("#include <begin_vertex>", "vec3 transformed = centre + swung * size;");
  };
  lightForFood(material, studio);
  material.customProgramCacheKey = () => "pizza-flakes";

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    update: (p) => {
      mesh.visible = p > landing && p < landing + 0.13;
    },
    dispose: () => geometry.dispose(),
  };
}
