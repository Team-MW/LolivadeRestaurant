import * as THREE from "three";
import type { Kit, StageSet } from "../types";
import { fourchetteGeometry } from "./pates-fourchette";
import { matiereFourchette, matiereRubans, type EtatRubans } from "./pates-matiere";
import { centreOlive, CREUX, INCLINAISON, TAU, TOURS_POSE } from "./pates-nid";
import { createRubans } from "./pates-rubans";

const { lerp, smoothstep, clamp } = THREE.MathUtils;
const HAUT = new THREE.Vector3(0, 1, 0);

/**
 * Rotation de la fourchette, en tours : lente à l’arrivée, vive pendant l’enroulement, presque immobile à la pose,
 * puis à rebours pour dérouler le nid.
 */
const rotation = (() => {
  const N = 256;
  const cumul = (f: (p: number) => number) => {
    const t = new Float32Array(N + 1);
    for (let i = 1; i <= N; i++) t[i] = t[i - 1] + f((i - 0.5) / N) / N;
    return t;
  };
  const lent = cumul((p) => 0.38 + 0.9 * (1 - smoothstep(p, 0, 0.12)));
  const vif = cumul((p) => smoothstep(p, 0.01, 0.17) * (1 - smoothstep(p, 0.31, 0.47)));
  const rebours = cumul((p) => smoothstep(p, 0.7, 0.82) * (1 - 0.7 * smoothstep(p, 0.88, 1)));
  const pose = Math.round(0.6 * N);
  const vitesse = (TOURS_POSE - lent[pose]) / vif[pose];
  const tours = lent.map((l, i) => l + vitesse * vif[i] - (1.8 * rebours[i]) / rebours[N]);
  return (p: number) => {
    const x = clamp(p, 0, 1) * N;
    const i = Math.min(Math.floor(x), N - 1);
    return lerp(tours[i], tours[i + 1], x - i) * TAU;
  };
})();

/** L’olive touche le nid quand son creux passe devant nous, presque un tour avant la pose. */
const CHUTE = (() => {
  const cible = (TOURS_POSE - 0.87) * TAU;
  let a = 0.1, b = 0.45;
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (rotation(m) < cible) a = m;
    else b = m;
  }
  return { contact: a, depart: 0.765 };
})();

