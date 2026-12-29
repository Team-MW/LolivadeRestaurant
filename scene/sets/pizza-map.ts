import * as THREE from "three";
import { cheeseField } from "./pizza-recipe";

/** Demi-côté de la carte, en unités de scène : toute la garniture y tient. */
export const MAP_REACH = 2.2;

/** L’ombre de contact d’une garniture : où elle peut tomber, et sa force en un point. */
export interface ContactShade {
  x: number;
  z: number;
  reach: number;
  at(x: number, z: number): number;
}

export interface ToppingMap {
  /** R : champ du fromage. V et B : sa pente. A : ombre de contact des garnitures. */
  texture: THREE.DataTexture;
  /** Champ du fromage, relu dans la carte. */
  field(x: number, z: number): number;
}

/**
 * La garniture vue du dessus, cuite une fois : le bord du fromage et l’ombre des feuilles
 * gardent leur dessin au pixel près, quelle que soit la finesse du maillage.
 */
export function bakeToppingMap(size: number, shades: readonly ContactShade[]): ToppingMap {
  const step = (2 * MAP_REACH) / size;
  const at = (i: number) => (i + 0.5) * step - MAP_REACH;
  const field = new Float32Array(size * size);
  const shade = new Float32Array(size * size);

  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = at(i), z = at(j);
      // au-delà, c’est la croûte
      if (x * x + z * z < MAP_REACH * MAP_REACH) field[j * size + i] = cheeseField(x, z);
    }
  }
  for (const s of shades) {
    const first = (v: number) => Math.max(0, Math.floor((v - s.reach + MAP_REACH) / step));
    const last = (v: number) => Math.min(size - 1, Math.ceil((v + s.reach + MAP_REACH) / step));
    for (let j = first(s.z); j <= last(s.z); j++) {
      for (let i = first(s.x); i <= last(s.x); i++) shade[j * size + i] = Math.max(shade[j * size + i], s.at(at(i), at(j)));
    }
  }

  const half = THREE.DataUtils.toHalfFloat;
  const data = new Uint16Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const o = j * size + i;
      const slope = (a: number, b: number) => (field[a] - field[b]) / (2 * step);
      const inside = i > 0 && j > 0 && i < size - 1 && j < size - 1;
      data[o * 4] = half(field[o]);
      data[o * 4 + 1] = inside ? half(slope(o + 1, o - 1)) : 0;
      data[o * 4 + 2] = inside ? half(slope(o + size, o - size)) : 0;
      data[o * 4 + 3] = half(shade[o]);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  return {
    texture,
    field(x, z) {
      const u = THREE.MathUtils.clamp((x + MAP_REACH) / step - 0.5, 0, size - 1.001);
      const v = THREE.MathUtils.clamp((z + MAP_REACH) / step - 0.5, 0, size - 1.001);
      const i = Math.floor(u), j = Math.floor(v), o = j * size + i;
      const fu = u - i, fv = v - j;
      return (field[o] * (1 - fu) + field[o + 1] * fu) * (1 - fv) + (field[o + size] * (1 - fu) + field[o + size + 1] * fu) * fv;
    },
  };
}
