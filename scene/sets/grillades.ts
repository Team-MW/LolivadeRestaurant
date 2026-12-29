import * as THREE from "three";
import { OLIVE } from "../logo-data";
import { LOGO_SCALE } from "../geometry-space";
import type { CameraPose, Frame, Kit, OlivePose, StageSet } from "../types";
import { Embers } from "./grillades-braises";
import { BOTTOM, Steak, steakShadow, steakTop } from "./grillades-cote";
import { Fire } from "./grillades-feu";
import { Grill } from "./grillades-gril";
import { EmberLight } from "./grillades-lumiere";
import { bump, smooth } from "./grillades-outils";

/* Mise en place, dans le plan (x, z) ; +z vient vers la caméra. */
const GRILL_Y = 0.12;
const BAR = 0.066;
const STEP = 0.56;
const RADIUS = 2.3;
/** Direction des barreaux : du fond à droite vers l’avant à gauche. */
const BARS = new THREE.Vector2(-Math.sin(THREE.MathUtils.degToRad(32)), Math.cos(THREE.MathUtils.degToRad(32)));
const BED = new THREE.Vector4(0.05, -0.9, 0.12, 1.86);
/** Recentre la composition : l’os déborde à droite du gril. */
const SHIFT = new THREE.Vector3(-0.26, 0.04, 0);
const STEAK = { x: -0.62, z: 0.42, turn: 0.32, scale: 1.14 };
const STEAK_Y = GRILL_Y + BAR + BOTTOM * STEAK.scale - 0.012;

/* Partition, en p. */
const LANDING = 0.17;
const IMPACT = 0.285;
const CROSSING = 0.845;

const Y = new THREE.Vector3(0, 1, 0);

/** Les grillades : une côte de bœuf d’or sur un gril rond, au-dessus d’un lit de braises. */
export function createGrilladesSet(kit: Kit): StageSet {
  const group = new THREE.Group();
  const stage = new THREE.Group();
  stage.position.copy(SHIFT);
  group.add(stage);
  const light = new EmberLight(BED);
  const { uniforms } = light;

  // du repère du décor à celui de la côte
  const cos = Math.cos(STEAK.turn), sin = Math.sin(STEAK.turn);
  const toSteak = (x: number, z: number) =>
    [((x - STEAK.x) * cos - (z - STEAK.z) * sin) / STEAK.scale, ((x - STEAK.x) * sin + (z - STEAK.z) * cos) / STEAK.scale] as const;
  const shadow = (x: number, z: number) => steakShadow(...toSteak(x, z));

  const steak = new Steak(kit, light, { bars: new THREE.Vector2(BARS.x * cos - BARS.y * sin, BARS.x * sin + BARS.y * cos), step: 0.47 });
  const grill = new Grill(kit, light, { y: GRILL_Y, radius: RADIUS, bar: BAR, step: STEP, along: BARS, shadow });
  const embers = new Embers(kit, light, { bed: BED });
  const fire = new Fire(kit, light, { bed: BED, covered: shadow });
  steak.group.rotation.y = STEAK.turn;
  steak.group.scale.setScalar(STEAK.scale);
  stage.add(grill.mesh, steak.group, embers.group, fire.group);

  const lift = (p: number) => 2.3 * (1 - smooth(0.02, LANDING, p)) ** 1.4;

  // --- olive
  const oliveRadius = OLIVE.rx * LOGO_SCALE;
  const surface = (x: number, z: number) => STEAK_Y + steakTop(...toSteak(x, z)) * STEAK.scale;

  let clock = 0;

  return {
    group,
    ambience: {
      top: new THREE.Color(0.006, 0.0075, 0.019),
      bottom: new THREE.Color(0.0035, 0.0028, 0.0055),
      glow: new THREE.Color(0.03, 0.013, 0.006),
      exposure: 1,
    },
    update(p: number, frame: Frame) {
      clock = frame.time;
      uniforms.uTime.value = frame.time;
      stage.updateWorldMatrix(true, false);
      uniforms.uToSet.value.copy(stage.matrixWorld).invert();

      steak.group.position.set(STEAK.x, STEAK_Y + lift(p), STEAK.z);
      grill.cover.value = 1 - smooth(0, 1.1, lift(p));
      steak.sear.value = bump(LANDING - 0.012, LANDING + 0.012, 0.29, p);
      uniforms.uGild.value = THREE.MathUtils.lerp(-1, 7, smooth(IMPACT, IMPACT + 0.12, p));
      uniforms.uImpact.value.set(-0.9, surface(-0.9, 0.1), 0.1);

      const breath = 1 + 0.05 * Math.sin(frame.time * 0.9) + 0.03 * Math.sin(frame.time * 2.3 + 1);
      uniforms.uHeat.value = breath * (0.92 + 0.35 * bump(LANDING - 0.01, LANDING + 0.02, 0.32, p) + 0.9 * bump(CROSSING - 0.03, CROSSING + 0.015, 0.96, p)) * (1 - 0.55 * smooth(0.93, 1, p));
      fire.rate.value = 0.42 + 0.35 * bump(LANDING, LANDING + 0.03, 0.34, p) + 0.55 * bump(CROSSING - 0.02, CROSSING + 0.03, 0.97, p);
      fire.burst.value.set(THREE.MathUtils.clamp((p - LANDING) / 0.12, 0, 1), THREE.MathUtils.clamp((p - CROSSING) / 0.14, 0, 1));
      fire.burstAt.value[0].set(-0.5, GRILL_Y, 0.9);
      fire.burstAt.value[1].set(1.2, BED.y, 1.0);
    },
    camera(p: number, out: CameraPose) {
      const azimuth = THREE.MathUtils.lerp(-0.16, 0.16, p) + 0.012 * Math.sin(clock * 0.21);
      const elevation = 0.48 + 0.09 * Math.sin(p * Math.PI) + 0.008 * Math.sin(clock * 0.17 + 1);
      out.target.set(0, 0, 0);
      out.position
        .set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation))
        .multiplyScalar(13.2)
        .add(out.target);
    },
    olive(p: number, out: OlivePose) {
      const fall = Math.min(p / IMPACT, 1);
      const x = -0.3, z = 0.6;
      out.scale = 0.8;
      const rest = surface(x, z) + oliveRadius * out.scale;
      out.position.set(x * fall, THREE.MathUtils.lerp(7, rest, fall ** 1.6), z * fall);
      out.rotation.set(0, 0, 0);
      uniforms.uOlive.value.set(out.position.x, out.position.y, out.position.z, oliveRadius * out.scale);
      out.position.add(SHIFT);
    },
    dispose() {
      steak.dispose();
      grill.dispose();
      embers.dispose();
      fire.dispose();
    },
  };
}

void Y;
