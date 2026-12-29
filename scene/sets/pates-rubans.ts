import * as THREE from "three";

const { lerp, smoothstep, clamp, degToRad } = THREE.MathUtils;
const TAU = Math.PI * 2;

/** Générateur déterministe : le même nid à chaque visite. */
export function alea(graine: number) {
  let etat = graine;
  return () => {
    etat = (etat * 16807) % 2147483647;
    return (etat - 1) / 2147483646;
  };
}

type Direction = [number, number, number];

/** Une mèche : quelques rubans parallèles qui suivent le même chemin, comme une poignée de tagliatelles. */
interface Meche {
  /** Angle (degrés, 0 = face à nous, 90 = droite) où le fil libre rejoint le nid. */
  contact: number;
  /** Instant du premier contact et durée d’enroulement, en tours de fourchette. */
  debut: number;
  tours: number;
  /** Latitude sur le nid (degrés), du premier au dernier tour. */
  lat: [number, number];
  /** Inclinaison des boucles (degrés), et angle où elles sont au plus haut. */
  pente: number;
  sommet: number;
  brins: number;
  /** D’où vient le fil, et longueur du virage pour s’y raccorder. */
  vers: Direction;
  virage: number;
  /** Longueurs des bouts laissés libres, une par brin (cyclique). */
  bouts: number[];
  /** Décalage radial : départage les mèches posées au même moment, pour qu’elles se croisent sans se traverser. */
  etage?: number;
  /** Ces brins-là passent devant l’olive et la tiennent ; les autres s’écartent. */
  tient?: boolean;
}

/** Le décor est composé pour cet angle : trois tours complets, la fourchette nous fait face. */
export const TOURS_POSE = 3;

/** Le nid : un sphéroïde enfilé sur les dents, plus long vers le bas. */
export const NID = { centre: -0.74, largeur: 1.46, profondeur: 1.34, haut: 1.24, bas: 1.38 };
const DENTS = { largeur: 0.64, profondeur: 0.27 };

/** L’olive dans son creux, en repère de la fourchette à la pose. */
export const CREUX = { angle: -17, lat: 27, rayon: 1.42, echelle: 1.12 };

/** Quatre fleuves de rubans : haut gauche, gauche, haut droite, droite. */
const HG: Direction = [-0.62, 0.78, 0.05];
const G: Direction = [-1, 0.02, 0.12];
const HD: Direction = [0.6, 0.8, -0.1];
const D: Direction = [1, 0, 0.05];

/** Ordre d’enroulement : le cœur, puis les mèches venues de droite, puis celles de gauche, qui passent devant. */
const MECHES: Meche[] = [
  { contact: 170, debut: 0.45, tours: 1.4, lat: [-45, -30], pente: 8, sommet: 60, brins: 4, vers: D, virage: 3.5, bouts: [0] },
  { contact: -35, debut: 0.5, tours: 1.4, lat: [35, 55], pente: 8, sommet: 100, brins: 4, vers: HG, virage: 4, bouts: [0] },
  { contact: -20, debut: 0.55, tours: 1.45, lat: [-15, 5], pente: 10, sommet: 80, brins: 4, vers: G, virage: 4, bouts: [0] },
  { contact: 185, debut: 0.6, tours: 1.45, lat: [15, 38], pente: 10, sommet: 95, brins: 4, vers: HD, virage: 3.5, bouts: [0] },
  { contact: -50, debut: 0.7, tours: 1.45, lat: [-60, -48], pente: 8, sommet: 110, brins: 4, vers: G, virage: 4, bouts: [0] },
  { contact: 160, debut: 0.75, tours: 1.5, lat: [-20, -5], pente: 12, sommet: 70, brins: 4, vers: D, virage: 4, bouts: [0] },
  { contact: -30, debut: 0.85, tours: 1.5, lat: [30, 62], pente: 9, sommet: 105, brins: 4, vers: HG, virage: 2.8, bouts: [0] },
  { contact: 190, debut: 0.95, tours: 1.5, lat: [-40, -58], pente: 10, sommet: 90, brins: 4, vers: D, virage: 4, bouts: [0] },
  { contact: -45, debut: 1.05, tours: 1.5, lat: [-5, -18], pente: 14, sommet: 120, brins: 4, vers: G, virage: 4.5, bouts: [0] },
  { contact: 185, debut: 1.15, tours: 1.6, lat: [58, 54], pente: 9, sommet: 20, brins: 4, vers: HD, virage: 2.6, bouts: [0], etage: 0.03 },
  { contact: 175, debut: 1.2, tours: 1.6, lat: [30, 24], pente: 12, sommet: -30, brins: 4, vers: HD, virage: 3, bouts: [0] },
  { contact: 160, debut: 1.25, tours: 1.6, lat: [2, -2], pente: 13, sommet: -60, brins: 4, vers: D, virage: 3.4, bouts: [0], etage: 0.04 },
  { contact: 135, debut: 1.3, tours: 1.6, lat: [-26, -24], pente: 13, sommet: -40, brins: 4, vers: D, virage: 4, bouts: [1.7, 1.4, 1.55, 1.2] },
  { contact: 145, debut: 1.34, tours: 1.58, lat: [-50, -48], pente: 10, sommet: 10, brins: 4, vers: D, virage: 4, bouts: [0, 0.9, 0.6], etage: 0.04 },
  { contact: -40, debut: 1.36, tours: 1.52, lat: [52, 55], pente: 17, sommet: 105, brins: 3, vers: HG, virage: 2.8, bouts: [0] },
  { contact: -60, debut: 1.38, tours: 1.53, lat: [-47, -50], pente: 17, sommet: 85, brins: 3, vers: G, virage: 4.5, bouts: [0, 0.8] },
  { contact: -65, debut: 1.42, tours: 1.52, lat: [-20, -23], pente: 24, sommet: 100, brins: 4, vers: G, virage: 4, bouts: [1.9, 1.5, 1.75, 1.3], etage: 0.05 },
  { contact: -50, debut: 1.44, tours: 1.5, lat: [21, 21], pente: 22, sommet: 95, brins: 3, vers: HG, virage: 3, bouts: [1.2, 1.5, 0.9], etage: 0.03, tient: true },
];

