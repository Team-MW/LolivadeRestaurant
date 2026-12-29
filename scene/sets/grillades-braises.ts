import * as THREE from "three";
import type { Kit } from "../types";
import type { EmberLight } from "./grillades-lumiere";
import { INCANDESCENCE_GLSL } from "./grillades-lumiere";
import { NOISE_GLSL } from "../glsl";
import { noise, seeded, TAU } from "./grillades-outils";

/** Morceau de charbon : un polyèdre aux arêtes cassées. Les normales viennent de la forme, pas du maillage. */
function lumpGeometry(seed: number, detail: number) {
  const random = seeded(seed);
  const planes = Array.from({ length: 13 }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / 13;
    const a = i * 2.39996 + random() * 0.9;
    const r = Math.sqrt(1 - y * y);
    return { n: new THREE.Vector3(Math.cos(a) * r, y + (random() - 0.5) * 0.4, Math.sin(a) * r).normalize(), h: 0.62 + random() * 0.36 };
  });
  const HARD = 15;
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  const edge = new Float32Array(position.count);
  const d = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    d.fromBufferAttribute(position, i).normalize();
    n.set(0, 0, 0);
    let sum = 0, best = 0, total = 0;
    for (const plane of planes) {
      const w = Math.max(d.dot(plane.n), 0) / plane.h;
      const power = w ** (HARD - 1);
      sum += power * w;
      total += power;
      best = Math.max(best, power);
      n.addScaledVector(plane.n, power / plane.h);
    }
    const r = sum ** (-1 / HARD) * (1 + 0.05 * noise(d.x * 3, d.y * 3, d.z * 3 + seed));
    n.normalize();
    edge[i] = 1 - best / total;
    position.setXYZ(i, d.x * r, d.y * r, d.z * r);
    normal.setXYZ(i, n.x, n.y, n.z);
    uv.setXY(i, d.x * r + d.y * r * 0.35, d.z * r + d.y * r * 0.6);
  }
  geometry.setAttribute("aEdge", new THREE.BufferAttribute(edge, 1));
  geometry.setAttribute("aOcc", new THREE.BufferAttribute(new Float32Array(position.count * 2).fill(1), 2));
  return geometry;
}

const LUMP_VERTEX_PARS = /* glsl */ `
attribute float aEdge;
attribute vec4 aLump; // graine, chaleur, taille, hauteur du sommet du lit
varying vec4 vLump;
varying float vEdge;
uniform vec4 uOlive;`;

const LUMP_VERTEX = /* glsl */ `
vLump = aLump;
vEdge = aEdge;
{
  // les braises s’écartent au passage de l’olive, puis se referment
  vec3 center = instanceMatrix[3].xyz;
  vec2 away = center.xz - uOlive.xz;
  float near = exp(-pow((center.y - uOlive.y) * 1.25, 2.)) * (1. - smoothstep(.2, 1.25, length(away)));
  setPos.xz += normalize(away + vec2(.001, .002)) * near * .52;
  setPos.y += near * .10 * (aLump.x - .3);
}`;

const LUMP_PARS = /* glsl */ `
varying vec4 vLump;
varying float vEdge;
// distances aux deux cellules les plus proches : leur écart dessine les fissures
vec2 cells(vec3 p){
  vec3 i = floor(p), f = fract(p);
  float a = 8., b = 8.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = g - f + vec3(hash13(i + g), hash13(i + g + 31.7), hash13(i + g + 71.3));
    float d = dot(o, o);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return sqrt(vec2(a, b));
}`;

const LUMP_SURFACE = /* glsl */ `
vec3 lp = vLocal * vLump.z * 4.2 + vLump.x * 23.;
// au bord du lit, le feu s’éteint : les derniers morceaux se perdent dans la nuit
float shore = 1. - smoothstep(.58, 1.02, length(vSet.xz - uBed.xz) / uBed.w);
float ash = fbm(lp * 2.1);
float fine = fbm(lp * 6.3 + 9.);
// les fissures ne courent pas partout : elles s’ouvrent là où la croûte a cédé
float yield = smoothstep(.40, .62, fbm(lp * .9 + 40.)), crack = 0.;
if (yield > 0.) {
  vec2 cell = cells(lp + (ash - .5) * 1.5);
  crack = (1. - smoothstep(.0, .05 + .07 * yield, cell.y - cell.x + (fine - .5) * .06)) * yield;
}
float worn = smoothstep(.30, .60, vEdge + (fine - .5) * .5);
// cendre dorée sur les arêtes, charbon noir ailleurs
diffuseColor.rgb = mix(vec3(.010, .007, .006), vec3(.34, .20, .075), worn * .55 + smoothstep(.52, .78, ash) * .22) * (.16 + .84 * shore);
roughnessFactor = mix(.62, .38, worn);`;

