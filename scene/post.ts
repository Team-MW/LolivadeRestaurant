import * as THREE from "three";

const VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
`;

const DOWN = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tMap;
uniform vec2 uTexel;
uniform float uFirst;
// le lissage des bords extrapole parfois une lumière négative : sans borne, elle ferait un éclair blanc
vec3 tap(vec2 o){ return clamp(texture2D(tMap, vUv + o * uTexel).rgb, vec3(0.), vec3(24.)); }
vec3 karis(vec3 c){ return c / (1. + max(c.r, max(c.g, c.b))); }
void main(){
  vec3 a = tap(vec2(-2,2)), b = tap(vec2(0,2)), c = tap(vec2(2,2));
  vec3 d = tap(vec2(-2,0)), e = tap(vec2(0,0)), f = tap(vec2(2,0));
  vec3 g = tap(vec2(-2,-2)), h = tap(vec2(0,-2)), i = tap(vec2(2,-2));
  vec3 j = tap(vec2(-1,1)), k = tap(vec2(1,1)), l = tap(vec2(-1,-1)), m = tap(vec2(1,-1));
  vec3 s;
  if (uFirst > .5) {
    s = karis((j + k + l + m) * .25) * .5 + karis((a + b + d + e) * .25) * .125 + karis((b + c + e + f) * .25) * .125
      + karis((d + e + g + h) * .25) * .125 + karis((e + f + h + i) * .25) * .125;
    s = s / max(1. - max(s.r, max(s.g, s.b)), .02);
    float lum = max(s.r, max(s.g, s.b));
    s *= smoothstep(1.1, 3.2, lum);
  } else {
    s = (j + k + l + m) * .125 + (a + c + g + i) * .03125 + (b + d + f + h) * .0625 + e * .125;
  }
  gl_FragColor = vec4(s, 1.);
}`;

const UP = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tMap, tBase;
uniform vec2 uTexel;
uniform float uMix;
void main(){
  vec4 o = uTexel.xyxy * vec4(1., 1., -1., 0.) * 1.2;
  vec3 s = texture2D(tMap, vUv - o.xy).rgb + texture2D(tMap, vUv - o.wy).rgb * 2. + texture2D(tMap, vUv - o.zy).rgb
    + texture2D(tMap, vUv + o.zw).rgb * 2. + texture2D(tMap, vUv).rgb * 4. + texture2D(tMap, vUv + o.xw).rgb * 2.
    + texture2D(tMap, vUv + o.zy).rgb + texture2D(tMap, vUv + o.wy).rgb * 2. + texture2D(tMap, vUv + o.xy).rgb;
  gl_FragColor = vec4(texture2D(tBase, vUv).rgb + s / 16. * uMix, 1.);
}`;

const COMPOSITE = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tMap, tBloom;
uniform float uBloom, uExposure, uTime, uVignette, uAspect;
uniform vec4 uShades[2];
uniform float uShadeAmounts[2];
vec3 RRTAndODTFit(vec3 v){ vec3 a = v * (v + .0245786) - .000090537; vec3 b = v * (.983729 * v + .4329510) + .238081; return a / b; }
vec3 aces(vec3 c){
  const mat3 I = mat3(.59719,.07600,.02840, .35458,.90834,.13383, .04823,.01566,.83777);
  const mat3 O = mat3(1.60475,-.10208,-.00327, -.53108,1.10813,-.07276, -.07367,-.00605,1.07602);
  return clamp(O * RRTAndODTFit(I * c * uExposure / .6), 0., 1.);
}
float shade(vec4 zone, float amount){ return amount * smoothstep(1., .3, length((vUv - zone.xy) / zone.zw)); }
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec3 c = max(texture2D(tMap, vUv).rgb, 0.) + texture2D(tBloom, vUv).rgb * uBloom;
  vec2 q = (vUv - .5) * vec2(min(uAspect, 1.4), 1.);
  c *= 1. - uVignette * smoothstep(.35, 1.05, length(q));
  c *= 1. - max(shade(uShades[0], uShadeAmounts[0]), shade(uShades[1], uShadeAmounts[1]));
  c = aces(c);
  c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
  // grain : évite les bandes dans les dégradés sombres, mais s’éteint avec la lumière, sans quoi il griserait le noir
  float n = h12(gl_FragCoord.xy + fract(uTime) * 91.7) + h12(gl_FragCoord.xy * 1.7 + fract(uTime) * 37.3) - 1.;
  c += n * min(vec3(1.6 / 255.) * (1. + 2. * (1. - smoothstep(.0, .5, c.g))), c * 1.5);
  gl_FragColor = vec4(c, 1.);
}`;

