import * as THREE from "three";

const { lerp, smoothstep, clamp } = THREE.MathUtils;
const TAU = Math.PI * 2;
const HAUT = new THREE.Vector3(0, 1, 0);

/** Générateur déterministe : le même nid à chaque visite. */
export function alea(graine: number) {
  let etat = graine;
  return () => {
    etat = (etat * 16807) % 2147483647;
    return (etat - 1) / 2147483646;
  };
}

/** Une mèche : quelques rubans parallèles qui suivent le même chemin, comme une poignée de tagliatelles. */
interface Meche {
  /** Angle (degrés, 0 = face à nous, 90 = droite) où le fil libre rejoint le nid. */
  contact: number;
  /** Instant du premier contact et durée d’enroulement, en tours de fourchette. */
  debut: number;
  tours: number;
  /** Hauteur sur les dents, du premier au dernier tour. */
  y: [number, number];
  /** Inclinaison des boucles, et angle où elles sont au plus haut. */
  pente: number;
  sommet: number;
  brins: number;
  largeur: number;
  /** D’où vient le fil : direction lointaine, et longueur du virage pour s’y raccorder. */
  vers: [number, number, number];
  virage: number;
  /** Longueurs des bouts laissés libres, un par brin (cyclique). */
  bouts: number[];
}

export const TOURS_POSE = 3;

/** Quatre fleuves de rubans : haut gauche, gauche, haut droite, droite. */
const HG: [number, number, number] = [-0.62, 0.78, 0.05];
const G: [number, number, number] = [-1, 0.02, 0.12];
const HD: [number, number, number] = [0.6, 0.8, -0.1];
const D: [number, number, number] = [1, 0.0, 0.05];

/** Ordre d’enroulement : du cœur vers la surface. */
const MECHES: Meche[] = [
  { contact: 170, debut: 0.45, tours: 1.4, y: [-1.55, -1.3], pente: 0.2, sommet: 60, brins: 4, largeur: 0.19, vers: D, virage: 3.5, bouts: [0.2] },
  { contact: -35, debut: 0.5, tours: 1.4, y: [-0.25, 0.0], pente: 0.18, sommet: 100, brins: 4, largeur: 0.19, vers: HG, virage: 4, bouts: [0.2] },
  { contact: -20, debut: 0.55, tours: 1.45, y: [-0.95, -0.7], pente: 0.24, sommet: 80, brins: 4, largeur: 0.19, vers: G, virage: 4, bouts: [0.2] },
  { contact: 185, debut: 0.6, tours: 1.45, y: [-0.45, -0.15], pente: 0.26, sommet: 95, brins: 4, largeur: 0.19, vers: HD, virage: 3.5, bouts: [0.2] },
  { contact: -50, debut: 0.7, tours: 1.45, y: [-1.6, -1.4], pente: 0.2, sommet: 110, brins: 4, largeur: 0.19, vers: G, virage: 4, bouts: [0.3] },
  { contact: 160, debut: 0.75, tours: 1.5, y: [-1.05, -0.8], pente: 0.28, sommet: 70, brins: 4, largeur: 0.19, vers: D, virage: 4, bouts: [0.3] },
  { contact: -30, debut: 0.85, tours: 1.5, y: [-0.4, 0.1], pente: 0.22, sommet: 105, brins: 4, largeur: 0.19, vers: HG, virage: 2.8, bouts: [0.3] },
  { contact: 190, debut: 0.9, tours: 1.5, y: [-1.4, -1.6], pente: 0.24, sommet: 90, brins: 4, largeur: 0.19, vers: D, virage: 4, bouts: [0.4] },
  { contact: -45, debut: 0.95, tours: 1.5, y: [-0.8, -1.0], pente: 0.36, sommet: 130, brins: 4, largeur: 0.2, vers: G, virage: 4.5, bouts: [0.5, 0.4] },
  { contact: 175, debut: 1.0, tours: 1.5, y: [-0.3, -0.35], pente: 0.36, sommet: 55, brins: 4, largeur: 0.2, vers: HD, virage: 2.6, bouts: [0.4, 0.6] },
  { contact: -25, debut: 1.05, tours: 1.5, y: [-1.25, -1.35], pente: 0.36, sommet: 85, brins: 4, largeur: 0.2, vers: G, virage: 4.5, bouts: [0.6, 1.5] },
  { contact: 165, debut: 1.1, tours: 1.5, y: [-0.7, -0.55], pente: 0.44, sommet: 110, brins: 4, largeur: 0.2, vers: HD, virage: 3.2, bouts: [0.5] },
  { contact: -40, debut: 1.15, tours: 1.5, y: [-0.1, 0.12], pente: 0.24, sommet: 120, brins: 3, largeur: 0.19, vers: HG, virage: 2.8, bouts: [0.4] },
  { contact: 180, debut: 1.2, tours: 1.5, y: [-1.2, -1.3], pente: 0.42, sommet: 40, brins: 4, largeur: 0.2, vers: D, virage: 4, bouts: [1.9, 0.6, 1.2] },
  { contact: -55, debut: 1.25, tours: 1.5, y: [-0.65, -0.75], pente: 0.5, sommet: 75, brins: 4, largeur: 0.2, vers: G, virage: 4, bouts: [0.6, 2.1, 0.5] },
  { contact: 195, debut: 1.3, tours: 1.5, y: [-0.35, -0.2], pente: 0.34, sommet: 100, brins: 3, largeur: 0.2, vers: HD, virage: 2.6, bouts: [0.5] },
  { contact: -30, debut: 1.35, tours: 1.5, y: [-1.45, -1.55], pente: 0.3, sommet: 95, brins: 4, largeur: 0.2, vers: G, virage: 4.5, bouts: [2.2, 0.6, 1.6] },
  { contact: 170, debut: 1.35, tours: 1.52, y: [-0.95, -0.9], pente: 0.52, sommet: 130, brins: 3, largeur: 0.2, vers: D, virage: 3.6, bouts: [0.6, 1.4] },
  { contact: -45, debut: 1.4, tours: 1.5, y: [-0.3, -0.1], pente: 0.4, sommet: 70, brins: 3, largeur: 0.2, vers: HG, virage: 3, bouts: [0.5] },
  { contact: -35, debut: 1.42, tours: 1.5, y: [-1.0, -1.1], pente: 0.46, sommet: 105, brins: 4, largeur: 0.2, vers: G, virage: 4.2, bouts: [2.4, 0.7, 1.7] },
];