const PREMIER = Math.min(...MECHES.map((m) => m.debut));
const DERNIER = Math.max(...MECHES.map((m) => m.debut + m.tours));

/** Point du nid pour un angle, une latitude et un rang (0 : contre les dents, 1 : en surface). */
function surLeNid(angle: number, lat: number, rang: number, out: THREE.Vector3) {
  const serre = lerp(0.54, 1, rang);
  const c = Math.cos(lat) ** 2;
  const a = Math.sqrt(lerp(DENTS.largeur ** 2, (NID.largeur * serre) ** 2, c));
  const b = Math.sqrt(lerp(DENTS.profondeur ** 2, (NID.profondeur * serre) ** 2, c));
  const r = 1 / Math.hypot(Math.sin(angle) / a, Math.cos(angle) / b);
  return out.set(r * Math.sin(angle), NID.centre + Math.sin(lat) * (lat > 0 ? NID.haut : NID.bas), r * Math.cos(angle));
}

/** Silhouette de l’olive vue de face, un peu agrandie : à `x` de son centre, milieu et demi-hauteur. */
function empreinte(x: number) {
  const t = clamp(1 - (x / 0.72) ** 2, 0, 1);
  return { milieu: -0.22 * x * t, demi: 0.44 * t * t * (3 - 2 * t) };
}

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

interface Trace {
  points: THREE.Vector3[];
  normales: THREE.Vector3[];
}

