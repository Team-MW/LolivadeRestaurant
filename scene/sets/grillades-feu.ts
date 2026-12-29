import * as THREE from "three";
import { NOISE_GLSL } from "../glsl";
import type { Kit } from "../types";
import type { EmberLight } from "./grillades-lumiere";
import { INCANDESCENCE_GLSL } from "./grillades-lumiere";
import { seeded, TAU } from "./grillades-outils";

const ADDITIVE = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;

/* Trois lueurs dans le même appel de dessin : 0 flamme, 1 voile de chaleur, 2 éclat au passage de l’olive. */
const FLAME_VERTEX = /* glsl */ `
attribute vec4 aBase; // pied, puis nature
attribute vec4 aShape; // demi-largeur, hauteur, graine, force
uniform vec3 uBurstAt[2];
uniform vec2 uAlong;
varying vec2 vP;
varying vec4 vShape;
varying float vKind;
void main(){
  vP = vec2(uv.x * 2. - 1., uv.y);
  vShape = aShape;
  vKind = aBase.w;
  vec3 foot = vKind > 1.5 ? uBurstAt[1] - vec3(0., aShape.y * .5, 0.) : aBase.xyz;
  // une flamme se dresse dans l’intervalle entre deux barreaux, sans jamais les couper ; le reste fait face
  vec3 right = vKind < .5 ? mat3(modelMatrix) * vec3(-uAlong.x, 0., -uAlong.y) : normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]));
  vec3 p = (modelMatrix * vec4(foot, 1.)).xyz + right * vP.x * aShape.x + vec3(0., vP.y * aShape.y, 0.);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;

const FLAME_FRAGMENT = /* glsl */ `
varying vec2 vP;
varying vec4 vShape;
varying float vKind;
uniform float uTime, uHeat, uFlash;
${NOISE_GLSL}
${INCANDESCENCE_GLSL}
// Une langue de feu est une nappe : son bord brûle, son cœur est presque vide.
float tongue(float x, float y, float s, float t, float girth){
  if (y >= 1.) return 0.;
  float lean = (vnoise(vec3(y * 1.3 - t, s, t * .2)) - .5) * 1.3 * y;
  lean += (vnoise(vec3(y * 3.8 - t * 2.1, s + 5., t * .3)) - .5) * .42 * smoothstep(0., .5, y);
  float w = girth * smoothstep(-.10, .26, y) * pow(1. - y, .72) + .004;
  float d = abs(x - lean) / w;
  return (1. - smoothstep(.80, 1., d)) * (.17 + .83 * pow(min(d, 1.), 2.4)) * smoothstep(.004, .05, w);
}
void main(){
  vec3 light;
  float x = vP.x, y = clamp(vP.y, 0., 1.);
  if (vKind < .5) {
    float s = vShape.z * 37., t = uTime * (.55 + .25 * vShape.z) + s;
    // elle naît, s’étire et retombe
    float life = smoothstep(.26, .58, vnoise(vec3(t * .42, s * 1.7, 3.)));
    y /= .40 + .60 * life;
    float f = tongue(x, y, s, t, .46) + .9 * tongue(x + .20, y * 1.3, s + 11., t * 1.13, .32) + .8 * tongue(x - .24, y * 1.6, s + 23., t * .9, .28);
    f *= smoothstep(0., .35, 1.02 - y - .5 * vnoise(vec3(x * 2.2 + s, y * 2.6 - t * 1.7, t * .4)));
    f *= smoothstep(0., .12, y) * life;
    // jamais rouge : même ténue, une flamme de bois reste orangée
    light = mix(vec3(1.25, .27, .022), vec3(2.2, .92, .14), smoothstep(.2, 1.3, f * (1.2 - y))) * min(f, 1.3) * vShape.w * uHeat;
  } else if (vKind < 1.5) {
    float n = fbm(vec3(x * 2.6, y * 1.3 - uTime * .20, uTime * .05));
    light = vec3(1., .30, .045) * smoothstep(.40, .78, n) * smoothstep(0., .3, y) * pow(1. - y, 1.4) * pow(max(1. - x * x, 0.), 2.) * vShape.w * uHeat;
  } else {
    float r = length(vec2(x, y * 2. - 1.));
    light = vec3(3.4, 1.05, .10) * pow(max(1. - r, 0.), 3.) * uFlash;
  }
  gl_FragColor = vec4(light, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SPARK_VERTEX = /* glsl */ `
attribute vec3 aOrigin;
attribute vec4 aSeed;
attribute float aKind; // 0 : filet continu, 1 : pose de la viande, 2 : passage de l’olive, 3 : ce qui crépite ensuite
varying float vHeat, vAcross, vTail, vPower;
uniform float uTime, uRate;
uniform vec3 uBurst;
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
vec3 burst(float age, float cycle, vec3 at){
  float a = aSeed.x * 6.2831853 + cycle * 2.4, open = .25 + 1.7 * aSeed.w;
  vec3 v = vec3(cos(a) * open, 2.2 + 5.6 * pow(aSeed.y, 1.6), sin(a) * open);
  float brake = (1. - exp(-age * 1.4)) / 1.4;
  vec3 p = at + aOrigin * .22 + v * brake - vec3(0., .5 * age * age, 0.);
  p.x += sin(age * 3.1 + a * 5. + uTime * .5) * .07 * age;
  p.z += cos(age * 2.7 + a * 3. + uTime * .4) * .07 * age;
  return p;
}
vec3 place(float age, float cycle){
  return aKind < .5 ? drift(age, cycle) : burst(age, cycle, uBurstAt[aKind < 1.5 ? 0 : 1]);
}
void main(){
  float along = position.x, side = position.y;
  float life = mix(1.5, 4.6, aSeed.z * aSeed.z), clock = uTime / life + aSeed.w * 7.;
  if (aKind > 2.5) {
    // au fil du temps : la gerbe ne se fige pas quand le visiteur s’arrête
    life = .9 + 1.1 * aSeed.z;
    clock = uTime / life + aSeed.w * 7.;
  }
  float phase = fract(clock), cycle = floor(clock), shown = step(aSeed.x, aKind > .5 ? uBurst.z : uRate);
  if (aKind > .5 && aKind < 2.5) {
    life = 1.1 + 1.4 * sqrt(aSeed.z);
    phase = (aKind < 1.5 ? uBurst.x : uBurst.y) * 2.5 / life;
    cycle = 0.;
    shown = step(.0001, phase) * step(phase, 1.);
  }
  float age = phase * life;
  float trail = mix(.05, .20, aSeed.y * aSeed.y) * (aKind > .5 ? .8 : 1.);
  vec3 p = place(max(age - along * trail, 0.), cycle);
  vec3 q = place(max(age - along * trail, 0.) + .02, cycle);
  vec4 vp = modelViewMatrix * vec4(p, 1.), vq = modelViewMatrix * vec4(q, 1.);
  vec2 dir = vq.xy - vp.xy;
  dir = length(dir) > 1e-5 ? normalize(dir) : vec2(0., 1.);
  // plus fine qu’un pixel, elle scintillerait : on l’élargit et on baisse son éclat d’autant
  float size = mix(.0045, .0125, pow(aSeed.z, 4.)) * (aKind > .5 ? 1.9 : 1.);
  float drawn = max(size, uPixel * -vp.z);
  vp.xy += vec2(-dir.y, dir.x) * side * drawn * shown;
  vHeat = (1. - smoothstep(.15, 1., phase)) * smoothstep(0., .06, phase) * shown;
  // scintillement de la braise qui tourne sur elle-même
  vHeat *= .72 + .28 * sin(uTime * (9. + 9. * aSeed.y) + aSeed.x * 60.);
  vPower = min(size / drawn, 1.);
  vAcross = side;
  vTail = along;
  gl_Position = projectionMatrix * vp;
}`;

const SPARK_FRAGMENT = /* glsl */ `
varying float vHeat, vAcross, vTail, vPower;
${INCANDESCENCE_GLSL}
void main(){
  // fuseau : la tête brûle, la traîne rougeoie en s’effilant
  float width = smoothstep(-.02, .30, vTail) * pow(max(1. - vTail, 0.), .8);
  float body = max(0., 1. - abs(vAcross) / max(width, .001));
  float heat = (.40 + .62 * vHeat) * (1. - .45 * vTail);
  gl_FragColor = vec4(incandescence(heat) * body * (1. - .7 * vTail) * smoothstep(0., .25, vHeat) * vPower * 2.8, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface FireOptions {
  bed: THREE.Vector4;
  /** Direction des barreaux et écart entre eux. */
  along: THREE.Vector2;
  step: number;
  /** Un point du plan est-il sous la viande ? Ni flamme ni étincelle n’en sort. */
  covered: (x: number, z: number) => number;
}

/** Flammes et étincelles, en deux appels de dessin. */
export class Fire {
  readonly group = new THREE.Group();
  /** Part des étincelles du filet continu actuellement en vol. */
  readonly rate = { value: 0.4 };
  /** Avancement des deux gerbes (pose de la viande, passage de l’olive), puis part des étincelles qui crépitent encore. */
  readonly burst = { value: new THREE.Vector3() };
  readonly burstAt = { value: [new THREE.Vector3(), new THREE.Vector3()] };
  /** Éclat qui baigne l’olive quand elle traverse les braises. */
  readonly flash = { value: 0 };
  /** Demi-largeur d’un pixel à un mètre de la caméra. */
  readonly pixel = { value: 0.0006 };
  private readonly disposables: { dispose(): void }[] = [];

  constructor(kit: Kit, light: EmberLight, { bed, along, step, covered }: FireOptions) {
    const { uTime, uHeat } = light.uniforms;
    const random = seeded(9);

    // --- flammes, à des places choisies : à droite, où le gril est nu, et au ras de la viande.
    // `gap` : numéro de l’intervalle compté depuis le centre ; `slide` : position le long des barreaux
    const flames: [gap: number, slide: number, width: number, height: number, force: number][] = [
      [1.5, -1.15, 1, 2.3, 1.1],
      [2.5, -0.35, 0.85, 1.7, 0.95],
      [1.5, 1.2, 0.8, 1.35, 0.7],
      [-2.5, -0.2, 1, 2.6, 1],
      [-0.5, -1.45, 1, 2.8, 1],
      [0.5, -1.5, 0.9, 2.4, 0.9],
    ];
    const glows = flames.map(([gap, slide, width, height, force]) => {
      const d = gap * step;
      return { base: [along.y * d + along.x * slide, bed.y - 0.08, -along.x * d + along.y * slide, 0], shape: [width, height, random(), force] };
    });
    glows.push({ base: [0.35, bed.y - 0.08, -0.4, 1], shape: [1.9, 2.1, 0, 0.32] }, { base: [0, 0, 0, 2], shape: [0.95, 1.9, 0, 1] });
    const flame = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    flame.index = quad.index;
    flame.setAttribute("position", quad.getAttribute("position"));
    flame.setAttribute("uv", quad.getAttribute("uv"));
    flame.setAttribute("aBase", new THREE.InstancedBufferAttribute(new Float32Array(glows.flatMap((g) => g.base)), 4));
    flame.setAttribute("aShape", new THREE.InstancedBufferAttribute(new Float32Array(glows.flatMap((g) => g.shape)), 4));
    flame.instanceCount = glows.length;
    const flameMaterial = new THREE.ShaderMaterial({
      ...ADDITIVE,
      uniforms: { uTime, uHeat, uFlash: this.flash, uBurstAt: this.burstAt, uAlong: { value: along } },
      side: THREE.DoubleSide,
      vertexShader: FLAME_VERTEX,
      fragmentShader: FLAME_FRAGMENT,
    });

    // --- étincelles : un ruban de quelques segments qui épouse la trajectoire
    const SEGMENTS = 5;
    const strip: number[] = [], index: number[] = [];
    for (let i = 0; i <= SEGMENTS; i++) strip.push(i / SEGMENTS, -1, 0, i / SEGMENTS, 1, 0);
    for (let i = 0; i < SEGMENTS; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    const counts = kit.light ? [90, 40, 105, 45] : [190, 90, 270, 110];
    const kinds = counts.flatMap((count, kind) => new Array<number>(count).fill(kind));
    const total = kinds.length;
    const origin = new Float32Array(total * 3), seed = new Float32Array(total * 4);
    for (let i = 0; i < total; i++) {
      const a = random() * TAU, r = Math.sqrt(random()) * bed.w * 0.92;
      let x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (kinds[i] === 0) {
        for (let tries = 0; tries < 12 && covered(x, z) > 0.1; tries++) {
          const b = random() * TAU, q = Math.sqrt(random()) * bed.w * 0.95;
          x = Math.cos(b) * q;
          z = Math.sin(b) * q;
        }
      }
      origin.set(kinds[i] === 0 ? [bed.x + x, bed.y + 0.05, bed.z + z] : [x, 0, z], i * 3);
      seed.set([random(), random(), random(), random()], i * 4);
    }
    const spark = new THREE.InstancedBufferGeometry();
    spark.setIndex(index);
    spark.setAttribute("position", new THREE.Float32BufferAttribute(strip, 3));
    spark.setAttribute("aOrigin", new THREE.InstancedBufferAttribute(origin, 3));
    spark.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 4));
    spark.setAttribute("aKind", new THREE.InstancedBufferAttribute(new Float32Array(kinds), 1));
    spark.instanceCount = total;
    const sparkMaterial = new THREE.ShaderMaterial({
      ...ADDITIVE,
      side: THREE.DoubleSide,
      uniforms: { uTime, uRate: this.rate, uBurst: this.burst, uBurstAt: this.burstAt, uPixel: this.pixel },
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
