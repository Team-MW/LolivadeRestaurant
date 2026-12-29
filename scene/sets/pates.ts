import * as THREE from "three";
import type { Kit, StageSet } from "../types";
import { fourchetteGeometry } from "./pates-fourchette";
import { matiereRubans, type EtatRubans } from "./pates-matiere";
import { CREUX, createRubans, NID, TOURS_POSE } from "./pates-rubans";

const { lerp, smoothstep, clamp } = THREE.MathUtils;
const TAU = Math.PI * 2;

/** Rotation de la fourchette, en tours : lente à l’arrivée, vive pendant l’enroulement, presque immobile à la pose. */
const rotation = (() => {
  const N = 256;
  const lent = (p: number) => 0.38 + 0.9 * (1 - smoothstep(p, 0, 0.12)) + 1.1 * smoothstep(p, 0.76, 1);
  const vif = (p: number) => smoothstep(p, 0.01, 0.17) * (1 - smoothstep(p, 0.31, 0.47));
  const cumul = (f: (p: number) => number) => {
    const t = new Float32Array(N + 1);
    for (let i = 1; i <= N; i++) t[i] = t[i - 1] + f((i - 0.5) / N) / N;
    return t;
  };
  const a = cumul(lent), b = cumul(vif);
  const milieu = Math.round(0.6 * N);
  const vitesse = (TOURS_POSE - a[milieu]) / b[milieu];
  return (p: number) => {
    const x = clamp(p, 0, 1) * N;
    const i = Math.min(Math.floor(x), N - 1);
    return (lerp(a[i], a[i + 1], x - i) + vitesse * lerp(b[i], b[i + 1], x - i)) * TAU;
  };
})();

export function createPatesSet(kit: Kit): StageSet {
  const group = new THREE.Group();
  const t0 = performance.now();
  const fourchetteG = fourchetteGeometry(kit.light ? 0.6 : 1);
  const t1 = performance.now();
  const rubans = createRubans(kit.light);
  console.warn("THREE build ms", (t1 - t0).toFixed(1), (performance.now() - t1).toFixed(1));

  const etat: EtatRubans = { uTheta: { value: 0 }, uTemps: { value: 0 }, uRelache: { value: 0 }, uForme: { value: 1 }, uVersNid: { value: new THREE.Matrix3() } };
  const axe = new THREE.Group();
  axe.rotation.set(-0.07, 0, -0.15);
  axe.position.y = 0.16;
  const fourchette = new THREE.Mesh(fourchetteG, kit.gold.make({ alloy: "jaune", roughness: 0.16, relief: 0.2, repeat: 0.3 }));
  const nid = new THREE.Mesh(rubans.geometry, matiereRubans(kit.gold, rubans, etat));
  nid.frustumCulled = false;
  const versVue = new THREE.Matrix4(), tour = new THREE.Matrix4();
  nid.onBeforeRender = (_renderer, _scene, camera) => {
    versVue.multiplyMatrices(camera.matrixWorldInverse, nid.matrixWorld).multiply(tour.makeRotationY(etat.uTheta.value));
    etat.uVersNid.value.setFromMatrix4(versVue).transpose();
  };
  axe.add(fourchette, nid);
  axe.updateMatrix();
  group.add(axe);

  return {
    group,
    ambience: { top: new THREE.Color(0.006, 0.008, 0.02), bottom: new THREE.Color(0.002, 0.002, 0.006), glow: new THREE.Color(0.02, 0.014, 0.008), exposure: 1 },
    update(p, frame) {
      etat.uTheta.value = rotation(p);
      etat.uTemps.value = frame.time;
      etat.uRelache.value = smoothstep(p, 0.72, 1);
      etat.uForme.value = smoothstep(p, 0.32, 0.47) * (1 - smoothstep(p, 0.74, 0.86));
      fourchette.rotation.y = etat.uTheta.value;
    },
    camera(p, out) {
      out.position.set(0, 2.6, 13);
      out.target.set(0, 0, 0);
    },
    olive(p, out) {
      const a = THREE.MathUtils.degToRad(CREUX.angle) + rotation(p) - TOURS_POSE * TAU;
      const lat = THREE.MathUtils.degToRad(CREUX.lat);
      const r = CREUX.rayon * Math.cos(lat);
      out.position.set(r * Math.sin(a), NID.centre + NID.haut * Math.sin(lat), r * Math.cos(a)).applyMatrix4(axe.matrix);
      out.rotation.set(0.35, a + 2.6, 0.5);
      out.scale = CREUX.echelle;
    },
    dispose() {
      fourchetteG.dispose();
      rubans.dispose();
    },
  };
}