/** Partie enroulée d’un brin, telle qu’on la voit à la pose. */
function enrouler(meche: Meche, debut: number, tours: number, cote: number, pas: number, fin: number, pendant: boolean, allure: number, rand: () => number): Trace {
  const contact = degToRad(meche.contact);
  const jeu = Array.from({ length: 5 }, () => rand() * TAU);
  const pente = degToRad(meche.pente), sommet = degToRad(meche.sommet);
  const olive = degToRad(CREUX.angle), latOlive = degToRad(CREUX.lat);
  const arc = 1.36; // rayon moyen du méridien : convertit des longueurs en latitudes
  const angle = (k: number) => contact - debut - tours * k + TOURS_POSE * TAU;
  const rang = (k: number) => clamp(((debut + tours * k) / TAU - PREMIER) / (DERNIER - PREMIER), 0, 1);
  const latitude = (k: number) => {
    const a = angle(k);
    const evase = 0.95 + 0.25 * Math.sin(a * 0.8 + jeu[0] * 0.15 + meche.debut * 9);
    const flanerie = 0.026 * Math.sin(a * 1.5 + jeu[1]) + 0.01 * Math.sin(a * 2.9 + jeu[2]);
    return degToRad(lerp(meche.lat[0], meche.lat[1], smoothstep(k, 0, 1))) + pente * Math.cos(a - sommet) + (cote * pas * evase) / arc + flanerie;
  };

  const points: THREE.Vector3[] = [], normales: THREE.Vector3[] = [];
  const pa = new THREE.Vector3(), pb = new THREE.Vector3(), n = new THREE.Vector3(), w = new THREE.Vector3();
  for (let i = 0; i <= fin; i++) {
    const k = i / fin;
    const a = angle(k), q = rang(k);
    let lat = latitude(k);

    // autour de l’olive : les brins s’écartent comme l’eau autour d’une pierre, ou passent devant
    const tour = Math.round((a - olive) / TAU);
    const x = (a - olive - tour * TAU) * NID.profondeur;
    let bosse = 0;
    if (Math.abs(x) < 0.72 && q > 0.35) {
      const { milieu, demi } = empreinte(x);
      const passage = clamp((contact - debut + TOURS_POSE * TAU - olive - tour * TAU) / tours, 0, 1);
      const d = (lat - latOlive) * arc - milieu;
      if (meche.tient) bosse = 0.36 * Math.sqrt(clamp(1 - (d / 0.42) ** 2, 0, 1)) * smoothstep(demi, 0, 0.3);
      else {
        const sens = latitude(passage) > latOlive ? 1 : -1;
        const ecart = sens * Math.hypot(d, demi * smoothstep(q, 0.35, 0.6));
        lat = latOlive + (milieu + lerp(d, ecart, smoothstep(demi, 0, 0.1))) / arc;
      }
    }
    lat = clamp(lat, degToRad(-80), degToRad(80));

    const p = surLeNid(a, lat, q, new THREE.Vector3());
    // normale du sphéroïde
    n.subVectors(surLeNid(a, lat + 0.01, q, pa), surLeNid(a, lat - 0.01, q, pb));
    w.subVectors(surLeNid(a + 0.01, lat, q, pa), surLeNid(a - 0.01, lat, q, pb));
    n.cross(w).normalize();
    if (n.x * p.x + n.z * p.z + n.y * (p.y - NID.centre) < 0) n.negate();
    // chaque brin vit sa vie : il se soulève, se vrille, et recouvre un peu son voisin
    const rentre = pendant ? 0 : 0.12 * smoothstep(k, 0.92, 1);
    const boucle = 0.13 * Math.max(0, Math.sin(a * 0.9 + allure)) ** 2 + 0.03 * Math.max(0, Math.sin(a * 1.3 + jeu[3])) ** 2;
    p.addScaledVector(n, 0.02 * cote + (meche.etage ?? 0) + q * boucle + bosse - rentre);
    // la mèche tourne sur elle-même à l’unisson, comme les lames d’un store : c’est là que la soie apparaît
    const vrille = 0.26 + 0.42 * Math.sin(a * 1.25 + allure * 1.7) + 0.1 * Math.sin(a * 2.3 + jeu[4]) + 0.5 * Math.max(0, -Math.sin(lat));
    points.push(p);
    normales.push(n.clone().applyAxisAngle(w.normalize(), -vrille));
  }
  return { points, normales };
}

/** Bout libre : il quitte le nid par la tangente, retombe sous son poids, puis frise. */
function laisserPendre({ points, normales }: Trace, longueur: number, nombre: number, allure: number, ecart: number) {
  if (nombre <= 0) return;
  const dernier = points.length - 1;
  const p = points[dernier].clone();
  const t = p.clone().sub(points[dernier - 1]).normalize();
  const elan = Math.asin(clamp(t.y, -1, 1));
  let cap = Math.atan2(t.z, t.x);
  const pas = longueur / nombre;
  const sens = Math.sin(allure * 7) < 0 ? -1 : 1;
  const chemin = [points[dernier - 1], p.clone()];
  const dir = new THREE.Vector3();
  for (let i = 1; i <= nombre; i++) {
    const u = i * pas;
    const chute = smoothstep(u, 0, 0.8 + 0.25 * ecart);
    const frise = smoothstep(u, longueur - 0.85, longueur - 0.1) * smoothstep(longueur, 1.1, 1.5);
    const pente = lerp(lerp(elan, -1.34 + 0.24 * Math.sin(u * 2.9 + allure + ecart), chute), -0.32, frise);
    cap += pas * (sens * frise * (6.2 + ecart) + 1.1 * Math.sin(u * 2.3 + allure) * chute + 0.5 * ecart * chute);
    p.addScaledVector(dir.set(Math.cos(pente) * Math.cos(cap), Math.sin(pente), Math.cos(pente) * Math.sin(cap)), pas);
    chemin.push(p.clone());
  }
  const orientees = orienter(chemin, normales[dernier], 2.2);
  for (let i = 2; i < chemin.length; i++) {
    points.push(chemin[i]);
    normales.push(orientees[i]);
  }
}

const PAS_LIBRE = 0.1;
const CASES = 256;