/** Le nid : hauteur sur les dents, et silhouette (demi-axes largeur / profondeur) du bas vers le haut. */
const NID = { bas: -1.98, haut: 0.46 };
const GALBE: [number, number][] = [[0.66, 0.4], [1.0, 0.82], [1.22, 1.1], [1.34, 1.25], [1.36, 1.27], [1.28, 1.16], [1.08, 0.88], [0.78, 0.48]];

function galbe(y: number, axe: 0 | 1) {
  const x = clamp((y - NID.bas) / (NID.haut - NID.bas), 0, 1) * (GALBE.length - 1);
  const i = Math.min(Math.floor(x), GALBE.length - 2);
  const t = x - i;
  const p = (k: number) => GALBE[clamp(k, 0, GALBE.length - 1)][axe];
  const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

/** Rayon du nid autour des dents. `rang` : 0 contre le métal, 1 en surface. */
function rayon(phi: number, y: number, rang: number) {
  const serre = lerp(0.58, 1, rang);
  const a = Math.max(0.64, galbe(y, 0) * serre);
  const b = Math.max(0.26, galbe(y, 1) * serre);
  return 1 / Math.hypot(Math.sin(phi) / a, Math.cos(phi) / b);
}

/** Base cylindrique (radiale, azimutale, verticale) vers le repère cartésien, et retour. */
const versCartesien = (phi: number, c: THREE.Vector3, out: THREE.Vector3) => {
  const s = Math.sin(phi), k = Math.cos(phi);
  return out.set(c.x * s + c.y * k, c.z, c.x * k - c.y * s);
};
const versCylindre = (phi: number, v: THREE.Vector3, out: THREE.Vector3) => {
  const s = Math.sin(phi), k = Math.cos(phi);
  return out.set(v.x * s + v.z * k, v.x * k - v.z * s, v.y);
};

/**
 * Oriente un ruban le long d’un chemin : la face est transportée sans vrille, puis se couche
 * dans le sens des courbures. Un ruban plat plie sur sa face, jamais sur sa tranche.
 */
function orienter(points: THREE.Vector3[], depart: THREE.Vector3, souplesse: number): THREE.Vector3[] {
  const normales: THREE.Vector3[] = [];
  const t0 = new THREE.Vector3(), t1 = new THREE.Vector3(), courbure = new THREE.Vector3();
  const n = depart.clone();
  for (let i = 0; i < points.length; i++) {
    const a = points[Math.max(i - 1, 0)], b = points[i], c = points[Math.min(i + 1, points.length - 1)];
    t0.subVectors(b, a).normalize();
    t1.subVectors(c, b).normalize();
    if (i === 0) t0.copy(t1);
    if (i === points.length - 1) t1.copy(t0);
    const tangente = t0.clone().add(t1).normalize();
    courbure.subVectors(t0, t1).multiplyScalar(souplesse);
    n.add(courbure);
    n.addScaledVector(tangente, -n.dot(tangente)).normalize();
    normales.push(n.clone());
  }
  return normales;
}

export interface Rubans {
  geometry: THREE.InstancedBufferGeometry;
  /** Deux lignes par ruban : (r, φ, y) puis la normale en base cylindrique. */
  nid: THREE.DataTexture;
  /** Trois lignes par ruban : position, tangente, normale du fil libre depuis le contact. */
  libre: THREE.DataTexture;
  /** Le nid déroulé autour de la fourchette : rayon de surface, flou serré (R) et large (G). Sert aux ombres de contact. */
  relief: THREE.DataTexture;
  anneaux: number;
  pasLibre: number;
  dispose(): void;
}

export const RELIEF = { bas: -2.4, haut: 0.9 };

/** Moyenne glissante, en boucle sur l’angle, bornée sur la hauteur. */
function flouter(source: Float32Array, l: number, h: number, rayonX: number, rayonY: number) {
  const passe = (src: Float32Array, longueur: number, autres: number, pas: number, saut: number, r: number, boucle: boolean) => {
    const out = new Float32Array(src.length);
    const at = (i: number) => (boucle ? (i + longueur) % longueur : clamp(i, 0, longueur - 1));
    for (let k = 0; k < autres; k++) {
      let somme = 0;
      for (let i = -r; i <= r; i++) somme += src[k * saut + at(i) * pas];
      for (let i = 0; i < longueur; i++) {
        out[k * saut + i * pas] = somme / (2 * r + 1);
        somme += src[k * saut + at(i + r + 1) * pas] - src[k * saut + at(i - r) * pas];
      }
    }
    return out;
  };
  let t = source;
  for (let n = 0; n < 2; n++) t = passe(passe(t, l, h, 1, l, rayonX, true), h, l, l, 1, rayonY, false);
  return t;
}

/** Peint chaque ruban posé dans le plan (angle, hauteur), en ne gardant que la couche du dessus. */
function cuireRelief(peindre: (toucher: (r: number, phi: number, y: number) => void, l: number, h: number) => void, leger: boolean) {
  const l = leger ? 256 : 512, h = leger ? 128 : 256;
  const surface = new Float32Array(l * h).fill(0.35);
  peindre((r, phi, y) => {
    const j = Math.floor(((y - RELIEF.bas) / (RELIEF.haut - RELIEF.bas)) * h);
    if (j < 0 || j >= h) return;
    const x = phi / TAU;
    const o = j * l + (Math.floor((x - Math.floor(x)) * l) % l);
    if (r > surface[o]) surface[o] = r;
  }, l, h);
  const k = leger ? 0.5 : 1;
  const serre = flouter(surface, l, h, Math.round(2 * k), Math.round(3 * k));
  const large = flouter(surface, l, h, Math.round(8 * k), Math.round(10 * k));
  const data = new Uint16Array(l * h * 2);
  for (let i = 0; i < l * h; i++) {
    data[i * 2] = THREE.DataUtils.toHalfFloat(serre[i]);
    data[i * 2 + 1] = THREE.DataUtils.toHalfFloat(large[i]);
  }
  const texture = new THREE.DataTexture(data, l, h, THREE.RGFormat, THREE.HalfFloatType, undefined, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearFilter);
  texture.needsUpdate = true;
  return texture;
}

const PAS_LIBRE = 0.1;
const LONGUEUR_LIBRE = 25.6;

export function createRubans(leger: boolean): Rubans {
  const rand = alea(20417);
  const anneaux = leger ? 112 : 168;
  const cases = Math.round(LONGUEUR_LIBRE / PAS_LIBRE);
  const allege = (n: number) => (leger ? Math.max(2, Math.round(n * 0.55)) : n);
  const total = MECHES.reduce((n, m) => n + allege(m.brins), 0);

  const nid = new Float32Array(anneaux * total * 2 * 4);
  const libre = new Float32Array(cases * total * 3 * 4);
  const iRuban = new Float32Array(total * 4);
  const iPose = new Float32Array(total * 4);
  const iTeinte = new Float32Array(total * 3);

  const clair = new THREE.Color(0xf3d58c), jaune = new THREE.Color(0xe7bf6c), teinte = new THREE.Color();
  const pose = TOURS_POSE * TAU;
  const v = new THREE.Vector3(), w = new THREE.Vector3();

  let rang = total - 1; // les mèches de surface passent en premier : le cœur, caché, n’est pas ombré pour rien
  for (const meche of MECHES) {
    const contact = THREE.MathUtils.degToRad(meche.contact);
    const graine = rand() * 100;
    const brins = allege(meche.brins);
    const largeur = meche.largeur * (leger ? 1.35 : 1);

    // --- fil libre de la mèche, depuis le point de contact
    const radial = new THREE.Vector3(Math.sin(contact), 0, Math.cos(contact));
    const depart = new THREE.Vector3(-Math.cos(contact), 0, Math.sin(contact));
    const vers = new THREE.Vector3(...meche.vers).normalize();
    const chemin: THREE.Vector3[] = [];
    const point = new THREE.Vector3();
    const phases = [rand() * TAU, rand() * TAU, rand() * TAU];
    for (let i = 0; i < cases; i++) {
      chemin.push(point.clone());
      const u = i * PAS_LIBRE;
      const ample = smoothstep(u, 0, 2.5);
      v.copy(depart).lerp(vers, smoothstep(u, 0.1, meche.virage));
      v.y += Math.sin((u / 6.4) * TAU + phases[0]) * 0.34 * ample;
      v.z += Math.sin((u / 8.3) * TAU + phases[1]) * 0.22 * ample;
      point.addScaledVector(v.normalize(), PAS_LIBRE);
    }
    const faces = orienter(chemin, radial, 1.2);

    for (let j = 0; j < brins; j++, rang--) {
      const cote = j - (brins - 1) / 2;
      const pas = largeur * (0.74 + 0.1 * rand());
      const jeu = [rand() * TAU, rand() * TAU, rand() * TAU];
      const debut = (meche.debut + 0.05 * (rand() - 0.5)) * TAU;
      const tours = (meche.tours + 0.16 * (rand() - 0.5)) * TAU;
      const bout = meche.bouts[j % meche.bouts.length] * (0.8 + 0.4 * rand());
      const finEnroule = 1 - bout / (bout + tours * 1.12);

      // --- sur le nid
      const points: THREE.Vector3[] = [];
      const normales: THREE.Vector3[] = [];
      const fin = Math.ceil(finEnroule * (anneaux - 1));
      for (let i = 0; i <= fin; i++) {
        const k = i / (anneaux - 1) / finEnroule;
        const phi = contact - debut - tours * k;
        const face = phi + pose;
        const profondeur = clamp(((debut + tours * k) / TAU - 0.5) / 2.35, 0, 1);
        const centre = lerp(meche.y[0], meche.y[1], smoothstep(k, 0, 1)) + meche.pente * Math.sin(face - THREE.MathUtils.degToRad(meche.sommet - 90));
        const evase = 0.92 + 0.22 * Math.sin(face * 0.8 + graine) + 0.05 * Math.sin(face * 2.3 + jeu[0]);
        const y = clamp(centre + cote * pas * evase + 0.025 * Math.sin(face * 1.7 + jeu[1]), NID.bas + 0.04, NID.haut - 0.02);
        const r = rayon(phi, y, profondeur) + 0.016 * j + 0.02 * Math.sin(face * 1.3 + jeu[2]);
        const e = 0.01;
        const ry = (rayon(phi, y + e, profondeur) - rayon(phi, y - e, profondeur)) / (2 * e);
        const rp = (rayon(phi + e, y, profondeur) - rayon(phi - e, y, profondeur)) / (2 * e);
        points.push(new THREE.Vector3(r * Math.sin(face), y, r * Math.cos(face)));
        // tuilage : chaque brin recouvre un peu le précédent
        const n = new THREE.Vector3(1, -rp / r, -ry + 0.2 + 0.12 * Math.sin(face * 1.1 + jeu[1])).normalize();
        normales.push(versCartesien(face, n, new THREE.Vector3()));
      }

      // --- bout libre : il quitte le nid par la tangente, retombe, puis frise
      const reste = anneaux - 1 - fin;
      if (reste > 0) {
        const p = points[fin].clone();
        const t = points[fin].clone().sub(points[fin - 1]).normalize();
        let cap = Math.atan2(t.z, t.x);
        const elan = Math.asin(clamp(t.y, -1, 1));
        const pasBout = bout / reste;
        const sens = rand() < 0.5 ? -1 : 1;
        const suite: THREE.Vector3[] = [points[fin - 1], p.clone()];
        for (let i = 1; i <= reste; i++) {
          const u = i * pasBout;
          const chute = smoothstep(u, 0.05, 1.15);
          const frise = smoothstep(u, bout - 0.95, bout) * smoothstep(bout, 0.9, 1.6);
          const pente = lerp(lerp(elan, -1.42, chute), -0.35, frise);
          cap += pasBout * (sens * frise * 5.6 + 0.5 * Math.sin(u * 2.4 + jeu[0]) * chute);
          p.addScaledVector(v.set(Math.cos(pente) * Math.cos(cap), Math.sin(pente), Math.cos(pente) * Math.sin(cap)), pasBout);
          suite.push(p.clone());
        }
        const orientees = orienter(suite, normales[fin], 2.5);
        for (let i = 1; i <= reste; i++) {
          points.push(suite[i + 1]);
          normales.push(orientees[i + 1]);
        }
      }

      // --- écriture : tout est ramené dans le repère tournant de la fourchette
      let longueur = 0;
      let phiPrecedent = contact - debut + pose;
      for (let i = 0; i < anneaux; i++) {
        const p = points[i];
        if (i > 0) longueur += p.distanceTo(points[i - 1]);
        let phi = Math.atan2(p.x, p.z);
        phi += Math.round((phiPrecedent - phi) / TAU) * TAU;
        phiPrecedent = phi;
        versCylindre(phi, normales[i], w);
        const o = (rang * 2 * anneaux + i) * 4;
        nid.set([Math.hypot(p.x, p.z), phi - pose, p.y, 0], o);
        nid.set([w.x, w.y, w.z, 0], o + anneaux * 4);
      }

      // --- fil libre du brin : décalé dans le plan de la mèche, qui s’ouvre avec la distance
      const largeurDepart = new THREE.Vector3().crossVectors(depart, faces[0]);
      const brin = chemin.map((c, i) => {
        const u = i * PAS_LIBRE;
        const suivant = chemin[Math.min(i + 1, cases - 1)], avant = chemin[Math.max(i - 1, 0)];
        v.subVectors(suivant, avant).normalize().cross(faces[i]);
        const ouverture = 1 + 0.06 * u + 0.35 * Math.sin(u * 0.55 + graine) * smoothstep(u, 0, 3);
        const sens = Math.sign(v.dot(HAUT) || 1);
        void sens;
        return c.clone()
          .addScaledVector(v, cote * pas * ouverture * Math.sign(largeurDepart.y))
          .addScaledVector(largeurDepart, -cote * pas * Math.sign(largeurDepart.y))
          .addScaledVector(faces[i], 0.05 * Math.sin(u * 0.9 + jeu[2]) * smoothstep(u, 0, 2));
      });
      for (let i = 0; i < cases; i++) {
        const u = i * PAS_LIBRE;
        const suivant = brin[Math.min(i + 1, cases - 1)], avant = brin[Math.max(i - 1, 0)];
        const tangente = suivant.clone().sub(avant).normalize();
        const torsion = (0.75 * Math.sin(u * 0.72 + graine) + 0.25 * Math.sin(u * 1.1 + jeu[1])) * smoothstep(u, 0.2, 3);
        const normale = faces[i].clone().applyAxisAngle(tangente, torsion);
        const o = (rang * 3 * cases + i) * 4;
        versCylindre(contact, brin[i], w);
        libre.set([w.x, w.y, w.z, 0], o);
        versCylindre(contact, tangente, w);
        libre.set([w.x, w.y, w.z, 0], o + cases * 4);
        versCylindre(contact, normale, w);
        libre.set([w.x, w.y, w.z, 0], o + cases * 8);
      }

      iRuban.set([rang, largeur / 2, longueur, graine + j * 0.35], rang * 4);
      iPose.set([contact, debut, tours, finEnroule], rang * 4);
      teinte.lerpColors(jaune, clair, rand()).multiplyScalar(0.9 + 0.14 * rand());
      iTeinte.set([teinte.r, teinte.g, teinte.b], rang * 3);
    }
  }

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.instanceCount = total;
  // section rectangulaire : quatre coins par anneau, la tranche est arrondie dans le shader
  const coins: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < anneaux; i++) {
    coins.push(i, -1, 1, i, 1, 1, i, 1, -1, i, -1, -1);
    if (i === 0) continue;
    for (let c = 0; c < 4; c++) {
      const a = (i - 1) * 4 + c, b = (i - 1) * 4 + ((c + 1) % 4);
      index.push(a, b, b + 4, a, b + 4, a + 4);
    }
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(coins, 3));
  geometry.setIndex(index);
  geometry.setAttribute("iRuban", new THREE.InstancedBufferAttribute(iRuban, 4));
  geometry.setAttribute("iPose", new THREE.InstancedBufferAttribute(iPose, 4));
  geometry.setAttribute("iTeinte", new THREE.InstancedBufferAttribute(iTeinte, 3));

  const relief = cuireRelief((toucher, l, h) => {
    const T = new THREE.Vector3(), N = new THREE.Vector3(), W = new THREE.Vector3();
    const cellule = Math.min((TAU * 1.25) / l, (RELIEF.haut - RELIEF.bas) / h);
    for (let k = 0; k < total; k++) {
      const demi = iRuban[k * 4 + 1], pas = iRuban[k * 4 + 2] / anneaux, fin = iPose[k * 4 + 3] * (anneaux - 1);
      const o = k * 2 * anneaux * 4, m = Math.ceil(pas / cellule), t = Math.ceil((2 * demi) / cellule);
      for (let i = 1; i < fin; i++) {
        const a = o + (i - 1) * 4, b = o + i * 4;
        const r = nid[b];
        T.set(r - nid[a], (nid[b + 1] - nid[a + 1]) * r, nid[b + 2] - nid[a + 2]);
        W.crossVectors(T, N.fromArray(nid, b + anneaux * 4)).normalize();
        for (let x = 0; x < m; x++) {
          const f = x / m;
          const r0 = lerp(nid[a], r, f), p0 = lerp(nid[a + 1], nid[b + 1], f), y0 = lerp(nid[a + 2], nid[b + 2], f);
          for (let c = 0; c <= t; c++) {
            const v = ((c / t) * 2 - 1) * demi;
            toucher(r0 + W.x * v, p0 + (W.y * v) / r0, y0 + W.z * v);
          }
        }
      }
    }
  }, leger);

  const texture = (data: Float32Array<ArrayBuffer>, largeur: number, hauteur: number) => {
    const t = new THREE.DataTexture(data, largeur, hauteur, THREE.RGBAFormat, THREE.FloatType);
    t.needsUpdate = true;
    return t;
  };
  const nidTexture = texture(nid, anneaux, total * 2);
  const libreTexture = texture(libre, cases, total * 3);

  return {
    geometry,
    nid: nidTexture,
    libre: libreTexture,
    relief,
    anneaux,
    pasLibre: PAS_LIBRE,
    dispose() {
      geometry.dispose();
      nidTexture.dispose();
      libreTexture.dispose();
      relief.dispose();
    },
  };
}
