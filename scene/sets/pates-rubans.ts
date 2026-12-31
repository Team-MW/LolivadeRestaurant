import * as THREE from "three";
import { seeded } from "../random";
import { enroulerLeNid, type Brin, type Relief } from "./pates-depot";
import { TAU, type Meche } from "./pates-nid";

const { smoothstep, clamp, degToRad } = THREE.MathUtils;

/** Pas d’échantillonnage du fil libre, et nombre d’échantillons. */
const PAS_LIBRE = 0.2;
const CASES = 128;

/** Base cylindrique (radiale, azimutale, verticale) à l’angle donné. */
function versCylindre(angle: number, v: THREE.Vector3, out: THREE.Vector3) {
  const s = Math.sin(angle), k = Math.cos(angle);
  return out.set(v.x * s + v.z * k, v.x * k - v.z * s, v.y);
}

/**
 * Oriente un ruban le long d’un chemin : la face est transportée sans vrille, puis se couche
 * dans le sens des courbures. Un ruban plat plie sur sa face, jamais sur sa tranche.
 */
function orienter(points: THREE.Vector3[], depart: THREE.Vector3, souplesse: number): THREE.Vector3[] {
  const avant = new THREE.Vector3(), apres = new THREE.Vector3(), tangente = new THREE.Vector3();
  const n = depart.clone();
  return points.map((p, i) => {
    apres.subVectors(points[Math.min(i + 1, points.length - 1)], p).normalize();
    avant.subVectors(p, points[Math.max(i - 1, 0)]).normalize();
    if (i === 0) avant.copy(apres);
    if (i === points.length - 1) apres.copy(avant);
    tangente.addVectors(avant, apres).normalize();
    n.addScaledVector(avant.sub(apres), souplesse);
    n.addScaledVector(tangente, -n.dot(tangente)).normalize();
    return n.clone();
  });
}

/** Chemin commun d’une mèche avant l’enroulement, depuis son point de contact : une grande courbe calme. */
function filLibre(meche: Meche, alea: () => number) {
  const contact = degToRad(meche.contact);
  const depart = new THREE.Vector3(-Math.cos(contact), 0, Math.sin(contact));
  const vers = new THREE.Vector3(...meche.vers).normalize();
  const phases = [alea() * TAU, alea() * TAU];
  const points: THREE.Vector3[] = [];
  const point = new THREE.Vector3(), dir = new THREE.Vector3();
  for (let i = 0; i < CASES; i++) {
    points.push(point.clone());
    const u = i * PAS_LIBRE;
    const ample = smoothstep(u, 0, 2.5);
    dir.copy(depart).lerp(vers, smoothstep(u, 0.1, meche.virage));
    dir.y += Math.sin((u / 6.4) * TAU + phases[0]) * 0.34 * ample;
    dir.z += Math.sin((u / 8.3) * TAU + phases[1]) * 0.22 * ample;
    point.addScaledVector(dir.normalize(), PAS_LIBRE);
  }
  return { points, normales: orienter(points, new THREE.Vector3(Math.sin(contact), 0, Math.cos(contact)), 1.2) };
}

/** Moyenne glissante, en boucle sur l’angle, bornée sur la latitude. */
function flouter(source: Float32Array<ArrayBuffer>, l: number, h: number, r: number) {
  const passe = (src: Float32Array<ArrayBuffer>, longueur: number, autres: number, pas: number, saut: number, boucle: boolean) => {
    const out = new Float32Array(src.length), ligne = new Float32Array(longueur + 2 * r + 1), norme = 1 / (2 * r + 1);
    for (let k = 0; k < autres; k++) {
      for (let i = 0; i < ligne.length; i++) {
        const j = i - r;
        ligne[i] = src[k * saut + (boucle ? (j + longueur) % longueur : clamp(j, 0, longueur - 1)) * pas];
      }
      let somme = 0;
      for (let i = 0; i < 2 * r + 1; i++) somme += ligne[i];
      for (let i = 0; i < longueur; i++) {
        out[k * saut + i * pas] = somme * norme;
        somme += ligne[i + 2 * r + 1] - ligne[i];
      }
    }
    return out;
  };
  let t = source;
  for (let n = 0; n < 2; n++) t = passe(passe(t, l, h, 1, l, true), h, l, l, 1, false);
  return t;
}

