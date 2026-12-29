import * as THREE from "three";

const VERT = /* glsl */ `
attribute vec4 aSeed;
uniform vec3 uEye;
uniform float uTime, uFall, uPixel;
varying vec2 vP;
varying float vLight;
const vec3 BOX = vec3(17., 12., 13.);
void main(){
  float k = aSeed.w;
  vec3 c = uEye + vec3(0., 0., -7.5);
  vec3 p = aSeed.xyz * BOX;
  p += vec3(sin(uTime * .11 + k * 40.) * .6, -uTime * (.05 + .12 * k), cos(uTime * .09 + k * 70.) * .6);
  p = mod(p - c, BOX) - .5 * BOX + c;
  vec4 mv = viewMatrix * vec4(p, 1.);
  float dist = max(-mv.z, .01);

  // la boîte suit la caméra : on fond les bords pour que rien n’apparaisse d’un coup
  vec3 q = abs(p - c) / (.5 * BOX);
  float fade = smoothstep(1., .72, max(q.x, max(q.y, q.z))) * smoothstep(1.2, 3.4, dist);
  float glint = .18 + pow(.5 + .5 * sin(uTime * (.7 + 2.4 * fract(k * 17.3)) + k * 160.), 8.);

  // un grain tout proche ne devient pas une pastille
  float size = min(mix(.005, .021, pow(fract(k * 31.7), 4.)), dist * .0024);
  float seen = max(size, dist * uPixel * .9);
  float trail = min(abs(uFall) * .022, 1.4) * (.4 + .6 * fract(k * 7.1));
  vLight = fade * glint * min(1., (size * size) / (seen * seen)) * mix(1., .30, clamp(trail * 2., 0., 1.));
  vP = position.xy * 2.;
  mv.xy += position.xy * 2. * vec2(seen, seen + trail);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
varying vec2 vP;
varying float vLight;
uniform float uAmount;
void main(){
  float d = dot(vP, vP);
  if (d > 1.) discard;
  gl_FragColor = vec4(vec3(1., .74, .36) * vLight * uAmount * (1. - d) * (1. - d) * 3.2, 1.);
}`;

/** Poussière d’or en suspension autour de la caméra ; elle s’étire en traits quand on tombe. */
export class Dust {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor(count: number, random: () => number) {
    const geometry = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geometry.index = quad.index;
    geometry.setAttribute("position", quad.getAttribute("position"));
    geometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, random), 4));
    geometry.instanceCount = count;
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      uniforms: { uEye: { value: new THREE.Vector3() }, uTime: { value: 0 }, uFall: { value: 0 }, uPixel: { value: 0.001 }, uAmount: { value: 1 } },
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }

  /** `fall` : vitesse verticale de la caméra (unités/s) ; `pixel` : taille d’un pixel à un mètre. */
  update(eye: THREE.Vector3, time: number, fall: number, pixel: number, amount: number) {
    const u = this.mesh.material.uniforms;
    u.uEye.value.copy(eye);
    u.uTime.value = time;
    u.uFall.value = fall;
    u.uPixel.value = pixel;
    u.uAmount.value = amount;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
