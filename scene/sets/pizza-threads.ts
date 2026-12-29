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
 * Un fil tendu entre deux parts : il s’affine en s’étirant, casse au milieu,
 * puis chaque moitié se rétracte en goutte. `position` = (angle autour, avancée le long du fil).
 */
const VERTEX_SHAPE = /* glsl */ `
vec3 from = (uSlices[int(aThread.x)] * vec4(aAnchorA, 1.)).xyz;
vec3 to = (uSlices[int(aThread.y)] * vec4(aAnchorB, 1.)).xyz;
vec3 span = to - from;
float gap = length(span);
float snap = smoothstep(aThread.w, aThread.w * 1.35, gap);
float t = position.y;
float half1 = min(t, 1. - t) * 2.;                 // 0 à l’attache, 1 au milieu
float kept = mix(1., .16 + .10 * aThread.z * 40., snap);
float reach = half1 * kept * .5;                    // chemin parcouru depuis son attache
float s = t < .5 ? reach : 1. - reach;
float sag = gap * .10 + snap * .05;

vec3 dir = span / max(gap, 1e-4);
vec3 across = normalize(cross(dir, vec3(0., 1., 0.)) + vec3(1e-5, 0., 0.));
vec3 centre = from + span * s;
centre.y -= sag * 4. * s * (1. - s) + snap * half1 * half1 * .09;
vec3 along = normalize(span - vec3(0., sag * 4. * (1. - 2. * s) , 0.));
vec3 side = normalize(cross(along, across));

// évasé aux attaches, fin au milieu ; une perle se forme au bout quand il casse
float stretched = 1. / (1. + gap * 3.2);
float flare = exp(-reach * gap / .045) * 1.9;
float bead = snap * smoothstep(.62, .92, half1) * 1.1;
float radius = aThread.z * (stretched + flare + bead) * smoothstep(.0, .05, gap);
radius *= mix(1., sqrt(max(0., 1. - pow(half1, 14.))), snap);
vec3 around = across * cos(position.x) + side * sin(position.x);
vec3 objectNormal = around;
`;

export interface Threads {
  mesh: THREE.Mesh;
  /** À appeler quand les parts bougent. */
  dispose(): void;
}

/** Les fils de mozzarella : un seul appel de dessin, étiré par les matrices des parts. */
export function createThreads(kit: Kit, studio: Studio, matrices: THREE.Matrix4[]): Threads {
  const { gold, light } = kit;
  const rings = light ? 16 : 30;
  const sides = light ? 5 : 7;
  const random = seeded(17);

  // là où la roulette a traversé du fromage, un fil relie les deux parts
  const anchors: number[] = [], ends: number[] = [], data: number[] = [];
  for (let edge = 0; edge < SLICES; edge++) {
    const angle = edge * WEDGE;
    let next = 0.62;
    while (next < 1.8) {
      const r = next;
      const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
      if (cheeseField(x, z) > POOL_EDGE + 0.12) {
        const y = cheeseHeight(x, z) + 0.012;
        const drift = r + (random() - 0.5) * 0.14;
        anchors.push(x, y, z);
        ends.push(Math.cos(angle) * drift, y, Math.sin(angle) * drift);
        data.push((edge + SLICES - 1) % SLICES, edge, 0.012 + random() ** 2 * 0.02, 0.26 + random() * 0.42);
      }
      next += (light ? 0.24 : 0.15) + random() * 0.12;
    }
  }

  const geometry = new THREE.InstancedBufferGeometry();
  const position: number[] = [], index: number[] = [], uv: number[] = [];
  for (let i = 0; i <= rings; i++) {
    for (let k = 0; k <= sides; k++) {
      position.push((k / sides) * Math.PI * 2, i / rings, 0);
      uv.push((k / sides) * 0.1, (i / rings) * 0.6);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * (sides + 1) + k, b = a + sides + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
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
