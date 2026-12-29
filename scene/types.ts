import type * as THREE from "three";
import type { GoldFactory } from "./gold";

/** Ce que la scène prête à chaque décor. */
export interface Kit {
  renderer: THREE.WebGLRenderer;
  gold: GoldFactory;
  /** Petit écran ou appareil modeste : moins de particules, moins de segments. */
  light: boolean;
}

export interface Frame {
  time: number;
  dt: number;
  /** Pointeur lissé, de −1 à 1. */
  pointer: { x: number; y: number };
  /** Vitesse de défilement lissée, en écrans par seconde. */
  velocity: number;
  aspect: number;
}

export interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export interface OlivePose {
  position: THREE.Vector3;
  rotation: THREE.Euler;
  scale: number;
}

/** Lumière d’ambiance du décor ; la scène fond de l’une à l’autre pendant la chute. */
export interface Ambience {
  top: THREE.Color;
  bottom: THREE.Color;
  /** Lueur centrale derrière le sujet. */
  glow: THREE.Color;
  exposure: number;
}

/**
 * Un décor : un sujet centré sur l’origine de son groupe, que l’olive traverse de haut en bas.
 * `p` va de 0 (l’olive arrive par le haut) à 1 (elle repart par le bas) ; le texte se lit entre 0,25 et 0,75.
 */
export interface StageSet {
  readonly group: THREE.Group;
  readonly ambience: Ambience;
  update(p: number, frame: Frame): void;
  /** Cadrage en espace local, pour un viewport carré et un champ de 28°. */
  camera(p: number, out: CameraPose): void;
  olive(p: number, out: OlivePose): void;
  dispose(): void;
}