/** Chemin commun d’une mèche avant l’enroulement, depuis son point de contact. */
function filLibre(meche: Meche, rand: () => number): Trace {
  const contact = degToRad(meche.contact);
  const depart = new THREE.Vector3(-Math.cos(contact), 0, Math.sin(contact));
  const vers = new THREE.Vector3(...meche.vers).normalize();
  const phases = [rand() * TAU, rand() * TAU];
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
function flouter(source: Float32Array, l: number, h: number, rx: number, ry: number) {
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
  for (let n = 0; n < 2; n++) t = passe(passe(t, l, h, 1, l, rx, true), h, l, l, 1, ry, false);
  return t;
}

type Toucher = (x: number, y: number, z: number) => void;

/**
 * Le nid déroulé en longitude / latitude, en ne gardant que ce qui affleure : une carte de relief,
 * floutée serré (R) et large (G). Le shader y lit les ombres de contact entre rubans.
 */
function cuireRelief(peindre: (toucher: Toucher) => void, leger: boolean) {
  const l = leger ? 256 : 512, h = l / 2;
  const surface = new Float32Array(l * h).fill(0.5);
  peindre((x, y, z) => {
    const e = y - NID.centre;
    const d = Math.sqrt(x * x + e * e + z * z);
    const i = Math.floor((Math.atan2(x, z) / TAU + 1) * l) % l;
    const j = Math.min(h - 1, Math.floor((Math.asin(e / d) / Math.PI + 0.5) * h));
    if (d > surface[j * l + i]) surface[j * l + i] = d;
  });
  const k = l / 512;
  const serre = flouter(surface, l, h, Math.round(2 * k), Math.round(2 * k));
  const large = flouter(surface, l, h, Math.round(9 * k), Math.round(9 * k));
  const data = new Uint16Array(l * h * 2);
  for (let i = 0; i < l * h; i++) {
    data[i * 2] = THREE.DataUtils.toHalfFloat(serre[i]);
    data[i * 2 + 1] = THREE.DataUtils.toHalfFloat(large[i]);
  }
  const texture = new THREE.DataTexture(data, l, h, THREE.RGFormat, THREE.HalfFloatType, undefined, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearFilter);
  texture.needsUpdate = true;
  return texture;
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

export function createRubans(leger: boolean): Rubans {
  const rand = alea(20417);
  const anneaux = leger ? 112 : 160;
  const brinsDe = (m: Meche) => (leger ? Math.max(2, Math.round(m.brins * 0.55)) : m.brins);
  const total = MECHES.reduce((n, m) => n + brinsDe(m), 0);

  const nid = new Float32Array(anneaux * total * 2 * 4);
  const libre = new Float32Array(CASES * total * 3 * 4);
  const iRuban = new Float32Array(total * 4);
  const iPose = new Float32Array(total * 4);
  const iTeinte = new Float32Array(total * 3);
  const traces: { trace: Trace; demi: number; fin: number }[] = [];

  const clair = new THREE.Color(0xf3d58c), jaune = new THREE.Color(0xe7bf6c), teinte = new THREE.Color();
  const v = new THREE.Vector3(), w = new THREE.Vector3();

  // les mèches de surface passent en premier : le cœur, caché, n’est pas ombré pour rien
  let rang = total - 1;
  for (const meche of MECHES) {
    const contact = degToRad(meche.contact);
    const brins = brinsDe(meche);
    const graine = rand() * 100;
    const commun = filLibre(meche, rand);
    const montant = new THREE.Vector3().crossVectors(commun.points[1], commun.normales[0]).y;

    for (let j = 0; j < brins; j++, rang--) {
      const cote = j - (brins - 1) / 2;
      const largeur = (0.185 + 0.035 * rand()) * (leger ? 1.35 : 1);
      const pas = largeur * (0.86 + 0.12 * rand());
      const debut = (meche.debut + 0.05 * (rand() - 0.5)) * TAU;
      const tours = (meche.tours + 0.14 * (rand() - 0.5)) * TAU;
      const bout = meche.bouts[j % meche.bouts.length] * (0.85 + 0.3 * rand());
      const fin = Math.round((1 - bout / (bout + tours * 1.2)) * (anneaux - 1));

      const trace = enrouler(meche, debut, tours, cote, pas, fin, bout > 0, graine, rand);
      laisserPendre(trace, bout, anneaux - 1 - fin, graine, cote * 0.5 + 0.4 * (rand() - 0.5));
      traces.push({ trace, demi: largeur / 2, fin });

      // tout est ramené dans le repère tournant de la fourchette, sans saut d’angle
      let longueur = 0;
      let precedent = contact - debut;
      for (let i = 0; i < anneaux; i++) {
        const p = trace.points[i];
        if (i > 0) longueur += p.distanceTo(trace.points[i - 1]);
        let angle = Math.atan2(p.x, p.z);
        angle += Math.round((precedent - angle) / TAU) * TAU;
        precedent = angle;
        versCylindre(angle, trace.normales[i], w);
        const o = (rang * 2 * anneaux + i) * 4;
        nid.set([Math.hypot(p.x, p.z), angle, p.y, 0], o);
        nid.set([w.x, w.y, w.z, 0], o + anneaux * 4);
      }

      // le brin libre est décalé dans le plan de la mèche, qui s’ouvre avec la distance
      const jeu = [rand() * TAU, rand() * TAU];
      const brin = commun.points.map((c, i) => {
        const u = i * PAS_LIBRE;
        v.subVectors(commun.points[Math.min(i + 1, CASES - 1)], commun.points[Math.max(i - 1, 0)]).normalize().cross(commun.normales[i]);
        const ouverture = 1 + 0.06 * u + 0.35 * Math.sin(u * 0.55 + graine) * smoothstep(u, 0, 3);
        const p = c.clone().addScaledVector(v, cote * pas * ouverture * Math.sign(montant));
        p.y -= cote * pas;
        return p.addScaledVector(commun.normales[i], 0.05 * Math.sin(u * 0.9 + jeu[0]) * smoothstep(u, 0, 2));
      });
      for (let i = 0; i < CASES; i++) {
        const u = i * PAS_LIBRE;
        v.subVectors(brin[Math.min(i + 1, CASES - 1)], brin[Math.max(i - 1, 0)]).normalize();
        const torsion = (0.75 * Math.sin(u * 0.72 + graine) + 0.25 * Math.sin(u * 1.1 + jeu[1])) * smoothstep(u, 0.2, 3);
        const o = (rang * 3 * CASES + i) * 4;
        versCylindre(contact, brin[i], w).toArray(libre, o);
        versCylindre(contact, v, w).toArray(libre, o + CASES * 4);
        versCylindre(contact, commun.normales[i].clone().applyAxisAngle(v, torsion), w).toArray(libre, o + CASES * 8);
      }

      iRuban.set([rang, largeur / 2, longueur, graine + j * 0.35], rang * 4);
      iPose.set([contact, debut, tours, fin / (anneaux - 1)], rang * 4);
      teinte.lerpColors(jaune, clair, rand()).multiplyScalar(0.9 + 0.14 * rand()).toArray(iTeinte, rang * 3);
    }
  }

  const relief = cuireRelief((toucher) => {
    const cellule = (TAU * 1.4) / (leger ? 256 : 512);
    const pa = new THREE.Vector3(), t = new THREE.Vector3();
    for (const { trace, demi, fin } of traces) {
      const large = Math.ceil((2 * demi) / cellule);
      for (let i = 1; i <= fin; i++) {
        const a = trace.points[i - 1], b = trace.points[i];
        t.subVectors(b, a);
        const long = Math.ceil(t.length() / cellule);
        w.crossVectors(t, trace.normales[i]).normalize();
        for (let x = 0; x < long; x++) {
          pa.lerpVectors(a, b, x / long);
          for (let c = 0; c <= large; c++) {
            const e = ((c / large) * 2 - 1) * demi;
            toucher(pa.x + w.x * e, pa.y + w.y * e, pa.z + w.z * e);
          }
        }
      }
    }
  }, leger);

  // section rectangulaire : quatre coins par anneau, la tranche est arrondie dans le shader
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
  geometry.instanceCount = total;
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(coins, 3));
  geometry.setIndex(index);
  geometry.setAttribute("iRuban", new THREE.InstancedBufferAttribute(iRuban, 4));
  geometry.setAttribute("iPose", new THREE.InstancedBufferAttribute(iPose, 4));
  geometry.setAttribute("iTeinte", new THREE.InstancedBufferAttribute(iTeinte, 3));

  const texture = (data: Float32Array<ArrayBuffer>, l: number, h: number) => {
    const t = new THREE.DataTexture(data, l, h, THREE.RGBAFormat, THREE.FloatType);
    t.needsUpdate = true;
    return t;
  };
  const textures = [texture(nid, anneaux, total * 2), texture(libre, CASES, total * 3), relief] as const;

  return {
    geometry,
    nid: textures[0],
    libre: textures[1],
    relief,
    anneaux,
    cases: CASES,
    pasLibre: PAS_LIBRE,
    dispose() {
      geometry.dispose();
      textures.forEach((t) => t.dispose());
    },
  };
}
