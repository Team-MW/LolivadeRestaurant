import * as THREE from "three";
import { LOGO_SCALE } from "../geometry-space";
import { OLIVE } from "../logo-data";
import type { OlivePose } from "../types";
import { smooth } from "./grillades-outils";

const { degToRad, lerp } = THREE.MathUtils;

/** Les temps forts, en p. */
export const SCORE = { impact: 0.285, hop: 0.365, rest: 0.47, leave: 0.72, edge: 0.795, bars: 0.822, embers: 0.85 } as const;

/** Une fois posée, elle est assez fine pour glisser entre deux barreaux. */
const SCALE = 0.72;

/** Demi-axes de l’olive à l’échelle 1 : épaisseur, longueur, profondeur. */
const THICK = OLIVE.rx * LOGO_SCALE;
const LONG = OLIVE.ry * LOGO_SCALE;
const DEEP = THICK * 0.98;
/** Rayon de la sphère de même volume, pour l’ombre qu’elle porte. */
export const OLIVE_RADIUS = Math.cbrt(THICK * LONG * DEEP);

const TILT = degToRad(OLIVE.rotation);
/** Sa longueur et sa largeur, dans son propre repère. */
const LENGTH = new THREE.Vector3(Math.sin(TILT), Math.cos(TILT), 0);
const WIDTH = new THREE.Vector3(-LENGTH.y, LENGTH.x, 0);
const FACE = new THREE.Vector3(0, 0, 1);

const UP = new THREE.Vector3(0, 1, 0);
const TUMBLE = new THREE.Vector3(0.62, 0.3, 0.72).normalize();

/* Sa route sur la viande : un arc parcouru deux fois, pour arriver puis pour repartir. */
const HEADING = degToRad(62);
/** Abscisses, depuis le point de repos : premier contact, second contact. */
const IMPACT_AT = 0.7;
const HOP_AT = 0.32;
const HOP_HEIGHT = 0.5;

/** Courbe de Hermite entre deux instants, à vitesses imposées. */
function hermite(p: number, p0: number, y0: number, v0: number, p1: number, y1: number, v1: number) {
  const h = p1 - p0, t = (p - p0) / h, u = 1 - t;
  return u * u * ((1 + 2 * t) * y0 + t * h * v0) + t * t * ((3 - 2 * t) * y1 - u * h * v1);
}

export interface OlivePathOptions {
  /** Points d’entrée et de sortie, dans le repère du décor. */
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** Où elle se repose, dans le plan (x, z). */
  rest: THREE.Vector2;
  /** Direction des barreaux. */
  along: THREE.Vector2;
  /** Distance de l’intervalle visé au centre du gril, perpendiculairement aux barreaux. */
  gap: number;
  /** Longueur de l’arc jusqu’au bord de la viande. */
  edge: number;
  barsY: number;
  bedY: number;
  /** Hauteur de la viande ; −∞ en dehors. */
  surface: (x: number, z: number) => number;
}

/**
 * Le trajet de l’olive, fonction pure de p : chute, rebond, roulement jusqu’au brin, repos ; puis elle
 * repart, quitte la viande, passe entre deux barreaux et traverse les braises.
 */
export class OlivePath {
  /** Point de premier contact : la dorure en part. */
  readonly impact = new THREE.Vector3();
  /** Point de traversée du lit de braises. */
  readonly crossing = new THREE.Vector3();
  private readonly turnRate: number;
  private readonly side = new THREE.Vector3(Math.sin(HEADING), 0, -Math.cos(HEADING));
  private readonly resting = new THREE.Quaternion();
  private readonly hop = new THREE.Vector3();
  private readonly brink = new THREE.Vector3();

  private readonly at = new THREE.Vector3();
  private readonly body = new THREE.Quaternion();
  private readonly spin = new THREE.Quaternion();
  private readonly axes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;

  constructor(private readonly options: OlivePathOptions) {
    const { along, gap, edge, bedY } = options;
    // au bout de l’arc, elle avance perpendiculairement aux barreaux : sa longueur leur est parallèle
    this.turnRate = (HEADING - Math.atan2(-along.x, along.y)) / edge;

    // au repos : couchée en travers de sa route, ses deux points tournés vers le visiteur
    const long = this.side.clone().negate();
    const face = new THREE.Vector3(0, 0.3, 0.95).projectOnPlane(long).normalize();
    const local = new THREE.Matrix4().makeBasis(LENGTH, new THREE.Vector3().crossVectors(FACE, LENGTH), FACE);
    const world = new THREE.Matrix4().makeBasis(long, new THREE.Vector3().crossVectors(face, long), face);
    this.resting.setFromRotationMatrix(world.multiply(local.transpose()));

    const land = (s: number, out: THREE.Vector3) => {
      this.roll(s);
      out.copy(this.at).setY(this.contact());
    };
    land(IMPACT_AT, this.impact);
    land(HOP_AT, this.hop);
    land(edge, this.brink);
    // de l’arête au milieu de l’intervalle
    const reach = gap - (this.brink.x * along.y - this.brink.z * along.x);
    this.crossing.set(this.brink.x + along.y * reach, bedY, this.brink.z - along.x * reach);
  }

