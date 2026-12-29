import * as THREE from "three";
import { TILE_NOISE_GLSL } from "./glsl";

export interface FoilTextures {
  normal: THREE.Texture;
  /** R : ton, G : rugosité. */
  surface: THREE.Texture;
  dispose(): void;
}

const VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
`;

/**
 * Feuille d’or battue : des carrés posés bord à bord (les vrais font 8 cm),
 * des plis fins et un léger martelage. Cuit une seule fois sur le GPU au démarrage.
 */
const FOIL_GLSL = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uMode;
${TILE_NOISE_GLSL}
const float GRID = 3.;

vec2 cellRand(vec2 c){ c = mod(c, GRID); return fract(sin(vec2(dot(c, vec2(12.9898, 78.233)), dot(c, vec2(39.346, 11.135)))) * 43758.5453); }

// hauteur, puis identité du carré
float relief(vec2 uv, out float tone, out float seam){
  vec2 warp = vec2(tfbm(uv * 6., 6.), tfbm(uv * 6. + 3., 6.));
  vec2 g = uv * GRID + warp * .035;
  vec2 cell = floor(g), f = fract(g);
  vec2 r = cellRand(cell);
  tone = r.x;
  vec2 d = min(f, 1. - f);
  float edge = min(d.x, d.y);
  seam = 1. - smoothstep(.0, .012, edge);

  // plis : crêtes d’un bruit déformé, orientées différemment dans chaque carré
  float a = r.y * 6.2831853;
  mat2 rot = mat2(cos(a), -sin(a), sin(a), cos(a));
  vec2 q = uv * 10. + warp * 2.2;
  float ridges = 1. - abs(tnoise(q + r * 0., 10.) * 2.6);
  ridges = pow(clamp(ridges, 0., 1.), 7.);
  float fine = tfbm(uv * 26. + warp * 1.5, 26.);
  float wide = tfbm(uv * 4., 4.);
  float h = wide * .24 + ridges * .010 + fine * .024;
  h -= seam * .003;
  // chaque carré est très légèrement incliné : c’est ce qui fait « vibrer » une dorure
  h += dot(rot * (f - .5), vec2(.022, .0));
  return h;
}

void main(){
  float t, s, t2, s2;
  float e = 1. / 1024.;
  float h = relief(vUv, t, s);
  if (uMode < .5) {
    float hx = relief(vUv + vec2(e, 0.), t2, s2) - relief(vUv - vec2(e, 0.), t2, s2);
    float hy = relief(vUv + vec2(0., e), t2, s2) - relief(vUv - vec2(0., e), t2, s2);
    vec3 n = normalize(vec3(-hx, -hy, 2. * e * 14.));
    gl_FragColor = vec4(n * .5 + .5, 1.);
  } else {
    float grain = tfbm(vUv * 40., 40.);
    float tone = .90 + .10 * t + grain * .08 - s * .16;
    float rough = .74 + (t - .5) * .34 + grain * .5 + s * .25;
    gl_FragColor = vec4(tone, clamp(rough, .2, 1.4) / 1.4, 0., 1.);
  }
}
`;

export function bakeFoil(renderer: THREE.WebGLRenderer, size = 1024): FoilTextures {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FOIL_GLSL,
    uniforms: { uMode: { value: 0 } },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);

  const previous = renderer.getRenderTarget();
  const previousTone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;

  const bake = (mode: number) => {
    const target = new THREE.WebGLRenderTarget(size, size, {
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
      depthBuffer: false,
      colorSpace: THREE.NoColorSpace,
    });
    target.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    material.uniforms.uMode.value = mode;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    return target;
  };

  const normal = bake(0);
  const surface = bake(1);

  renderer.setRenderTarget(previous);
  renderer.toneMapping = previousTone;
  material.dispose();
  quad.geometry.dispose();

  return {
    normal: normal.texture,
    surface: surface.texture,
    dispose() {
      normal.dispose();
      surface.dispose();
    },
  };
}