/** Rendu HDR, halo optique et étalonnage, en un minimum de passes. */
export class Post {
  exposure = 1;
  bloom = 0.055;
  /** Voiles sombres derrière les textes, un pour celui qui part et un pour celui qui arrive : centre et rayons, en fractions de l’image. */
  readonly shades = [new THREE.Vector4(0.5, 0.5, 1, 1), new THREE.Vector4(0.5, 0.5, 1, 1)] as const;
  readonly shadeAmounts = [0, 0];
  private readonly main: THREE.WebGLRenderTarget;
  private readonly down: THREE.WebGLRenderTarget[] = [];
  private readonly up: THREE.WebGLRenderTarget[] = [];
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly downMat: THREE.ShaderMaterial;
  private readonly upMat: THREE.ShaderMaterial;
  private readonly outMat: THREE.ShaderMaterial;

  constructor(private readonly renderer: THREE.WebGLRenderer, samples: number, private readonly levels: number) {
    const make = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    const target = (extra: THREE.RenderTargetOptions = {}) =>
      new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, colorSpace: THREE.NoColorSpace, ...extra });
    this.main = target({ depthBuffer: true, samples });
    for (let i = 0; i < levels; i++) {
      this.down.push(target());
      if (i < levels - 1) this.up.push(target());
    }
    this.downMat = make({ tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } }, DOWN);
    this.upMat = make({ tMap: { value: null }, tBase: { value: null }, uTexel: { value: new THREE.Vector2() }, uMix: { value: 1 } }, UP);
    this.outMat = make(
      { tMap: { value: null }, tBloom: { value: null }, uBloom: { value: 0 }, uExposure: { value: 1 }, uTime: { value: 0 }, uVignette: { value: 0.35 }, uAspect: { value: 1 }, uShades: { value: this.shades }, uShadeAmounts: { value: this.shadeAmounts } },
      COMPOSITE,
    );
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.outMat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** Là où la scène est dessinée avant étalonnage. */
  get target() {
    return this.main;
  }

  /** Échantillons par pixel pour lisser les bords : la moitié du coût d’une image. */
  get samples() {
    return this.main.samples;
  }

  set samples(count: number) {
    if (count === this.main.samples) return;
    this.main.samples = count;
    this.main.dispose();
  }

  resize(width: number, height: number) {
    this.main.setSize(width, height);
    let w = width, h = height;
    this.down.forEach((t, i) => {
      w = Math.max(2, Math.floor(w / 2));
      h = Math.max(2, Math.floor(h / 2));
      t.setSize(w, h);
      this.up[i]?.setSize(w, h);
    });
    this.outMat.uniforms.uAspect.value = width / height;
  }

  private pass(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, time: number) {
    const { renderer, down, up } = this;
    const autoClear = renderer.autoClear;
    renderer.setRenderTarget(this.main);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.autoClear = false;

    let source: THREE.WebGLRenderTarget = this.main;
    down.forEach((t, i) => {
      const u = this.downMat.uniforms;
      u.tMap.value = source.texture;
      u.uTexel.value.set(1 / source.width, 1 / source.height);
      u.uFirst.value = i === 0 ? 1 : 0;
      this.pass(this.downMat, t);
      source = t;
    });
    for (let i = this.levels - 2; i >= 0; i--) {
      const u = this.upMat.uniforms;
      u.tMap.value = source.texture;
      u.tBase.value = down[i].texture;
      u.uTexel.value.set(1 / source.width, 1 / source.height);
      this.pass(this.upMat, up[i]);
      source = up[i];
    }
    const o = this.outMat.uniforms;
    o.tMap.value = this.main.texture;
    o.tBloom.value = source.texture;
    o.uBloom.value = this.bloom;
    o.uExposure.value = this.exposure;
    o.uTime.value = time;
    this.pass(this.outMat, null);
    renderer.autoClear = autoClear;
  }

  dispose() {
    [this.main, ...this.down, ...this.up].forEach((t) => t.dispose());
    [this.downMat, this.upMat, this.outMat].forEach((m) => m.dispose());
    this.quad.geometry.dispose();
  }
}