  /** Place et oriente l’olive à l’abscisse s : elle roule sur son flanc, sans glisser. */
  private roll(s: number) {
    const { rest } = this.options;
    const heading = HEADING - this.turnRate * s;
    this.at.set(rest.x + (Math.sin(HEADING) - Math.sin(heading)) / this.turnRate, 0, rest.y + (Math.cos(heading) - Math.cos(HEADING)) / this.turnRate);
    this.body.setFromAxisAngle(UP, this.turnRate * s).multiply(this.spin.setFromAxisAngle(this.side, s / (THICK * SCALE))).multiply(this.resting);
  }

  /** Hauteur du centre quand l’olive, ainsi orientée, touche la viande sans y entrer. */
  private contact() {
    const { at, body, axes } = this;
    axes[0].copy(WIDTH).applyQuaternion(body).divideScalar(THICK * SCALE);
    axes[1].copy(LENGTH).applyQuaternion(body).divideScalar(LONG * SCALE);
    axes[2].copy(FACE).applyQuaternion(body).divideScalar(DEEP * SCALE);
    // l’ellipsoïde s’écrit |axes · d| = 1 : on cherche le dessous de l’olive à l’aplomb de chaque point voisin
    let a = 0;
    for (let k = 0; k < 3; k++) a += axes[k].y * axes[k].y;
    let height = -Infinity;
    const reach = LONG * SCALE;
    for (let i = -3; i <= 3; i++) {
      for (let j = -3; j <= 3; j++) {
        const dx = (i / 3) * reach, dz = (j / 3) * reach;
        let b = 0, c = -1;
        for (let k = 0; k < 3; k++) {
          const flat = axes[k].x * dx + axes[k].z * dz;
          b += axes[k].y * flat;
          c += flat * flat;
        }
        const inside = b * b - a * c;
        if (inside < 0) continue;
        height = Math.max(height, this.options.surface(at.x + dx, at.z + dz) + (b + Math.sqrt(inside)) / a);
      }
    }
    return height;
  }

  pose(p: number, out: OlivePose) {
    const { from, to, along, edge, barsY, bedY } = this.options;
    const { at, body, spin, impact, hop, brink, crossing } = this;
    out.scale = lerp(1, SCALE, smooth(0.02, 0.24, p) * (1 - smooth(0.88, 1, p)));

    if (p < SCORE.impact) {
      const t = Math.max(p / SCORE.impact, 0);
      this.roll(IMPACT_AT);
      at.lerpVectors(from, impact, t).setY(lerp(from.y, impact.y, t ** 1.8));
      body.premultiply(spin.setFromAxisAngle(TUMBLE, (t - 1) * 6.8));
    } else if (p < SCORE.hop) {
      const t = (p - SCORE.impact) / (SCORE.hop - SCORE.impact);
      this.roll(lerp(IMPACT_AT, HOP_AT, t));
      at.y = lerp(impact.y, hop.y, t) + HOP_HEIGHT * 4 * t * (1 - t);
      // un ovale ne rebondit jamais droit : elle pique du nez en l’air
      body.premultiply(spin.setFromAxisAngle(FACE, 0.5 * Math.sin(Math.PI * t)));
    } else if (p < SCORE.edge) {
      const inward = Math.min((p - SCORE.hop) / (SCORE.rest - SCORE.hop), 1);
      const outward = Math.max((p - SCORE.leave) / (SCORE.edge - SCORE.leave), 0);
      this.roll(HOP_AT * (1 - inward) ** 1.7 + edge * outward ** 1.7);
      at.y = this.contact();
    } else {
      this.roll(edge);
      const t = Math.min((p - SCORE.edge) / (SCORE.bars - SCORE.edge), 1);
      const drift = smooth(SCORE.embers, 1, p);
      const reach = 1.45 * t - 0.45 * t * t;
      at.x = lerp(lerp(brink.x, crossing.x, reach), to.x, drift);
      at.z = lerp(lerp(brink.z, crossing.z, reach), to.z, drift);
      const touch = barsY + THICK * SCALE;
      if (p < SCORE.bars) at.y = hermite(p, SCORE.edge, brink.y, -4, SCORE.bars, touch, -52);
      else if (p < SCORE.embers) at.y = hermite(p, SCORE.bars, touch, -52, SCORE.embers, bedY, -46);
      else at.y = hermite(p, SCORE.embers, bedY, -46, 1, to.y, -38);
      // elle garde son élan ; sa longueur reste parallèle aux barreaux tant qu’elle ne les a pas franchis
      const after = p - SCORE.edge;
      const freed = Math.max(p - SCORE.embers, 0);
      body.premultiply(spin.setFromAxisAngle(this.axes[0].set(-along.x, 0, -along.y), (90 * after) / (1 + 5 * after)));
      body.premultiply(spin.setFromAxisAngle(TUMBLE, (freed * freed * 260) / (1 + 6 * freed)));
    }
    out.position.copy(at);
    out.rotation.setFromQuaternion(body);
  }
}
