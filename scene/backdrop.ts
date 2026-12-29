import * as THREE from "three";
import type { Ambience } from "./types";

/** Fond plein écran : bleu nuit laqué, avec une lueur qui change d’un décor à l’autre. */
export class Backdrop {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor() {
    const material = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color() },
        uBottom: { value: new THREE.Color() },
        uGlow: { value: new THREE.Color() },
        uCenter: { value: new THREE.Vector2(0, 0) },
        uAspect: { value: 1 },
      },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 1., 1.); }`,
      fragmentShader: `
        varying vec2 vP;
        uniform vec3 uTop, uBottom, uGlow;
        uniform vec2 uCenter;
        uniform float uAspect;
        void main(){
          vec3 c = mix(uBottom, uTop, smoothstep(-1.1, 1.1, vP.y));
          vec2 d = (vP - uCenter) * vec2(uAspect, 1.);
          c += uGlow * exp(-dot(d, d) * 1.5);
          gl_FragColor = vec4(c, 1.);
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
  }

  /** Fond entre deux ambiances. */
  blend(a: Ambience, b: Ambience, t: number, center: { x: number; y: number }, aspect: number) {
    const u = this.mesh.material.uniforms;
    u.uTop.value.lerpColors(a.top, b.top, t);
    u.uBottom.value.lerpColors(a.bottom, b.bottom, t);
    u.uGlow.value.lerpColors(a.glow, b.glow, t);
    u.uCenter.value.set(center.x, center.y);
    u.uAspect.value = aspect;
    return THREE.MathUtils.lerp(a.exposure, b.exposure, t);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