const LUMP_EMISSION = /* glsl */ `
{
  vec3 up = setDirection(normal);
  // respiration lente : chaque zone du lit a son souffle
  float breath = .5 + .5 * sin(uTime * (.30 + .35 * vLump.x) + vLump.x * 40. + vnoise(vec3(vSet.xz * 1.3, uTime * .13)) * 6.);
  // la chaleur vient d’en dessous et des voisins ; la face exposée à l’air se couvre de cendre
  float deep = 1. - smoothstep(-.30, .02, vSet.y - vLump.w);
  float open = 1. - smoothstep(-.55, .60, up.y);
  float glow = deep * .58 + open * .72;
  // là où l’olive passe, l’air ravive les fissures et le dessous ; la croûte, elle, reste sombre
  float stirred = exp(-pow((vSet.y - uOlive.y) * .8, 2.)) * (1. - smoothstep(.25, 1.35, length(vSet.xz - uOlive.xz)));
  glow *= .35 + 1.15 * smoothstep(.30 + .10 * stirred, .70, mix(fine, ash, .5 + .35 * stirred) * 1.1);
  float t = vLump.y * (.24 + .76 * max(shore, stirred)) * (.62 + .38 * breath) * (glow + crack * (.62 + .5 * stirred));
  t += stirred * .28 * open;
  t = min(t, .98) * (.62 + .38 * uHeat);
  totalEmissiveRadiance += incandescence(t) * (.35 + .65 * uHeat + stirred * .8) * (1. - .45 * worn);
}`;

export interface EmberOptions {
  /** Centre x, hauteur, centre z, rayon : le même vecteur que celui de la lumière. */
  bed: THREE.Vector4;
}

/** Le lit de braises : des morceaux de charbon serrés au centre, épars et éteints au bord. */
export class Embers {
  readonly group = new THREE.Group();
  private readonly glow: THREE.ShaderMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];

  constructor(kit: Kit, light: EmberLight, { bed }: EmberOptions) {
    const random = seeded(29);
    const material = light.lit(kit.gold.make({ color: 0x2c1d14, roughness: 0.42, relief: 0.6, repeat: 0.9 }), {
      name: "charbon",
      panel: 0.5,
      vertexPars: LUMP_VERTEX_PARS,
      vertexMain: LUMP_VERTEX,
      pars: LUMP_PARS,
      surface: LUMP_SURFACE,
      emission: LUMP_EMISSION,
    });

    const count = kit.light ? 84 : 150;
    const variants = 3;
    const lumps: { matrix: THREE.Matrix4; data: number[] }[][] = Array.from({ length: variants }, () => []);
    const euler = new THREE.Euler(), quaternion = new THREE.Quaternion();
    for (let i = 0; i < count; i++) {
      const f = Math.sqrt((i + 0.5) / count) * 1.03;
      const a = i * 2.39996 + (random() - 0.5) * 0.7;
      const r = bed.w * f * (1 + (random() - 0.5) * 0.09);
      const mound = 0.26 * Math.max(0, 1 - f * f);
      const size = (kit.light ? 1.3 : 1) * THREE.MathUtils.lerp(0.25, 0.15, f ** 3) * (0.7 + random() * 0.65);
      const top = bed.y + mound;
      const position = new THREE.Vector3(bed.x + Math.cos(a) * r, top - size * 0.75 - random() * 0.12, bed.z + Math.sin(a) * r);
      quaternion.setFromEuler(euler.set(random() * TAU, random() * TAU, random() * TAU));
      const scale = new THREE.Vector3(1.15 + random() * 0.35, 0.72 + random() * 0.2, 0.85 + random() * 0.2).multiplyScalar(size);
      const heat = THREE.MathUtils.clamp(1.08 - f ** 3 * 0.95 + (random() - 0.5) * 0.35, 0.1, 1.1);
      lumps[i % variants].push({ matrix: new THREE.Matrix4().compose(position, quaternion, scale), data: [random(), heat, size, top] });
    }
    lumps.forEach((list, v) => {
      // les morceaux proches d’abord, et tous après la viande et le gril : rien de ce qui est caché n’est calculé
      list.sort((a, b) => b.matrix.elements[14] - a.matrix.elements[14]);
      const geometry = lumpGeometry(11 + v * 17, kit.light ? 2 : 3);
      geometry.setAttribute("aLump", new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => l.data)), 4));
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((l, i) => mesh.setMatrixAt(i, l.matrix));
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      this.geometries.push(geometry);
      this.group.add(mesh);
    });

    // la chaleur qui sourd entre les morceaux
    const { uTime, uHeat, uOlive } = light.uniforms;
    this.glow = new THREE.ShaderMaterial({
      uniforms: { uTime, uHeat, uOlive },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vP; varying vec3 vL; void main(){ vP = uv * 2. - 1.; vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP;
        varying vec3 vL;
        uniform float uTime, uHeat;
        uniform vec4 uOlive;
        ${NOISE_GLSL}
        ${INCANDESCENCE_GLSL}
        void main(){
          float r = length(vP);
          float n = fbm(vec3(vL.xz * 1.8, uTime * .10));
          float t = (1. - smoothstep(.20, .82, r + (n - .5) * .45)) * (.30 + .75 * n);
          float hole = exp(-pow((vL.y - uOlive.y) * 1.2, 2.)) * (1. - smoothstep(.25, .8, distance(vL.xz, uOlive.xz)));
          gl_FragColor = vec4(incandescence(t) * uHeat * .55 * (1. - hole), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const disc = new THREE.PlaneGeometry(bed.w * 2, bed.w * 2).rotateX(-Math.PI / 2).translate(bed.x, bed.y - 0.24, bed.z);
    this.geometries.push(disc);
    this.group.add(new THREE.Mesh(disc, this.glow));
  }

  dispose() {
    this.geometries.forEach((g) => g.dispose());
    this.glow.dispose();
    this.group.children.forEach((c) => c instanceof THREE.InstancedMesh && c.dispose());
  }
}
