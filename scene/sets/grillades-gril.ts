import * as THREE from "three";
import type { Kit } from "../types";
import type { EmberLight } from "./grillades-lumiere";
import { stitch, TAU } from "./grillades-outils";

/** Répétition de la feuille d’or ; le tour du cercle en compte un nombre entier, sans raccord visible. */
const REPEAT = 0.5;

export interface GrillOptions {
  /** Hauteur de l’axe des barreaux. */
  y: number;
  /** Rayon du cercle. */
  radius: number;
  /** Rayon d’un barreau. */
  bar: number;
  /** Écart entre deux barreaux, d’axe en axe. */
  step: number;
  /** Direction des barreaux, dans le plan (x, z). */
  along: THREE.Vector2;
  /** Ombre portée par la viande, de 0 à 1. */
  shadow: (x: number, z: number) => number;
}

/** Un gril rond et compact : un cercle, des barreaux ronds, deux traverses dessous. */
export class Grill {
  readonly mesh: THREE.Mesh;
  /** 1 quand la viande est posée : elle prive alors les barreaux de la lumière de la pièce. */
  readonly cover = { value: 0 };

  constructor(kit: Kit, light: EmberLight, options: GrillOptions) {
    const { y, radius, bar, step, along, shadow } = options;
    const across = new THREE.Vector2(-along.y, along.x);
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], under: number[] = [], index: number[] = [];

    /** Tube de section ronde le long d’un tracé plan. */
    const rod = (path: (t: number) => { x: number; z: number; tx: number; tz: number }, height: number, r: number, steps: number, length: number) => {
      const segments = kit.light ? 8 : 14;
      const offset = positions.length / 3;
      for (let i = 0; i <= steps; i++) {
        const { x, z, tx, tz } = path(i / steps);
        for (let k = 0; k <= segments; k++) {
          const a = -(k / segments + 0.25) * TAU;
          const c = Math.cos(a), s = Math.sin(a);
          const nx = -tz * c, nz = tx * c;
          positions.push(x + nx * r, height + s * r, z + nz * r);
          normals.push(nx, s, nz);
          uvs.push((i / steps) * length, a * r * 2);
          under.push(shadow(x + nx * r, z + nz * r) * (0.55 + 0.45 * Math.max(s, 0)));
        }
      }
      stitch(steps, segments, index, offset);
    };
    const straight = (direction: THREE.Vector2, normal: THREE.Vector2, offset: number, height: number, r: number, steps: number) => {
      const half = Math.sqrt(radius * radius - offset * offset);
      rod(
        (t) => {
          const s = (t * 2 - 1) * half;
          return { x: normal.x * offset + direction.x * s, z: normal.y * offset + direction.y * s, tx: direction.x, tz: direction.y };
        },
        height, r, steps, half * 2,
      );
    };

    const count = Math.floor((radius * 2) / step);
    for (let i = 0; i < count; i++) straight(along, across, (i - (count - 1) / 2) * step, y, bar, kit.light ? 14 : 30);
    for (const offset of [-radius * 0.56, radius * 0.56]) straight(across, along, offset, y - bar - 0.05, bar * 0.8, kit.light ? 8 : 16);
    rod(
      (t) => ({ x: Math.cos(t * TAU) * radius, z: Math.sin(t * TAU) * radius, tx: -Math.sin(t * TAU), tz: Math.cos(t * TAU) }),
      y - 0.02, bar * 1.42, kit.light ? 84 : 168, Math.round(TAU * radius * REPEAT) / REPEAT,
    );

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute("aUnder", new THREE.Float32BufferAttribute(under, 1));
    geometry.setAttribute("aOcc", new THREE.Float32BufferAttribute(new Array((positions.length / 3) * 2).fill(1), 2));
    geometry.setIndex(index);

    const material = light.lit(kit.gold.make({ color: 0xb07c36, roughness: 0.15, relief: 0.16, repeat: REPEAT }), {
      name: "gril",
      cold: 0.25,
      uniforms: { uCover: this.cover },
      vertexPars: "attribute float aUnder;\nuniform float uCover;",
      vertexMain: "vOcc.x = 1. - aUnder * uCover * .94;",
    });
    this.mesh = new THREE.Mesh(geometry, material);
  }

  dispose() {
    this.mesh.geometry.dispose();
  }
}