export function createPatesSet(kit: Kit): StageSet {
  const { gold, light } = kit;
  const group = new THREE.Group();
  const etat: EtatRubans = {
    uTheta: { value: 0 },
    uTemps: { value: 0 },
    uRelache: { value: 0 },
    uForme: { value: 0 },
    uVersNid: { value: new THREE.Matrix3() },
  };

  // légèrement penchée, le manche vers la droite et vers le fond : la tête prend la lumière du haut
  const axe = new THREE.Group();
  axe.rotation.copy(INCLINAISON);
  axe.position.y = 0.46;
  axe.updateMatrix();
  group.add(axe);

  const t0 = performance.now();
  const metal = fourchetteGeometry(light ? 0.6 : 1);
  const t1 = performance.now();
  const fourchette = new THREE.Mesh(metal, matiereFourchette(gold, etat));
  const rubans = createRubans(light);
  console.warn("THREE build ms", (t1 - t0).toFixed(1), (performance.now() - t1).toFixed(1));
  const nid = new THREE.Mesh(rubans.geometry, matiereRubans(gold, rubans, etat));
  nid.frustumCulled = false; // les sommets sont placés par le shader
  const versVue = new THREE.Matrix4(), tour = new THREE.Matrix4();
  nid.onBeforeRender = (_renderer, _scene, camera) => {
    versVue.multiplyMatrices(camera.matrixWorldInverse, nid.matrixWorld).multiply(tour.makeRotationY(etat.uTheta.value));
    etat.uVersNid.value.setFromMatrix4(versVue).transpose();
  };
  axe.add(fourchette, nid);

  // --- olive
  let temps = 0;
  const nichee = centreOlive(new THREE.Vector3());
  const couchee = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35, 2.6, 0.9));
  const culbute = new THREE.Vector3(0.9, 0.2, -0.4).normalize(), roue = new THREE.Vector3(0.2, 0.1, -1).normalize();
  const point = new THREE.Vector3(), porte = new THREE.Vector3(), roulis = new THREE.Quaternion(), lacet = new THREE.Quaternion();
  /** À la pose, l’ensemble oscille à peine, comme suspendu. */
  const angle = (p: number) => rotation(p) + 0.08 * Math.sin(temps * 0.42) * smoothstep(p, 0.42, 0.52) * (1 - smoothstep(p, 0.66, 0.74));
  /** Sa place dans le nid : elle s’y enfonce en tombant, puis les rubans la portent vers l’extérieur. */
  const surLeNid = (p: number, out: THREE.Vector3) => {
    const enfoncee = 0.13 * (1 - smoothstep(p, CHUTE.contact, CHUTE.contact + 0.11));
    out.copy(nichee).multiply(point.set(1 - enfoncee, 1, 1 - enfoncee));
    return out.applyAxisAngle(HAUT, angle(p) - TOURS_POSE * TAU).applyMatrix4(axe.matrix);
  };
  /** Elle tourne avec le nid qui la porte (`suivi`), et sur elle-même tant qu’elle tombe. */
  const tourner = (p: number, suivi: number, axeTour: THREE.Vector3, tours: number, out: THREE.Euler) => {
    lacet.setFromAxisAngle(HAUT, (angle(p) - TOURS_POSE * TAU) * suivi);
    out.setFromQuaternion(roulis.setFromAxisAngle(axeTour, tours).multiply(couchee).premultiply(lacet));
  };

  return {
    group,
    ambience: {
      top: new THREE.Color(0.006, 0.008, 0.02),
      bottom: new THREE.Color(0.002, 0.002, 0.006),
      glow: new THREE.Color(0.02, 0.014, 0.008),
      exposure: 1,
    },
    update(p, frame) {
      temps = frame.time;
      etat.uTheta.value = angle(p);
      etat.uTemps.value = temps;
      etat.uRelache.value = clamp((p - 0.72) / 0.28, 0, 1);
      etat.uForme.value = smoothstep(p, 0.32, 0.47) * (1 - smoothstep(p, 0.715, 0.8));
      fourchette.rotation.y = etat.uTheta.value;
    },
    camera(p, out) {
      const azimut = lerp(-0.13, 0.13, smoothstep(p, 0, 1));
      const elevation = lerp(0.235, 0.165, smoothstep(p, 0, 1));
      const distance = 12.4 + 0.7 * (1 - smoothstep(p, 0, 0.4) + smoothstep(p, 0.75, 1));
      out.target.set(0, 0, 0);
      out.position.set(Math.sin(azimut) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimut) * Math.cos(elevation)).multiplyScalar(distance);
    },
    olive(p, out) {
      const { contact, depart } = CHUTE;
      if (p < depart) {
        // elle tombe devant la fourchette, puis le nid l’attrape au vol et l’emporte
        const t = Math.min(p / contact, 1);
        surLeNid(Math.max(p, contact), porte);
        surLeNid(contact, out.position);
        out.position.set(out.position.x * smoothstep(t, 0.1, 1), lerp(7, out.position.y, t ** 1.2), out.position.z * smoothstep(t, 0, 0.55) + 0.5 * Math.sin(t * Math.PI));
        out.position.lerp(porte, smoothstep(p, contact - 0.03, contact + 0.012));
        tourner(Math.max(p, contact), 1, culbute, Math.max(0, contact - p) * 16, out.rotation);
      } else {
        // les rubans s’ouvrent : elle glisse vers nous sur son élan, puis tombe
        const t = (p - depart) / (1 - depart);
        const elan = depart + 0.02 * (1 - Math.exp((depart - p) / 0.02));
        surLeNid(elan, out.position);
        const y = out.position.y;
        out.position.multiplyScalar(1 + 0.4 * smoothstep(t, 0, 0.3));
        out.position.y = lerp(y, -7, t ** 1.7);
        // elle fait la roue, de profil : vue par le bout, une olive ne serait qu’une bille
        tourner(elan, 1 - smoothstep(t, 0, 0.15), roue, t * 5, out.rotation);
      }
      out.scale = lerp(1, CREUX.echelle, smoothstep(p, 0.05, contact) * (1 - smoothstep(p, depart, 1)));
    },
    dispose() {
      metal.dispose();
      rubans.dispose();
    },
  };
}
