import * as THREE from "three";
import type { Vec2 } from "./logo-data";

/** 1000 unités de logo = 10 unités de scène ; l’axe y est retourné. */
export const LOGO_SCALE = 0.01;
export const LOGO_CENTER_X = 500;

export const toScene = (p: Vec2): THREE.Vector2 =>
  new THREE.Vector2((p[0] - LOGO_CENTER_X) * LOGO_SCALE, -p[1] * LOGO_SCALE);
