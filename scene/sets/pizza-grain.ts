import * as THREE from "three";
import { seeded } from "./pizza-recipe";

const SIZE = 256;
/** Mailles portées par chaque tuile. */
const SWELL_CELLS = 16;
const BLISTER_CELLS = 10;
/** Pente maximale rangée dans un octet. */
const SWELL_SLOPE = 4;
const BLISTER_SLOPE = 10;

const byte = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));

function tile(data: Uint8Array): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, SIZE, SIZE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Bruit de gradient périodique : R = valeur, V et B = pente exacte. */
function bakeSwell(): THREE.DataTexture {
  const n = SWELL_CELLS, span = SIZE / n;
  const random = seeded(77);
  const gx = Float32Array.from({ length: n * n }, () => random() * 2 - 1);
  const gy = Float32Array.from({ length: n * n }, () => random() * 2 - 1);
  const steps = Array.from({ length: span }, (_, i) => {
    const f = (i + 0.5) / span;
    return { f, u: f * f * f * (f * (f * 6 - 15) + 10), du: 30 * f * f * (f * (f - 2) + 1) };
  });
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let j = 0; j < SIZE; j++) {
    const cy = Math.floor(j / span), { f: fy, u: uy, du: dy } = steps[j % span];
    for (let i = 0; i < SIZE; i++) {
      const cx = Math.floor(i / span), { f: fx, u: ux, du: dx } = steps[i % span];
      const A = cy * n + cx, B = cy * n + ((cx + 1) % n), C = ((cy + 1) % n) * n + cx, D = ((cy + 1) % n) * n + ((cx + 1) % n);
      const a = gx[A] * fx + gy[A] * fy, b = gx[B] * (fx - 1) + gy[B] * fy;
      const c = gx[C] * fx + gy[C] * (fy - 1), d = gx[D] * (fx - 1) + gy[D] * (fy - 1);
      const k = a - b - c + d;
      const mix = (g: Float32Array) => g[A] + ux * (g[B] - g[A]) + uy * (g[C] - g[A]) + ux * uy * (g[A] - g[B] - g[C] + g[D]);
      const o = (j * SIZE + i) * 4;
      data[o] = byte((a + ux * (b - a) + uy * (c - a) + ux * uy * k) / 2 + 0.5);
      data[o + 1] = byte((mix(gx) + dx * (uy * k + b - a)) / (2 * SWELL_SLOPE) + 0.5);
      data[o + 2] = byte((mix(gy) + dy * (ux * k + c - a)) / (2 * SWELL_SLOPE) + 0.5);
      data[o + 3] = 255;
    }
  }
  return tile(data);
}

/** Cloques rondes qui ne se chevauchent pas : R = hauteur (1 au sommet), V et B = pente, A = tirage propre à la cloque. */
function bakeBlisters(): THREE.DataTexture {
  const n = BLISTER_CELLS, span = SIZE / n;
  const random = seeded(12);
  const wrap = (d: number) => d - n * Math.round(d / n);
  const sown: { x: number; y: number; radius: number }[] = [];
  const best = new Float32Array(SIZE * SIZE).fill(-Infinity);
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < n * n * 2; i++) {
    const x = random() * n, y = random() * n, draw = random();
    let radius = 0.18 + 0.46 * random() ** 2;
    for (const other of sown) radius = Math.min(radius, Math.hypot(wrap(x - other.x), wrap(y - other.y)) - other.radius);
    if (radius < 0.1) continue;
    sown.push({ x, y, radius });
    // un peu plus large que la cloque : son tirage reste constant jusqu’à son bord
    const reach = Math.ceil(radius * span * 1.4);
    const cx = Math.floor(x * span), cy = Math.floor(y * span);
    for (let row = cy - reach; row <= cy + reach; row++) {
      for (let column = cx - reach; column <= cx + reach; column++) {
        const dx = ((column + 0.5) / span - x) / radius, dy = ((row + 0.5) / span - y) / radius;
        const height = 1 - dx * dx - dy * dy;
        const at = ((row + SIZE) % SIZE) * SIZE + ((column + SIZE) % SIZE);
        if (height <= best[at]) continue;
        best[at] = height;
        const h = Math.max(height, 0), slope = (-4 * h) / radius / (2 * BLISTER_SLOPE);
        data[at * 4] = byte(h);
        data[at * 4 + 1] = byte(dx * slope + 0.5);
        data[at * 4 + 2] = byte(dy * slope + 0.5);
        data[at * 4 + 3] = byte(draw);
      }
    }
  }
  return tile(data);
}

export interface Grain {
  uniforms: { uSwell: { value: THREE.Texture }; uBlisters: { value: THREE.Texture } };
  dispose(): void;
}

/**
 * Le grain de la pizza, cuit une fois dans deux petites tuiles plutôt que recalculé à chaque pixel :
 * le décor coûte bien moins cher, et de loin les reflets fins se fondent au lieu de scintiller.
 */
export function bakeGrain(): Grain {
  const uniforms = { uSwell: { value: bakeSwell() }, uBlisters: { value: bakeBlisters() } };
  return {
    uniforms,
    dispose() {
      uniforms.uSwell.value.dispose();
      uniforms.uBlisters.value.dispose();
    },
  };
}

export const GRAIN_GLSL = /* glsl */ `
uniform sampler2D uSwell, uBlisters;
// bruit doux : x = valeur, yz = pente
vec3 swell(vec2 p) {
  vec3 t = texture2D(uSwell, p / ${SWELL_CELLS.toFixed(1)}).xyz * 2. - 1.;
  return t * vec3(1., ${SWELL_SLOPE.toFixed(1)}, ${SWELL_SLOPE.toFixed(1)});
}
// cloques : x = hauteur, yz = pente, w = tirage ; la densité règle leur taille plutôt que leur présence, rien n’est tranché net
vec4 blisters(vec2 p, float density) {
  vec4 t = texture2D(uBlisters, p / ${BLISTER_CELLS.toFixed(1)});
  float grown = smoothstep(t.w, t.w + .22, density), area = max(grown * grown, 1e-3);
  float height = max(1. - (1. - t.x) / area, 0.);
  return vec4(height, (t.yz * 2. - 1.) * ${BLISTER_SLOPE.toFixed(1)} * height / (max(t.x, .05) * area), t.w);
}
`;
