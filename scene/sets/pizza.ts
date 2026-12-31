import * as THREE from "three";
import type { Kit, StageSet } from "../types";
import { sliceGeometry, type DoughDetail } from "./pizza-dough";
import { createFlakes } from "./pizza-flakes";
import { bakeGrain } from "./pizza-grain";
import type { Studio } from "./pizza-light";
import { bakeToppingMap } from "./pizza-map";
import { cheeseHeight, SLICES, WEDGE } from "./pizza-recipe";
import { createSkin, SWELL, type SkinUniforms } from "./pizza-skin";
import { createThreads } from "./pizza-threads";
import { createToppings, HERO } from "./pizza-toppings";

const { clamp, lerp } = THREE.MathUtils;

const DETAIL: DoughDetail = { angular: 52, inner: 42, crust: 58, wall: 4 };
const LIGHT_DETAIL: DoughDetail = { angular: 30, inner: 28, crust: 38, wall: 3 };

/** Partition du décor, en p. */
const LAND = 0.2;
const DONE = 0.42;
const CUT = 0.425;
const OPEN = 0.722;
const LEAVE = 0.773;
/** La transformation parcourt toute la pâte, dessous du bord compris, puis laisse la cuisson se finir. */
const REACH = 3.15 + SWELL + 0.5;

const ramp = (a: number, b: number, x: number) => clamp((x - a) / (b - a), 0, 1);
const ease = (t: number) => t * t * (3 - 2 * t);

/** Rayon atteint par la transformation, et l’inverse : l’instant où elle atteint un rayon. */
const frontAt = (p: number) => REACH * ramp(LAND, DONE, p) ** 0.86;
const timeOf = (radius: number) => LAND + (DONE - LAND) * clamp(radius / REACH, 0, 1) ** (1 / 0.86);

/** La roulette passe quatre fois, d’un bord à l’autre. */
const cutTime = (diameter: number, along: number) => CUT + diameter * 0.011 + ((along + 2.8) / 5.6) * 0.026;

/** Rebonds de l’olive : instants de début et de fin, hauteur. */
const HOPS = [
  { from: LAND, to: 0.262, height: 0.34 },
  { from: 0.262, to: 0.294, height: 0.07 },
] as const;

/**
 * Rotation du plat. En s’ouvrant il freine, comme un patineur qui écarte les bras,
 * et s’arrête une coupe tournée vers nous : c’est par là qu’on voit tomber l’olive.
 */
const TURN = { speed: 1.9, slow: 0.72, still: 0.9, end: 0.085 + WEDGE };
const turnAt = (p: number) => {
  const { speed, slow, still, end } = TURN;
  const t = ramp(slow, still, p);
  // distance restant à parcourir : vitesse pleine, puis freinage doux jusqu’à l’arrêt
  const braking = (still - slow) * (0.5 - t + t ** 3 - t ** 4 / 2);
  return end - speed * (Math.max(slow - p, 0) + braking);
};

/** Part de la rotation du plat que suit l’olive. */
const FOLLOW = 0.45;

/** Distance du centre à l’axe de bascule d’une part, et chemin qu’elle parcourt vers l’extérieur. */
const PIVOT = 1.5;
const GLIDE = 0.68;