/** Le relief flouté serré (R) et large (G) : le shader y lit les ombres de contact entre rubans. */
function texturerRelief({ hauteurs, large: l, haut: h }: Relief) {
  const flous = [2, 9].map((r) => new Uint32Array(flouter(hauteurs, l, h, Math.round((r * l) / 512)).buffer));
  const data = new Uint16Array(l * h * 2);
  // flottant vers demi-flottant : pour des distances, toutes positives et de l’ordre de l’unité, un décalage suffit
  for (let i = 0; i < l * h; i++) {
    data[i * 2] = (flous[0][i] >> 13) - 0x1c000;
    data[i * 2 + 1] = (flous[1][i] >> 13) - 0x1c000;
  }
  const texture = new THREE.DataTexture(data, l, h, THREE.RGFormat, THREE.HalfFloatType, undefined, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearFilter);
  texture.needsUpdate = true;
  return texture;
}

function texturer(data: Float32Array<ArrayBuffer>, l: number, h: number) {
  const texture = new THREE.DataTexture(data, l, h, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;
  return texture;
}

/** Section rectangulaire : quatre coins par anneau, la tranche est arrondie dans le shader. */
function gaine(anneaux: number) {
  const coins: number[] = [], index: number[] = [];
  for (let i = 0; i < anneaux; i++) {
    coins.push(i, -1, 1, i, 1, 1, i, 1, -1, i, -1, -1);
    if (i === 0) continue;
    for (let c = 0; c < 4; c++) {
      const a = (i - 1) * 4 + c, b = (i - 1) * 4 + ((c + 1) % 4);
      index.push(a, b, b + 4, a, b + 4, a + 4);
    }
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(coins, 3));
  geometry.setIndex(index);
  return geometry;
}

export interface Rubans {
  geometry: THREE.InstancedBufferGeometry;
  /** Deux lignes par ruban : (r, angle, y) puis la normale en base cylindrique. */
  nid: THREE.DataTexture;
  /** Trois lignes par ruban : position, tangente, normale du fil libre depuis le contact. */
  libre: THREE.DataTexture;
  relief: THREE.DataTexture;
  anneaux: number;
  cases: number;
  pasLibre: number;
  dispose(): void;
}

/** Tout le mouvement est cuit une fois dans des textures ; le shader n’a plus qu’à y lire où en est chaque anneau. */
export function createRubans(leger: boolean): Rubans {
  const alea = seeded(733);
  const { brins, relief, anneaux } = enroulerLeNid(leger);
  const total = brins.length;

  const nid = new Float32Array(anneaux * total * 2 * 4);
  const libre = new Float32Array(CASES * total * 3 * 4);
  const iRuban = new Float32Array(total * 4);
  const iPose = new Float32Array(total * 4);
  const iTeinte = new Float32Array(total * 4);
  const iBrin = new Float32Array(total * 2);

  const clair = new THREE.Color(0xf3d58c), jaune = new THREE.Color(0xe7bf6c), teinte = new THREE.Color();
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  let commun: ReturnType<typeof filLibre> | null = null;
  let precedente: Brin | null = null;

  brins.forEach((brin, ordre) => {
    // les brins de surface passent en premier : le cœur, caché, n’est pas ombré pour rien
    const rang = total - 1 - ordre;
    const { meche, voie, demi, graine, debut, tours, fin } = brin;
    const contact = degToRad(meche.contact);
    if (precedente?.meche !== meche) commun = filLibre(meche, alea);
    precedente = brin;
    const { points, normales } = commun!;

    // le nid, ramené dans le repère tournant de la fourchette, sans saut d’angle
    let longueur = 0;
    let precedent = contact - debut;
    for (let i = 0; i < anneaux; i++) {
      const p = brin.points[i];
      if (i > 0) longueur += p.distanceTo(brin.points[i - 1]);
      let angle = Math.atan2(p.x, p.z);
      angle += Math.round((precedent - angle) / TAU) * TAU;
      precedent = angle;
      versCylindre(angle, brin.normales[i], w);
      const o = (rang * 2 * anneaux + i) * 4;
      nid.set([Math.hypot(p.x, p.z), angle, p.y, 0], o);
      nid.set([w.x, w.y, w.z, 0], o + anneaux * 4);
    }

    // le brin libre est décalé dans le plan de la mèche, qui s’ouvre avec la distance
    const cote = voie - (meche.brins - 1) / 2;
    const montant = Math.sign(w.crossVectors(points[1], normales[0]).y);
    const jeu = [alea() * TAU, alea() * TAU];
    const chemin = points.map((c, i) => {
      const u = i * PAS_LIBRE;
      v.subVectors(points[Math.min(i + 1, CASES - 1)], points[Math.max(i - 1, 0)]).normalize().cross(normales[i]);
      const ouverture = 1 + 0.06 * u + 0.35 * Math.sin(u * 0.55 + graine) * smoothstep(u, 0, 3);
      const p = c.clone().addScaledVector(v, cote * demi * 2 * ouverture * montant);
      p.y -= cote * demi * 2;
      return p.addScaledVector(normales[i], 0.05 * Math.sin(u * 0.9 + jeu[0]) * smoothstep(u, 0, 2));
    });
    for (let i = 0; i < CASES; i++) {
      const u = i * PAS_LIBRE;
      v.subVectors(chemin[Math.min(i + 1, CASES - 1)], chemin[Math.max(i - 1, 0)]).normalize();
      const torsion = (0.75 * Math.sin(u * 0.72 + graine) + 0.25 * Math.sin(u * 1.1 + jeu[1])) * smoothstep(u, 0.2, 3);
      const o = (rang * 3 * CASES + i) * 4;
      versCylindre(contact, chemin[i], w).toArray(libre, o);
      versCylindre(contact, v, w).toArray(libre, o + CASES * 4);
      versCylindre(contact, w.copy(normales[i]).applyAxisAngle(v, torsion), w).toArray(libre, o + CASES * 8);
    }

    iRuban.set([rang, demi, longueur, graine + voie * 0.35], rang * 4);
    iPose.set([contact, debut, tours, fin / (anneaux - 1)], rang * 4);
    iBrin.set([voie, meche.tient ? 1 : 0], rang * 2);
    teinte.lerpColors(jaune, clair, alea()).multiplyScalar(0.9 + 0.14 * alea()).toArray(iTeinte, rang * 4);
    iTeinte[rang * 4 + 3] = 0.78 + 0.5 * alea(); // chacun son satin
  });

  const geometry = gaine(anneaux);
  geometry.instanceCount = total;
  geometry.setAttribute("iRuban", new THREE.InstancedBufferAttribute(iRuban, 4));
  geometry.setAttribute("iPose", new THREE.InstancedBufferAttribute(iPose, 4));
  geometry.setAttribute("iTeinte", new THREE.InstancedBufferAttribute(iTeinte, 4));
  geometry.setAttribute("iBrin", new THREE.InstancedBufferAttribute(iBrin, 2));

  const textures = { nid: texturer(nid, anneaux, total * 2), libre: texturer(libre, CASES, total * 3), relief: texturerRelief(relief) };
  return {
    geometry,
    ...textures,
    anneaux,
    cases: CASES,
    pasLibre: PAS_LIBRE,
    dispose() {
      geometry.dispose();
      Object.values(textures).forEach((t) => t.dispose());
    },
  };
}
