import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { NOISE_GLSL } from "../glsl";
import {
  createOlive,
  LEAVES,
  leafGeometry,
  OLIVE_POSITION,
  stalkGeometry,
  stemGeometry,
} from "../geometry";
import type { GildUniform } from "../gold";
import { applyRelief, createRelief } from "../relief";
import { WORD_PATHS } from "@/components/logo-paths";
import type { Frame, Kit } from "../types";
import { Guests } from "./sign-guests";

export const FLOOR_Y = -0.1;
const LETTER_DEPTH = 0.16;
const FLOOR_DEPTH = 64;

const MIRROR_SHADER = {
  name: "BlackOil",
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uTime: { value: 0 },
    uDrop: { value: new THREE.Vector4(0, 0, -10, 0) },
    uStrength: { value: 1 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUvP;
    varying vec3 vWorld;
    void main(){
      vUvP = textureMatrix * vec4(position, 1.);
      vWorld = (modelMatrix * vec4(position, 1.)).xyz;
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uStrength;
    uniform vec4 uDrop; // x, z, instant, amplitude
    varying vec4 vUvP;
    varying vec3 vWorld;
    ${NOISE_GLSL}
    vec2 ripple(vec2 p){
      float age = uTime - uDrop.z;
      if (age < 0. || age > 7.) return vec2(0.);
      vec2 d = p - uDrop.xy;
      float r = length(d);
      float front = age * 2.1;
      float env = exp(-pow((r - front) * .9, 2.)) + .45 * exp(-pow((r - front * .62) * 1.4, 2.));
      return (d / max(r, .001)) * sin(r * 7.5 - age * 14.) * env * exp(-age * .62) * uDrop.w;
    }
    void main(){
      vec2 p = vWorld.xz;
      float t = uTime * .22;
      vec2 n = vec2(
        sin(p.y * 1.9 + sin(p.x * .9 + t) * 1.6 + t * 2.) * .0030 + sin(p.y * 4.7 - t * 3.1 + p.x * .7) * .0011,
        sin(p.y * 1.3 + p.x * .4 - t * 1.7) * .0026);
      n += ripple(p) * .035;
      vec4 uv = vUvP;
      float depth = clamp((vWorld.z + .4) / 5., 0., 1.);
      vec3 c = vec3(0.);
      float wsum = 0.;
      float jitter = hash12(gl_FragCoord.xy + fract(uTime) * 61.) - .5;
      for (int i = -7; i <= 7; i++) {
        float k = (float(i) + jitter) / 7.;
        float w = exp(-k * k * 2.2);
        vec4 q = uv;
        q.xy += (n + vec2(k * .0018, k * .020 * (.05 + depth * 2.4))) * q.w;
        c += min(texture2DProj(tDiffuse, q).rgb, vec3(3.)) * w;
        wsum += w;
      }
      c /= wsum;
      float fade = exp(-max(vWorld.z + .1, 0.) * .42);
      vec3 base = vec3(.0030, .0036, .0085);
      gl_FragColor = vec4(base + c * .62 * fade * uStrength, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/** La même surface vue d’en dessous, quand la caméra plonge à la suite de l’olive. */
const UNDER_SHADER = {
  side: THREE.BackSide,
  transparent: true,
  depthWrite: false,
  vertexShader: `varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform vec4 uDrop;
    varying vec3 vWorld;
    void main(){
      float age = max(uTime - uDrop.z, 0.);
      float r = length(vWorld.xz - uDrop.xy);
      float rings = exp(-pow((r - age * 2.1) * 2.4, 2.)) + .6 * exp(-pow((r - age * 1.3) * 3., 2.)) + .35 * exp(-pow((r - age * .7) * 4., 2.));
      float still = .5 + .5 * sin(vWorld.z * 3.1 + sin(vWorld.x * 1.7 + uTime * .5) * 1.4 + uTime * .8);
      vec3 c = vec3(.005, .0062, .0150) * (1. + still * .5) + vec3(1., .70, .32) * rings * exp(-age * .55) * uDrop.w * .55;
      gl_FragColor = vec4(c, .55 * smoothstep(26., 8., length(vWorld.xz)));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export class SignSet {
  readonly group = new THREE.Group();
  /** Dorure de la branche et du mot : ensemble à l’ouverture, séparément au final. */
  readonly gild: GildUniform = { value: 0 };
  readonly gildWord: GildUniform = { value: 0 };
  /** L’olive : la scène principale la détache pour la faire tomber. */
  readonly olive: THREE.Group;
  readonly oliveSocket = new THREE.Group();

  /** Une olive par convive, pour la réservation. */
  readonly guests: Guests;

  private readonly branch = new THREE.Group();
  private readonly word = new THREE.Group();
  private readonly leaves: { pivot: THREE.Group; phase: number; rest: THREE.Euler; flex: number }[] = [];
  /** Le panneau de verre laqué : bleu nuit presque noir, avec les reflets de la rue. */
  private readonly wallMaterial = new THREE.ShaderMaterial({
    uniforms: { uLamp: { value: new THREE.Vector2() }, uShift: { value: new THREE.Vector2() }, uGlow: { value: 1 } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      varying vec3 vW;
      uniform vec2 uLamp, uShift;
      uniform float uGlow;
      ${NOISE_GLSL}
      float pane(vec2 p, vec2 c, vec2 s, float soft){ vec2 d = abs(p - c) - s; return (1. - smoothstep(0., soft, d.x)) * (1. - smoothstep(0., soft, d.y)); }
      void main(){
        vec2 p = vW.xy;
        vec3 c = mix(vec3(.0035, .0042, .0105), vec3(.0090, .0115, .0260), smoothstep(-1., 9., p.y));
        float d = length((p - uLamp) * vec2(.8, 1.));
        c += vec3(.95, .68, .36) * exp(-d * d * .10) * .021 * uGlow;
        // reflets de vitrine, inclinés, qui glissent à l’opposé du regard
        vec2 q = p + uShift; q.x += q.y * .22;
        float r = pane(q, vec2(-8.6, 4.6), vec2(.9, 3.4), 1.6) * .8 + pane(q, vec2(-6.2, 4.6), vec2(.28, 3.4), .8) * .5 + pane(q, vec2(9.4, 5.2), vec2(1.5, 2.8), 2.2) * .55;
        c += vec3(.30, .40, .72) * r * .016;
        c *= .92 + .16 * fbm(vec3(p * .7, 1.));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  private readonly mirror: Reflector;
  private readonly under: THREE.Mesh;
  private readonly wall: THREE.Mesh;
  private readonly disposables: { dispose(): void }[] = [];
  private swing = { angle: 0, speed: 0 };

  constructor(kit: Kit) {
    const { gold, light, renderer } = kit;
    const gilded = gold.makeGilded(this.gild, { from: -5, to: 5, roughness: 0.3, relief: 0.5, repeat: 0.34 });
    const letterGold = gold.makeGilded(this.gildWord, { from: -5, to: 5, roughness: 0.3, relief: 0.42, repeat: 0.27 });
    const dark = gold.matte(0x05060c);

    // --- mot
    const relief = createRelief(renderer, WORD_PATHS, LETTER_DEPTH, light ? 1280 : 2560);
    applyRelief(letterGold, relief);
    relief.geometries.forEach((geometry) => {
      this.word.add(new THREE.Mesh(geometry, letterGold));
      this.disposables.push(geometry);
    });
    this.disposables.push(relief);

    // --- branche
    const stem = stemGeometry();
    const stalk = stalkGeometry();
    this.disposables.push(stem, stalk);
    this.branch.add(new THREE.Mesh(stem, gilded), new THREE.Mesh(stalk, gilded));
    const tilt = [0.16, -0.12, 0.14, -0.1, 0.1, -0.16, 0.12];
    LEAVES.forEach((leaf, i) => {
      const { geometry, pivot } = leafGeometry(leaf, { steps: light ? 28 : 44, bend: (i % 2 ? -1 : 1) * 0.1 });
      const mesh = new THREE.Mesh(geometry, gilded);
      const holder = new THREE.Group();
      holder.position.set(pivot.x, pivot.y, 0.02 * (i % 3));
      holder.rotation.set(tilt[i] * 0.6, tilt[(i + 3) % 7], 0);
      holder.add(mesh);
      this.branch.add(holder);
      this.leaves.push({ pivot: holder, phase: i * 1.7, rest: holder.rotation.clone(), flex: 0.7 + (i % 3) * 0.25 });
      this.disposables.push(geometry);
    });

    // --- olive, suspendue à son pédoncule ; elle est déjà en or quand la dorure commence
    const { group } = createOlive(gold.make({ roughness: 0.3, relief: 0.5, repeat: 0.34 }), dark);
    this.olive = group;
    this.oliveSocket.position.set(OLIVE_POSITION.x - 0.13, OLIVE_POSITION.y + 0.32, 0.1);
    group.position.set(0.13, -0.32, 0);
    this.oliveSocket.add(group);
    this.branch.add(this.oliveSocket);

    this.guests = new Guests(gilded, dark);
    this.branch.add(this.guests.group);

    this.group.add(this.word, this.branch);

    // --- mur laqué et sol d’huile noire
    this.wall = new THREE.Mesh(new THREE.PlaneGeometry(90, 50), this.wallMaterial);
    this.disposables.push(this.wallMaterial);
    this.wall.position.set(0, 25 + FLOOR_Y, -0.55);
    this.group.add(this.wall);

    const floor = new THREE.PlaneGeometry(120, FLOOR_DEPTH);
    this.mirror = new Reflector(floor, {
      textureWidth: light ? 512 : 1280,
      textureHeight: light ? 512 : 800,
      clipBias: 0.002,
      multisample: light ? 0 : 4,
      shader: MIRROR_SHADER,
    });
    this.mirror.rotation.x = -Math.PI / 2;
    this.mirror.position.set(0, FLOOR_Y, FLOOR_DEPTH / 2 - 0.6);
    const uniforms = (this.mirror.material as THREE.ShaderMaterial).uniforms;
    const underside = new THREE.ShaderMaterial({ ...UNDER_SHADER, uniforms: { uTime: uniforms.uTime, uDrop: uniforms.uDrop } });
    this.under = new THREE.Mesh(floor, underside);
    this.under.rotation.copy(this.mirror.rotation);
    this.under.position.copy(this.mirror.position);
    this.under.visible = false;
    this.group.add(this.mirror, this.under);
    this.disposables.push(floor, underside, this.wall.geometry);
  }

  /** Composition : le logo exact en paysage, une branche plus ample et redressée en portrait. */
  layout(aspect: number) {
    const { clamp, lerp } = THREE.MathUtils;
    const portrait = clamp((1.15 - aspect) / 0.6, 0, 1);
    this.branch.scale.setScalar(lerp(1, 2.12, portrait));
    this.branch.rotation.z = lerp(0, 0.5, portrait);
    this.branch.position.set(lerp(0, 1.5, portrait), lerp(0, 0.15, portrait), 0);
    this.branch.updateWorldMatrix(true, true);
    return portrait;
  }

  /** Les volumes à dorer, pour y poser les feuilles d’or. */
  get surfaces(): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    [this.word, this.branch].forEach((g) => g.traverseVisible((o) => o instanceof THREE.Mesh && meshes.push(o)));
    return meshes;
  }

  /** Éclaboussure : ondes dans le reflet, à la position (x, z) du sol. */
  drop(x: number, z: number, time: number, amplitude = 1) {
    const u = (this.mirror.material as THREE.ShaderMaterial).uniforms;
    (u.uDrop.value as THREE.Vector4).set(x, z, time, amplitude);
  }

  /** Sous la surface, le miroir laisse place à son envers. */
  underside(below: boolean) {
    this.mirror.visible = !below;
    this.under.visible = below;
  }

  nudge(force: number) {
    this.swing.speed += force;
  }

  /** Inclinaison de la branche par rapport au logo, en radians. */
  get tilt() {
    return this.branch.rotation.z;
  }

  /** Remet tout au calme. */
  rest() {
    this.swing.angle = this.swing.speed = 0;
    this.drop(0, 0, -10, 0);
    this.guests.set(1, true);
  }

  update(frame: Frame) {
    const { time, dt, pointer, velocity } = frame;
    (this.mirror.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
    this.wallMaterial.uniforms.uLamp.value.set(pointer.x * 4.5, 2.4 + pointer.y * 2);
    this.wallMaterial.uniforms.uShift.value.set(pointer.x * 1.8, pointer.y * 0.8);
    const wind = pointer.x * 0.05 + THREE.MathUtils.clamp(velocity, -2, 2) * 0.06;
    for (const leaf of this.leaves) {
      const breath = Math.sin(time * 0.9 + leaf.phase) * 0.022 + Math.sin(time * 1.7 + leaf.phase * 2.1) * 0.01;
      leaf.pivot.rotation.z = leaf.rest.z + (breath + wind * 0.35) * leaf.flex;
      leaf.pivot.rotation.x = leaf.rest.x + (Math.sin(time * 0.7 + leaf.phase) * 0.05 + pointer.y * 0.06) * leaf.flex;
      leaf.pivot.rotation.y = leaf.rest.y + (Math.cos(time * 0.6 + leaf.phase) * 0.05 + pointer.x * 0.08) * leaf.flex;
    }
    // pendule amorti
    const step = Math.min(dt, 1 / 30);
    this.swing.speed += (-this.swing.angle * 22 - this.swing.speed * 1.4 + wind * 2.2 + Math.sin(time * 0.8) * 0.25) * step;
    this.swing.angle += this.swing.speed * step;
    this.oliveSocket.rotation.z = this.swing.angle;
    this.guests.update(time, step, wind);
  }

  dispose() {
    this.guests.dispose();
    this.mirror.dispose();
    this.disposables.forEach((d) => d.dispose());
  }
}
