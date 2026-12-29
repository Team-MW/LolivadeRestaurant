import * as THREE from "three";
import { NOISE_GLSL } from "../glsl";
import type { Kit } from "../types";
import type { EmberLight } from "./grillades-lumiere";
import { INCANDESCENCE_GLSL } from "./grillades-lumiere";
import { seeded, TAU } from "./grillades-outils";

const ADDITIVE = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;

const FLAME_VERTEX = /* glsl */ `
attribute vec3 aBase;
attribute vec4 aShape; // largeur, hauteur, graine, force
varying vec2 vP;
varying vec4 vShape;
void main(){
  vP = vec2(uv.x * 2. - 1., uv.y);
  vShape = aShape;
  vec3 right = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]));
  vec3 p = (modelMatrix * vec4(aBase, 1.)).xyz + right * vP.x * aShape.x + vec3(0., vP.y * aShape.y, 0.);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;

// Une flamme est un voile : ses bords brillent plus que son cœur, et elle se déchire en montant.
const FLAME_FRAGMENT = /* glsl */ `
varying vec2 vP;
varying vec4 vShape;
uniform float uTime, uHeat;
${NOISE_GLSL}
void main(){
  float s = vShape.z * 37.;
  float t = uTime * (.75 + .35 * vShape.z);
  float y = vP.y;
  float x = vP.x;
  x += (vnoise(vec3(y * 1.5 - t * 1.1, s, t * .25)) - .5) * 1.25 * y;
  x += (vnoise(vec3(x * 2.4, y * 4.2 - t * 2.4, s + 7.)) - .5) * .42 * smoothstep(0., .5, y);
  float w = .50 * pow(y + .015, .38) * pow(max(1. - y, 0.), .95) + .015;
  float d = abs(x) / w;
  float veil = smoothstep(1., .55, d);
  float rim = smoothstep(1.02, .82, d) * smoothstep(.30, .86, d);
  float tongue = vnoise(vec3(x * 3.5 + s, y * 3.1 - t * 2.1, t * .5));
  float body = veil * (.16 + .30 * tongue) + rim * (.55 + .5 * tongue);
  body *= smoothstep(0., .10, y) * (1. - smoothstep(.45, 1., y + (tongue - .5) * .5));
  // chaque flamme naît, danse et s’éteint
  float life = smoothstep(.30, .72, vnoise(vec3(t * .32, s * 1.7, 3.)));
  vec3 c = mix(vec3(2.6, .98, .16), vec3(1.5, .22, .018), smoothstep(.05, .75, y));
  gl_FragColor = vec4(c * body * life * vShape.w * uHeat, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SPARK_VERTEX = /* glsl */ `
attribute vec3 aOrigin;
attribute vec4 aSeed;
attribute float aKind; // 0 : filet continu, 1 : pose de la viande, 2 : passage de l’olive
varying float vHeat;
varying float vAcross;
varying float vTail;
uniform float uTime, uRate;
uniform vec2 uBurst;
uniform vec3 uBurstAt[2];
uniform float uPixel;
${NOISE_GLSL}

// montée freinée par l’air, puis errance : jamais une ligne droite
vec3 drift(float age, float cycle){
  vec3 p = aOrigin;
  p.xz += (hash22(vec2(cycle, aSeed.x * 91.)) - .5) * .5;
  float lift = .9 + 1.9 * aSeed.y;
  p.y += lift * (1. - exp(-age * .85)) / .85 + .16 * age;
  float a = aSeed.w * 6.2831853 + cycle;
  float sway = (.10 + .34 * aSeed.z) * age * .5;
  p.x += sin(age * (1.4 + 1.8 * aSeed.x) + a) * sway + .10 * age * sin(a);
  p.z += cos(age * (1.2 + 1.6 * aSeed.w) + a * 1.7) * sway;
  return p;
}
// gerbe : éjection balistique depuis un point, freinée elle aussi
vec3 burst(float age, vec3 at){
  float a = aSeed.x * 6.2831853, open = .25 + 1.35 * aSeed.w;
  vec3 v = vec3(cos(a) * open, 1.6 + 3.6 * aSeed.y * aSeed.y, sin(a) * open);
  float brake = (1. - exp(-age * 1.5)) / 1.5;
  vec3 p = at + aOrigin * .22 + v * brake - vec3(0., .55 * age * age, 0.);
  p.x += sin(age * 3.1 + a * 5. + uTime * .5) * .07 * age;
  p.z += cos(age * 2.7 + a * 3. + uTime * .4) * .07 * age;
  return p;
}
vec3 place(float age, float cycle){
  return aKind < .5 ? drift(age, cycle) : burst(age, uBurstAt[aKind < 1.5 ? 0 : 1]);
}
void main(){
  float along = position.x, side = position.y;
  float life = mix(1.5, 4.6, aSeed.z * aSeed.z), clock = uTime / life + aSeed.w * 7.;
  float phase = fract(clock), cycle = floor(clock), shown = step(aSeed.x, uRate);
  if (aKind > .5) {
    life = 1.0 + 1.5 * aSeed.z;
    phase = (aKind < 1.5 ? uBurst.x : uBurst.y) * 2.5 / life;
    cycle = 0.;
    shown = step(.0001, phase) * step(phase, 1.);
  }
  float age = phase * life;
  float trail = mix(.05, .16, aSeed.y) * (aKind > .5 ? .7 : 1.);
  vec3 p = place(max(age - along * trail, 0.), cycle);
  vec3 q = place(max(age - along * trail, 0.) + .02, cycle);
  vec4 vp = modelViewMatrix * vec4(p, 1.), vq = modelViewMatrix * vec4(q, 1.);
  vec2 dir = vq.xy - vp.xy;
  dir = length(dir) > 1e-5 ? normalize(dir) : vec2(0., 1.);
  float size = mix(.007, .019, pow(aSeed.z, 3.)) * (1. - .55 * along);
  size = max(size, uPixel * -vp.z * .75);
  vp.xy += vec2(-dir.y, dir.x) * side * size * shown;
  vHeat = (1. - smoothstep(.15, 1., phase)) * smoothstep(0., .06, phase) * shown;
  // scintillement de la braise qui tourne sur elle-même
  vHeat *= .72 + .28 * sin(uTime * (9. + 9. * aSeed.y) + aSeed.x * 60.);
  vAcross = side;
  vTail = along;
  gl_Position = projectionMatrix * vp;
}`;

const SPARK_FRAGMENT = /* glsl */ `
varying float vHeat;
varying float vAcross;
varying float vTail;
${INCANDESCENCE_GLSL}
void main(){
  float body = (1. - vAcross * vAcross) * (1. - vTail) * (1. - vTail);
  gl_FragColor = vec4(incandescence(.30 + .75 * vHeat) * body * smoothstep(0., .25, vHeat) * 1.7, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface FireOptions {
  bed: THREE.Vector4;
  /** Un point du plan est-il sous la viande ? Ni flamme ni étincelle n’en sort. */
  covered: (x: number, z: number) => number;
}

/** Flammes et étincelles, en deux appels de dessin. */
export class Fire {
  readonly group = new THREE.Group();
  /** Part des étincelles du filet continu actuellement en vol. */
  readonly rate = { value: 0.4 };
  /** Avancement des deux gerbes : pose de la viande, passage de l’olive (0 : pas encore, 1 : retombée). */
  readonly burst = { value: new THREE.Vector2() };
  readonly burstAt = { value: [new THREE.Vector3(), new THREE.Vector3()] };
  private readonly disposables: { dispose(): void }[] = [];

  constructor(kit: Kit, light: EmberLight, { bed, covered }: FireOptions) {
    const { uTime, uHeat } = light.uniforms;
    const random = seeded(9);

    // --- flammes, à des places choisies : derrière la viande pour en détacher le contour, puis devant à droite
    const flames: [x: number, z: number, width: number, height: number, force: number][] = [
      [-1.75, -0.95, 0.75, 1.9, 0.8],
      [-0.55, -1.45, 0.8, 2.3, 0.75],
      [0.75, -1.35, 0.7, 2.0, 0.7],
      [1.55, 0.05, 0.6, 1.5, 0.6],
      [0.95, 1.15, 0.6, 1.2, 0.5],
      [-0.6, 1.65, 0.65, 1.0, 0.45],
    ];
    const flame = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    flame.index = quad.index;
    flame.setAttribute("position", quad.getAttribute("position"));
    flame.setAttribute("uv", quad.getAttribute("uv"));
    flame.setAttribute("aBase", new THREE.InstancedBufferAttribute(new Float32Array(flames.flatMap(([x, z]) => [x, bed.y - 0.05, z])), 3));
    flame.setAttribute("aShape", new THREE.InstancedBufferAttribute(new Float32Array(flames.flatMap(([, , w, h, f]) => [w, h, random(), f])), 4));
    flame.instanceCount = flames.length;
    const flameMaterial = new THREE.ShaderMaterial({ ...ADDITIVE, uniforms: { uTime, uHeat }, vertexShader: FLAME_VERTEX, fragmentShader: FLAME_FRAGMENT });

    // --- étincelles : un ruban de quelques segments qui épouse la trajectoire
    const SEGMENTS = 5;
    const strip: number[] = [], index: number[] = [];
    for (let i = 0; i <= SEGMENTS; i++) strip.push(i / SEGMENTS, -1, 0, i / SEGMENTS, 1, 0);
    for (let i = 0; i < SEGMENTS; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    const [steady, puff, shower] = kit.light ? [70, 30, 70] : [130, 60, 150];
    const total = steady + puff + shower;
    const origin = new Float32Array(total * 3), seed = new Float32Array(total * 4), kind = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      const a = random() * TAU, r = Math.sqrt(random()) * bed.w * 0.92;
      let x = Math.cos(a) * r, z = Math.sin(a) * r;
      kind[i] = i < steady ? 0 : i < steady + puff ? 1 : 2;
      if (kind[i] === 0) {
        for (let tries = 0; tries < 12 && covered(x, z) > 0.1; tries++) {
          const b = random() * TAU, q = Math.sqrt(random()) * bed.w * 0.95;
          x = Math.cos(b) * q;
          z = Math.sin(b) * q;
        }
      }
      origin.set(kind[i] === 0 ? [bed.x + x, bed.y + 0.05, bed.z + z] : [x, 0, z], i * 3);
      seed.set([random(), random(), random(), random()], i * 4);
    }
    const spark = new THREE.InstancedBufferGeometry();
    spark.setIndex(index);
    spark.setAttribute("position", new THREE.Float32BufferAttribute(strip, 3));
    spark.setAttribute("aOrigin", new THREE.InstancedBufferAttribute(origin, 3));
    spark.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 4));
    spark.setAttribute("aKind", new THREE.InstancedBufferAttribute(kind, 1));
    spark.instanceCount = total;
    const sparkMaterial = new THREE.ShaderMaterial({
      ...ADDITIVE,
      side: THREE.DoubleSide,
      uniforms: { uTime, uRate: this.rate, uBurst: this.burst, uBurstAt: this.burstAt, uPixel: { value: 0.0006 } },
      vertexShader: SPARK_VERTEX,
      fragmentShader: SPARK_FRAGMENT,
    });

    for (const [geometry, material] of [[flame, flameMaterial], [spark, sparkMaterial]] as const) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.disposables.push(geometry, material);
    }
    this.disposables.push(quad);
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
  }
}
