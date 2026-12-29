import * as THREE from "three";
import type { CameraPose, Frame, Kit, OlivePose, StageSet } from "../types";
import { Embers } from "./grillades-braises";
import { BOTTOM, Steak, steakShadow, steakTop } from "./grillades-cote";
import { Fire } from "./grillades-feu";
import { Grill } from "./grillades-gril";
import { EmberLight } from "./grillades-lumiere";
import { OLIVE_RADIUS, OlivePath, SCORE } from "./grillades-olive";
import { bump, smooth } from "./grillades-outils";

const { clamp, degToRad, lerp } = THREE.MathUtils;

/* Mise en place, dans le plan (x, z) ; +z vient vers la caméra. */
const GRILL_Y = 0.12;
const BAR = 0.066;
const STEP = 0.6;
const RADIUS = 2.38;
/** Direction des barreaux : du fond à droite vers l’avant à gauche. */
const ALONG = new THREE.Vector2(-Math.sin(degToRad(32)), Math.cos(degToRad(32)));
const BED = new THREE.Vector4(0.05, -0.9, 0.12, 1.86);
/** Recentre la composition : l’os déborde à droite du gril. */
const SHIFT = new THREE.Vector3(-0.3, 0.04, 0);
const STEAK = { x: -0.5, z: 0.4, turn: 0.32, scale: 1.1 };
const STEAK_Y = GRILL_Y + BAR + BOTTOM * STEAK.scale - 0.012;

/** Instant où la viande touche le gril. */
const SETTLE = 0.17;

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
  const toX = (x: number, z: number) => ((x - STEAK.x) * cos - (z - STEAK.z) * sin) / STEAK.scale;
  const toZ = (x: number, z: number) => ((x - STEAK.x) * sin + (z - STEAK.z) * cos) / STEAK.scale;
  const shadow = (x: number, z: number) => steakShadow(toX(x, z), toZ(x, z));
  const surface = (x: number, z: number) => STEAK_Y + steakTop(toX(x, z), toZ(x, z)) * STEAK.scale;

  const steak = new Steak(kit, light, {
    bars: new THREE.Vector2(ALONG.x * cos - ALONG.y * sin, ALONG.x * sin + ALONG.y * cos),
    along: ALONG,
    barStep: STEP,
    markStep: 0.47,
  });
  steak.group.rotation.y = STEAK.turn;
  steak.group.scale.setScalar(STEAK.scale);
  const grill = new Grill(kit, light, { y: GRILL_Y, radius: RADIUS, bar: BAR, step: STEP, along: ALONG, shadow });
  const embers = new Embers(kit, light, { bed: BED });
  const fire = new Fire(kit, light, { bed: BED, along: ALONG, step: STEP, covered: shadow });
  stage.add(grill.mesh, steak.group, embers.group, fire.group);

  const path = new OlivePath({
    from: new THREE.Vector3(0, 7, 0).sub(SHIFT),
    to: new THREE.Vector3(0, -7, 0).sub(SHIFT),
    rest: new THREE.Vector2(-0.12, 0.36),
    along: ALONG,
    gap: 2.5 * STEP,
    edge: 1.05,
    barsY: GRILL_Y + BAR,
    bedY: BED.y,
    surface,
  });
  uniforms.uImpact.value.copy(path.impact).setY(surface(path.impact.x, path.impact.z));
  fire.burstAt.value[0].set(STEAK.x + 0.25, GRILL_Y, STEAK.z + 0.5);
  fire.burstAt.value[1].copy(path.crossing);

  const pixels = new THREE.Vector2();
  const passing: OlivePose = { position: new THREE.Vector3(), rotation: new THREE.Euler(), scale: 1 };
  let clock = 0;

  return {
    group,
    ambience: {
      top: new THREE.Color(0.006, 0.0075, 0.019),
      bottom: new THREE.Color(0.0035, 0.0028, 0.0055),
      glow: new THREE.Color(0.024, 0.01, 0.0045),
      exposure: 1,
    },
    update(p: number, frame: Frame) {
      clock = frame.time;
      uniforms.uTime.value = clock;
      stage.updateWorldMatrix(true, false);
      uniforms.uToSet.value.copy(stage.matrixWorld).invert();

      // la viande descend de la nuit, se pose, et le fer marque
      const lift = 4.7 * (1 - smooth(0, SETTLE, p)) ** 1.35;
      steak.group.position.set(STEAK.x, STEAK_Y + lift, STEAK.z);
      grill.cover.value = 1 - smooth(0, 1.1, lift);
      steak.sear.value = bump(SETTLE - 0.012, SETTLE + 0.012, SCORE.impact, p);
      // l’or jaillit du point de contact, puis gagne l’os
      const spread = clamp((p - SCORE.impact) / 0.12, 0, 1);
      uniforms.uGild.value = lerp(-0.35, 7, spread ** 1.15);
      // l’olive ombre la viande et ravive les braises
      path.pose(p, passing);
      const { x, y, z } = passing.position;
      uniforms.uOlive.value.set(x, y, z, OLIVE_RADIUS * passing.scale);

      fire.pixel.value = Math.tan(degToRad(14)) / kit.renderer.getDrawingBufferSize(pixels).y;
      const settling = bump(SETTLE - 0.01, SETTLE + 0.02, 0.32, p);
      const crossing = bump(SCORE.embers - 0.025, SCORE.embers + 0.012, 0.96, p);
      const breath = 1 + 0.05 * Math.sin(clock * 0.9) + 0.03 * Math.sin(clock * 2.3 + 1);
      uniforms.uHeat.value = breath * (0.92 + 0.3 * settling + 0.75 * crossing) * (1 - 0.6 * smooth(0.92, 1, p));
      fire.rate.value = 0.6 + 0.2 * settling + 0.4 * crossing;
      const crackle = bump(SCORE.embers, SCORE.embers + 0.03, 0.98, p);
      fire.burst.value.set(clamp((p - SETTLE) / 0.12, 0, 1), clamp((p - SCORE.embers) / 0.13, 0, 1), crackle);
      fire.flash.value = bump(SCORE.embers - 0.022, SCORE.embers + 0.004, SCORE.embers + 0.045, p);
    },
    camera(p: number, out: CameraPose) {
      const azimuth = lerp(-0.17, 0.11, p) + 0.012 * Math.sin(clock * 0.21);
      const elevation = 0.48 + 0.09 * Math.sin(p * Math.PI) + 0.008 * Math.sin(clock * 0.17 + 1);
      out.target.set(0, 0, 0);
      out.position
        .set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation))
        .multiplyScalar(13.6);
    },
    olive(p: number, out: OlivePose) {
      path.pose(p, out);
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