/** « La pizza » : l’olive tombe sur un disque de pâte, qui devient une pizza d’or, se découpe et s’ouvre. */
export function createPizzaSet(kit: Kit): StageSet {
  const group = new THREE.Group();
  const studio: Studio = { uSway: { value: 0 }, uHouse: { value: 1 } };
  const uniforms: SkinUniforms = {
    uProgress: { value: 0 },
    uFront: { value: 0 },
    uRipple: { value: new THREE.Vector3() },
    uBeats: { value: new THREE.Vector3(LAND, CUT, LEAVE) },
    uOpen: { value: 0 },
    uOlive: { value: new THREE.Vector3() },
    uMap: { value: new THREE.Texture() },
  };

  const toppings = createToppings(kit, studio, LAND, (radius) => timeOf(radius + 1.45));
  const map = bakeToppingMap(kit.light ? 176 : 256, toppings.shades);
  uniforms.uMap.value = map.texture;
  const grain = bakeGrain();
  const skin = createSkin(kit, studio, grain, uniforms);
  const detail = kit.light ? LIGHT_DETAIL : DETAIL;
  const slices = Array.from({ length: SLICES }, (_, i) => {
    const angle = (i + 0.5) * WEDGE;
    const holder = new THREE.Group();
    const geometry = sliceGeometry(i, { detail, field: map.field, shadeTime: toppings.shadeTime, cutTime });
    holder.add(new THREE.Mesh(geometry, skin));
    group.add(holder);
    return {
      holder,
      geometry,
      outward: new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)),
      hinge: new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle)),
      // les parts ne partent pas toutes au même instant : la fleur s’ouvre en tournant
      delay: ((i * 3) % SLICES) * 0.002,
      lift: Math.sin(i * 2.4) * 0.12,
    };
  });
  toppings.items.forEach(({ mesh, slice }) => slices[slice].holder.add(mesh));
  const threads = createThreads(kit, studio, slices.map(({ holder }) => holder.matrix));
  const flakes = createFlakes(kit, studio, uniforms.uProgress, LAND);
  group.add(threads.mesh, flakes.mesh);

  const arm = new THREE.Vector3();
  /** Les parts glissent vers l’extérieur, la pointe plongeante, comme des pétales. */
  const openSlices = (p: number) => {
    // au repos, un cheveu de vide suffit à dessiner la coupe
    const hairline = 0.012 * ease(ramp(CUT + 0.02, CUT + 0.07, p));
    for (const { holder, outward, hinge, delay, lift } of slices) {
      const t = ramp(OPEN + delay, 1, p);
      const glide = 1 - (1 - (t * t) / (t + 0.05)) ** 2.4;
      holder.quaternion.setFromAxisAngle(hinge, 0.3 * ease(Math.min(1, t * 1.5)));
      arm.copy(outward).multiplyScalar(PIVOT).applyQuaternion(holder.quaternion);
      holder.position.copy(outward).multiplyScalar(PIVOT + hairline + GLIDE * glide).sub(arm);
      holder.position.y += lift * ease(t);
      holder.updateMatrix();
    }
    uniforms.uOpen.value = GLIDE * ramp(OPEN, 1, p);
    threads.mesh.visible = p > OPEN;
  };

  const UP = new THREE.Vector3(0, 1, 0);
  const oliveAxis = new THREE.Vector3(0.62, 0.2, -0.76).normalize();
  // couchée en diagonale, comme sur l’enseigne : ses deux points côte à côte feraient un visage
  const oliveRest = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.72, -HERO.angle, THREE.MathUtils.degToRad(34.4), "YXZ"));
  const oliveTurn = new THREE.Quaternion();
  const oliveSpin = new THREE.Quaternion();
  const doughY = 0.03 + HERO.width - 0.02;
  const cheeseY = 0.03 + cheeseHeight(0, 0) + HERO.width - 0.045;
  /** Hauteur de l’olive : chute, rebonds, repos sur le fromage qui monte, puis sortie par l’ouverture. */
  const oliveHeight = (p: number) => {
    const rest = lerp(doughY, cheeseY, ease(ramp(0.24, 0.33, p)));
    let y = p < LAND ? lerp(7, rest, (p / LAND) ** 1.2) : rest;
    for (const { from, to, height } of HOPS) {
      const t = ramp(from, to, p);
      y += height * 4 * t * (1 - t);
    }
    return y - (7 + rest) * ramp(LEAVE, 1, p) ** 1.75;
  };

  return {
    group,
    ambience: {
      top: new THREE.Color(0, 0, 0),
      bottom: new THREE.Color(0, 0, 0),
      glow: new THREE.Color(0.0125, 0.0088, 0.0056),
      exposure: 1,
    },

    update(p, frame) {
      uniforms.uProgress.value = p;
      uniforms.uFront.value = frontAt(p);

      // l’onde court devant la transformation ; chaque rebond creuse un peu la pâte
      const run = ramp(LAND, LAND + 0.17, p);
      let dent = 0.13 * ease(ramp(LAND - 0.004, LAND + 0.004, p)) * (1 - ease(ramp(LAND + 0.004, LAND + 0.035, p)));
      dent += 0.035 * Math.exp(-(((p - HOPS[0].to) / 0.008) ** 2));
      uniforms.uRipple.value.set(run * 3.4, run > 0 ? 0.085 * (1 - run) ** 1.3 * Math.min(1, run * 9) : 0, dent);

      // la lumière se promène lentement sur l’or, même quand rien d’autre ne bouge
      studio.uSway.value = frame.pointer.x * 0.24 + Math.sin(frame.time * 0.33) * 0.1;
      // les parts s’effacent dans le noir : à la sortie, il ne reste que l’olive
      studio.uHouse.value = 1 - 0.85 * ease(ramp(0.85, 0.96, p));
      group.rotation.y = turnAt(p) + Math.sin(frame.time * 0.17) * 0.035;
      uniforms.uOlive.value.copy(group.position).y += oliveHeight(p);

      openSlices(p);
      toppings.update(p);
      flakes.update(p);
    },

    camera(p, out) {
      const hold = Math.sin(clamp(p, 0, 1) * Math.PI);
      const elevation = lerp(0.6, 0.69, hold);
      const azimuth = (p - 0.5) * 0.22;
      // on recule à mesure que les parts s’écartent : ouverte, la pizza n’occupe pas plus de place que fermée
      const distance = 13.2 + 3.4 * ease(ramp(OPEN, 0.89, p));
      // visée un peu en avant du centre : la perspective grossit le bord proche
      out.target.set(0, -0.08, 0.2);
      out.position
        .set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation))
        .multiplyScalar(distance)
        .add(out.target);
    },

    olive(p, out) {
      const fall = ramp(LEAVE, 1, p);
      out.position.set(0, oliveHeight(p), 0);

      // elle tournoie en tombant, s’amortit dans les rebonds, puis bascule pointe en bas pour sortir
      const spin = 5.4 * ramp(HOPS[1].to, 0, p) ** 1.25;
      const dive = ease(ramp(0, 0.35, fall)) * 1.35 + fall * 2.2;
      // posée sur le fromage tiède, elle suit la rotation du plat avec du retard
      oliveTurn.setFromAxisAngle(UP, turnAt(p) * FOLLOW);
      oliveSpin.setFromAxisAngle(oliveAxis, spin + dive);
      out.rotation.setFromQuaternion(oliveTurn.multiply(oliveSpin).multiply(oliveRest));
      out.scale = 1;
    },

    dispose() {
      slices.forEach(({ geometry }) => geometry.dispose());
      map.texture.dispose();
      grain.dispose();
      toppings.dispose();
      threads.dispose();
      flakes.dispose();
    },
  };
}
