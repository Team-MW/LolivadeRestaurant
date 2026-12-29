import * as THREE from "three";
import { createOlive, twigGeometry } from "../geometry";
import type { Vec2 } from "../logo-data";

/** Où pendent les olives des convives : point d’attache sur la tige, puis centre de l’olive (repère du logo). */
const PLACES: { from: Vec2; to: Vec2; z: number; turn: number }[] = [
  { from: [396, -243], to: [372, -196], z: 0.16, turn: -0.5 },
  { from: [612, -291], to: [634, -252], z: 0.3, turn: 0.25 },
  { from: [470, -260], to: [452, -309], z: 0.3, turn: 0.9 },
  { from: [560, -280], to: [552, -330], z: 0.3, turn: 0.4 },
  { from: [330, -224], to: [312, -262], z: 0.12, turn: 1.2 },
  { from: [646, -291], to: [668, -334], z: 0.34, turn: 0.1 },
  { from: [440, -254], to: [446, -205], z: 0.36, turn: -0.2 },
];

export const MAX_GUESTS = PLACES.length + 1;

interface Guest {
  socket: THREE.Group;
  body: THREE.Group;
  stalk: THREE.Mesh;
  wanted: boolean;
  /** Hauteur au-dessus de sa place ; négative quand l’olive tombe. */
  height: number;
  speed: number;
  angle: number;
  spin: number;
  delay: number;
  state: "away" | "arriving" | "hanging" | "leaving";
}

/** Une olive par convive : elles tombent du ciel sur la branche, et repartent si l’on est moins nombreux. */
export class Guests {
  readonly group = new THREE.Group();
  /** Appelé quand une olive se pose. */
  onLand?: (world: THREE.Vector3) => void;
  private readonly guests: Guest[];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly world = new THREE.Vector3();

  constructor(gold: THREE.Material, dark: THREE.Material) {
    const model = createOlive(gold, dark).group;
    model.traverse((o) => o instanceof THREE.Mesh && this.geometries.push(o.geometry));
    this.guests = PLACES.map(({ from, to, z, turn }) => {
      const socket = new THREE.Group();
      socket.position.set((from[0] - 500) * 0.01, -from[1] * 0.01, z * 0.5);
      const dx = (to[0] - from[0]) * 0.01;
      const dy = -(to[1] - from[1]) * 0.01;
      const geometry = twigGeometry(
        [[from[0], from[1], 2.4], [(from[0] * 2 + to[0]) / 3 + 3, (from[1] * 2 + to[1]) / 3, 2.9], [(from[0] + to[0] * 2) / 3, (from[1] + to[1] * 2) / 3, 2.9]],
        8,
        0.9,
        new THREE.Vector2(socket.position.x, socket.position.y),
      );
      this.geometries.push(geometry);
      const stalk = new THREE.Mesh(geometry, gold);
      stalk.position.z = z * 0.2;
      const body = model.clone();
      body.position.set(dx, dy, z * 0.5);
      body.rotation.set(turn * 0.3, turn, turn);
      body.scale.setScalar(0.8);
      socket.add(stalk, body);
      socket.visible = false;
      this.group.add(socket);
      return { socket, body, stalk, wanted: false, height: 0, speed: 0, angle: 0, spin: 0, delay: 0, state: "away" as const };
    });
  }

  /** `count` convives au total : la première olive est celle qui a traversé la page. */
  set(count: number, instant = false) {
    let queue = 0;
    this.guests.forEach((g, i) => {
      const wanted = i < count - 1;
      if (wanted === g.wanted) return;
      g.wanted = wanted;
      if (instant) {
        g.state = wanted ? "hanging" : "away";
        g.height = g.speed = 0;
      } else if (wanted) {
        g.state = "arriving";
        g.height = 6;
        g.speed = 0;
        g.delay = queue++ * 0.13;
      } else if (g.state !== "away") {
        g.state = "leaving";
        g.speed = 0;
        g.delay = queue++ * 0.06;
      }
    });
  }

  update(time: number, step: number, wind: number) {
    this.guests.forEach((g, i) => {
      if (g.state === "away") {
        g.socket.visible = false;
        return;
      }
      if (g.delay > 0) {
        g.delay -= step;
        if (g.state === "arriving") g.socket.visible = false;
        return;
      }
      g.socket.visible = true;
      if (g.state === "arriving") {
        g.speed -= 26 * step;
        g.height += g.speed * step;
        if (g.height <= 0) {
          g.height = 0;
          g.state = "hanging";
          g.spin = (i % 2 ? 1 : -1) * 5.5;
          g.speed = 0;
          this.onLand?.(g.body.getWorldPosition(this.world));
        }
      } else if (g.state === "leaving") {
        g.speed -= 20 * step;
        g.height += g.speed * step;
        if (g.height < -9) {
          g.state = "away";
          g.height = 0;
        }
      }
      // pendule amorti autour de l’attache
      g.spin += (-g.angle * 30 - g.spin * 2.6 + wind * 2 + Math.sin(time * 0.9 + i * 1.9) * 0.22) * step;
      g.angle += g.spin * step;
      g.socket.rotation.z = g.angle;
      const { to, from, z } = PLACES[i];
      g.body.position.set((to[0] - from[0]) * 0.01, -(to[1] - from[1]) * 0.01 + g.height, z * 0.5);
      g.stalk.visible = g.state === "hanging";
    });
  }

  dispose() {
    this.geometries.forEach((g) => g.dispose());
  }
}
