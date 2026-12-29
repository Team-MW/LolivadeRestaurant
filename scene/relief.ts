import * as THREE from "three";
import { toScene } from "./geometry-space";

/** Aplati un tracé SVG (M, L, C, Z) en contours fermés, en unités de scène. */
export function flattenPath(d: string, spacing = 0.018): THREE.Vector2[][] {
  const tokens = d.match(/[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const contours: THREE.Vector2[][] = [];
  let current: THREE.Vector2[] = [];
  let i = 0;
  let command = "";
  const read = () => toScene([Number(tokens[i++]), Number(tokens[i++])]);
  while (i < tokens.length) {
    if (/[MLCZ]/.test(tokens[i])) command = tokens[i++];
    if (command === "M") {
      current = [read()];
      contours.push(current);
      command = "L";
    } else if (command === "L") {
      current.push(read());
    } else if (command === "C") {
      const a = current[current.length - 1];
      const b = read(), c = read(), e = read();
      const rough = a.distanceTo(b) + b.distanceTo(c) + c.distanceTo(e);
      const n = Math.max(4, Math.ceil(rough / spacing));
      for (let k = 1; k <= n; k++) {
        const t = k / n, m = 1 - t;
        current.push(
          new THREE.Vector2(
            m * m * m * a.x + 3 * m * m * t * b.x + 3 * m * t * t * c.x + t * t * t * e.x,
            m * m * m * a.y + 3 * m * m * t * b.y + 3 * m * t * t * c.y + t * t * t * e.y,
          ),
        );
      }
    } else if (command === "Z") {
      if (current[0].distanceTo(current[current.length - 1]) < 1e-4) current.pop();
      command = "";
    } else {
      i++;
    }
  }
  return contours;
}

export interface Relief {
  geometries: THREE.BufferGeometry[];
  /** RG : direction vers l’intérieur, B : distance au bord. */
  field: THREE.Texture;
  /** x0, y0, largeur, hauteur de la zone couverte par `field`, en unités de scène. */
  bounds: THREE.Vector4;
  dispose(): void;
}

const FIELD_VERT = /* glsl */ `
uniform vec4 uBounds;
varying vec2 vP;
void main(){ vP = position.xy; vec2 q = (position.xy - uBounds.xy) / uBounds.zw * 2. - 1.; gl_Position = vec4(q, 0., 1.); }
`;
const FIELD_FRAG = /* glsl */ `
precision highp float;
precision highp sampler2D;
varying vec2 vP;
uniform sampler2D tSegments;
uniform int uStart, uCount;
void main(){
  float best = 1e9;
  vec2 dir = vec2(0., 1.);
  bool inside = false;
  for (int i = 0; i < uCount; i++) {
    int k = uStart + i;
    vec4 s = texelFetch(tSegments, ivec2(k % 512, k / 512), 0);
    vec2 a = s.xy, e = s.zw - s.xy, w = vP - a;
    vec2 d = w - e * clamp(dot(w, e) / dot(e, e), 0., 1.);
    float q = dot(d, d);
    if (q < best) { best = q; dir = d; }
    if ((a.y > vP.y) != (s.w > vP.y) && vP.x < e.x * (vP.y - a.y) / e.y + a.x) inside = !inside;
  }
  float r = sqrt(best);
  // V et A se frôlent : chaque lettre n’écrit que chez elle
  if (!inside && r > .015) discard;
  float sgn = inside ? 1. : -1.;
  gl_FragColor = vec4(dir / max(r, 1e-6) * sgn, r * sgn, 1.);
}`;
const SOFTEN_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tMap;
uniform vec2 uTexel;
void main(){
  vec4 c = texture2D(tMap, vUv);
  vec3 s = c.xyz; float w = 1.;
  // l’arête centrale est adoucie : la feuille d’or n’épouse jamais un angle vif
  float radius = clamp(c.z * 190., 0., 5.);
  for (int i = 0; i < 20; i++) {
    float a = float(i) * 2.399963, r = sqrt((float(i) + .5) / 20.) * radius;
    s += texture2D(tMap, vUv + vec2(cos(a), sin(a)) * r * uTexel).xyz; w += 1.;
  }
  gl_FragColor = vec4(c.z > 0. ? s / w : c.xyz, 1.);
}`;

/**
 * Lettres dorées en relief prismatique, comme sur les anciennes devantures.
 * La face est plane ; le biseau est calculé au pixel à partir d’un champ de distance cuit sur le GPU.
 */
export function createRelief(renderer: THREE.WebGLRenderer, paths: readonly string[], depth: number, resolution = 2048): Relief {
  const letters = paths.map((d) => flattenPath(d));
  const box = new THREE.Box2();
  letters.flat(2).forEach((p) => box.expandByPoint(p));
  box.expandByScalar(0.06);
  const width = box.max.x - box.min.x, height = box.max.y - box.min.y;
  const bounds = new THREE.Vector4(box.min.x, box.min.y, width, height);
  const W = resolution, H = Math.round((resolution * height) / width);

  // --- champ de distance
  const segments: number[] = [];
  const ranges = letters.map((loops) => {
    const start = segments.length / 4;
    for (const loop of loops) loop.forEach((p, k) => { const q = loop[(k + 1) % loop.length]; segments.push(p.x, p.y, q.x, q.y); });
    return { start, count: segments.length / 4 - start };
  });
  const rows = Math.ceil(segments.length / 4 / 512);
  const data = new Float32Array(512 * rows * 4);
  data.set(segments);
  const segmentMap = new THREE.DataTexture(data, 512, rows, THREE.RGBAFormat, THREE.FloatType);
  segmentMap.needsUpdate = true;

  const options: THREE.RenderTargetOptions = { type: THREE.HalfFloatType, depthBuffer: false, colorSpace: THREE.NoColorSpace };
  const raw = new THREE.WebGLRenderTarget(W, H, options);
  const target = new THREE.WebGLRenderTarget(W, H, { ...options, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const scene = new THREE.Scene();
  const fieldMaterials = letters.map((loops, i) => {
    const b = new THREE.Box2();
    loops.flat().forEach((p) => b.expandByPoint(p));
    b.expandByScalar(0.03);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([b.min.x, b.min.y, 0, b.max.x, b.min.y, 0, b.max.x, b.max.y, 0, b.min.x, b.max.y, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.ShaderMaterial({
      vertexShader: FIELD_VERT,
      fragmentShader: FIELD_FRAG,
      uniforms: { uBounds: { value: bounds }, tSegments: { value: segmentMap }, uStart: { value: ranges[i].start }, uCount: { value: ranges[i].count } },
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NoBlending,
    });
    const quad = new THREE.Mesh(g, m);
    quad.frustumCulled = false;
    scene.add(quad);
    return { g, m };
  });
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(raw);
  renderer.clear();
  renderer.render(scene, camera);

  const soften = new THREE.Scene();
  const softenMaterial = new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: SOFTEN_FRAG,
    uniforms: { tMap: { value: raw.texture }, uTexel: { value: new THREE.Vector2(1 / W, 1 / H) } },
    depthTest: false,
    depthWrite: false,
  });
  const full = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), softenMaterial);
  full.frustumCulled = false;
  soften.add(full);
  renderer.setRenderTarget(target);
  renderer.render(soften, camera);
  renderer.setRenderTarget(previous);
  raw.dispose();
  segmentMap.dispose();
  fieldMaterials.forEach(({ g, m }) => { g.dispose(); m.dispose(); });
  softenMaterial.dispose();
  full.geometry.dispose();

  return {
    geometries: letters.map((loops) => slab(loops, depth)),
    field: target.texture,
    bounds,
    dispose() { target.dispose(); },
  };
}

/** Face plane + tranche. */
function slab(loops: THREE.Vector2[][], depth: number): THREE.BufferGeometry {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], index: number[] = [];
  const oriented = loops.map((loop, i) => {
    const ccw = THREE.ShapeUtils.area(loop) > 0;
    return ccw === (i === 0) ? loop : [...loop].reverse();
  });
  const [outer, ...holes] = oriented;
  const faces = THREE.ShapeUtils.triangulateShape(outer, holes);
  for (const p of [outer, ...holes].flat()) {
    positions.push(p.x, p.y, 0);
    normals.push(0, 0, 1);
    uvs.push(p.x, p.y);
  }
  for (const f of faces) index.push(f[0], f[1], f[2]);

  for (const loop of oriented) {
    const n = loop.length;
    const normal = (k: number) => {
      const p = loop[(k + n) % n], q = loop[(k + 1 + n) % n];
      const l = p.distanceTo(q) || 1;
      return new THREE.Vector2((q.y - p.y) / l, -(q.x - p.x) / l);
    };
    for (let k = 0; k < n; k++) {
      const p = loop[k], q = loop[(k + 1) % n];
      const f = normal(k), before = normal(k - 1), after = normal(k + 1);
      const na = before.dot(f) > 0.8 ? before.clone().add(f).normalize() : f;
      const nb = after.dot(f) > 0.8 ? after.clone().add(f).normalize() : f;
      const base = positions.length / 3;
      for (const [pt, nn] of [[p, na], [q, nb]] as const) {
        for (const z of [0, -depth]) {
          positions.push(pt.x, pt.y, z);
          normals.push(nn.x, nn.y, 0);
          uvs.push(pt.x + nn.x * z, pt.y + nn.y * z);
        }
      }
      index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  return geometry;
}

/** Branche le champ de distance sur un matériau : la face plane reçoit un biseau. */
export function applyRelief(material: THREE.MeshPhysicalMaterial, relief: Relief, slope = 0.42, round = 0.034) {
  const base = material.onBeforeCompile;
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    shader.uniforms.tRelief = { value: relief.field };
    shader.uniforms.uReliefBounds = { value: relief.bounds };
    shader.uniforms.uReliefShape = { value: new THREE.Vector2(slope, round) };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vReliefPos;\nvarying float vLid;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvReliefPos = position;\nvLid = normal.z;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
         varying vec3 vReliefPos;
         varying float vLid;
         uniform sampler2D tRelief;
         uniform vec4 uReliefBounds;
         uniform vec2 uReliefShape;
         uniform mat3 normalMatrix;`,
      )
      .replace(
        "#include <normal_fragment_begin>",
        `#include <normal_fragment_begin>
         if (vLid > .5) {
           vec3 rf = texture2D(tRelief, (vReliefPos.xy - uReliefBounds.xy) / uReliefBounds.zw).xyz;
           float rr = clamp(rf.z / uReliefShape.y, .02, 1.);
           float rise = min((1. - rr) / sqrt(1. - (1. - rr) * (1. - rr) + 1e-3), 2.6) + uReliefShape.x;
           normal = normalize(normalMatrix * normalize(vec3(-rf.xy * rise, 1.)));
           #ifdef USE_NORMALMAP_TANGENTSPACE
             tbn[2] = normal;
           #endif
         }`,
      );
  };
  material.customProgramCacheKey = () => key() + "-relief";
  return material;
}
