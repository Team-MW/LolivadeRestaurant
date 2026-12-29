import * as THREE from "three";
import { seeded } from "../random";

const { lerp, smoothstep, clamp, degToRad } = THREE.MathUtils;
export const TAU = Math.PI * 2;

type Direction = [number, number, number];

/** Une mèche : quelques rubans parallèles qui suivent le même chemin, comme une poignée de tagliatelles. */
export interface Meche {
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
  /** Longueurs des bouts laissés libres, une par brin. */
  bouts?: number[];
  /** Hauteur des boucles lâches qui se décollent du nid. */
  lache?: number;
  /** Ces brins-là passent devant l’olive et la tiennent ; les autres s’écartent. */
  tient?: boolean;
}

/** Le décor est composé pour cet angle : trois tours complets, la fourchette nous fait face. */
export const TOURS_POSE = 3;
/** Tout est enroulé avant que la fourchette ne ralentisse. */
const FIN_ENROULE = 2.925;

/** Le nid : un sphéroïde enfilé sur les dents. */
export const NID = { centre: -0.74, largeur: 1.52, profondeur: 1.38, haut: 1.12, bas: 1.22 };
const DENTS = { largeur: 0.64, profondeur: 0.27 };
/** Rayon moyen du méridien : convertit des longueurs en latitudes. */
const ARC = 1.3;

/** L’olive, posée sur l’épaule du nid : angle et latitude, hauteur du centre au-dessus des rubans, échelle. */
export const CREUX = { angle: -14, lat: 24, saillie: 0.24, echelle: 1.16 };
/** Ses demi-axes vus par les rubans : le long du nid, en travers, en épaisseur. */
const OLIVE = { long: 0.5, travers: 0.44, epais: 0.38 };

/** La fourchette penche, pas la pesanteur : le bas, dans le repère de la fourchette à la pose. */
export const INCLINAISON = new THREE.Euler(-0.07, 0, -0.15);
const REDRESSE = new THREE.Quaternion().setFromEuler(INCLINAISON).invert();
export const BAS = new THREE.Vector3(0, -1, 0).applyQuaternion(REDRESSE);
const VERS_NOUS = new THREE.Vector3(0, 0, 1).applyQuaternion(REDRESSE);
const A_DROITE = new THREE.Vector3(1, 0, 0).applyQuaternion(REDRESSE);

/** Quatre fleuves de rubans : haut gauche, gauche, haut droite, droite. */
const HG: Direction = [-0.62, 0.78, 0.05];
const G: Direction = [-1, 0.02, 0.12];
const HD: Direction = [0.6, 0.8, -0.1];
const D: Direction = [1, 0, 0.05];

/** Le cœur d’abord ; puis les mèches venues de droite, et celles de gauche, qui finissent devant. */
const MECHES: Meche[] = [
  { contact: 170, debut: 0.45, tours: 1.4, lat: [-45, -30], pente: 8, sommet: 60, brins: 4, vers: D, virage: 3.5 },
  { contact: -35, debut: 0.5, tours: 1.4, lat: [35, 55], pente: 8, sommet: 100, brins: 4, vers: HG, virage: 4 },
  { contact: -20, debut: 0.55, tours: 1.45, lat: [-15, 5], pente: 10, sommet: 80, brins: 4, vers: G, virage: 4 },
  { contact: 185, debut: 0.6, tours: 1.45, lat: [15, 38], pente: 10, sommet: 95, brins: 4, vers: HD, virage: 3.5 },
  { contact: -50, debut: 0.7, tours: 1.45, lat: [-60, -48], pente: 8, sommet: 110, brins: 4, vers: G, virage: 4 },
  { contact: 160, debut: 0.75, tours: 1.5, lat: [-20, -5], pente: 12, sommet: 70, brins: 4, vers: D, virage: 4 },
  { contact: -30, debut: 0.85, tours: 1.5, lat: [30, 62], pente: 9, sommet: 105, brins: 4, vers: HG, virage: 2.8 },
  { contact: 190, debut: 0.95, tours: 1.5, lat: [-40, -58], pente: 10, sommet: 90, brins: 4, vers: D, virage: 4 },
  { contact: -45, debut: 1.0, tours: 1.5, lat: [-5, -18], pente: 14, sommet: 120, brins: 4, vers: G, virage: 4.5 },
  { contact: 185, debut: 1.15, tours: 1.78, lat: [58, 54], pente: 9, sommet: 20, brins: 4, vers: HD, virage: 2.6 },
  { contact: 175, debut: 1.2, tours: 1.7, lat: [32, 28], pente: 12, sommet: -30, brins: 4, vers: HD, virage: 3 },
  { contact: 160, debut: 1.25, tours: 1.6, lat: [4, 0], pente: 13, sommet: -60, brins: 4, vers: D, virage: 3.4 },
  { contact: 135, debut: 1.3, tours: 1.6, lat: [-26, -24], pente: 13, sommet: -40, brins: 4, vers: D, virage: 4 },
  { contact: 145, debut: 1.34, tours: 1.58, lat: [-52, -50], pente: 10, sommet: 10, brins: 4, vers: D, virage: 4 },
  { contact: -50, debut: 1.0, tours: 1.45, lat: [54, 58], pente: 14, sommet: 105, brins: 3, vers: HG, virage: 2.8, lache: 0.06 },
  { contact: -84, debut: 1.36, tours: 1.56, lat: [-42, -44], pente: 17, sommet: 85, brins: 3, vers: G, virage: 4.5, lache: 0.05, bouts: [0.75, 1.0, 0.6] },
  { contact: -58, debut: 1.42, tours: 1.5, lat: [-12, -15], pente: 23, sommet: 100, brins: 4, vers: G, virage: 4, lache: 0.1, bouts: [1.0, 1.4, 1.25, 1.55] },
  { contact: -70, debut: 1.43, tours: 1.5, lat: [14, 12], pente: 21, sommet: 95, brins: 2, vers: HG, virage: 3, lache: 0.04, bouts: [2.2, 1.7], tient: true },
];

const PREMIER = Math.min(...MECHES.map((m) => m.debut)) * TAU;
const DERNIER = Math.max(...MECHES.map((m) => Math.min(m.debut + m.tours, FIN_ENROULE))) * TAU;

/** Point du nid pour un angle, une latitude et un rang (0 : contre les dents, 1 : en surface). */
function surLeNid(angle: number, lat: number, rang: number, out: THREE.Vector3) {
  const serre = lerp(0.52, 0.95, rang);
  const c = Math.cos(lat) ** 2, x = Math.sin(angle), z = Math.cos(angle);
  const a2 = lerp(DENTS.largeur ** 2, (NID.largeur * serre) ** 2, c), b2 = lerp(DENTS.profondeur ** 2, (NID.profondeur * serre) ** 2, c);
  const r = 1 / Math.sqrt((x * x) / a2 + (z * z) / b2);
  return out.set(r * x, NID.centre + Math.sin(lat) * (lat > 0 ? NID.haut : NID.bas), r * z);
}

/** Normale du sphéroïde au point `p`, vers l’extérieur. */
const normaleDuNid = (() => {
  const est = new THREE.Vector3();
  return (p: THREE.Vector3, angle: number, lat: number, rang: number, n: THREE.Vector3) => {
    est.subVectors(surLeNid(angle + 0.01, lat, rang, est), p);
    return n.crossVectors(est, n.subVectors(surLeNid(angle, lat + 0.01, rang, n), p)).normalize();
  };
})();

/** Centre de l’olive à la pose, en repère de la fourchette. */
export function centreOlive(out: THREE.Vector3) {
  const angle = degToRad(CREUX.angle), lat = degToRad(CREUX.lat);
  const n = normaleDuNid(surLeNid(angle, lat, 1, out), angle, lat, 1, new THREE.Vector3());
  return out.addScaledVector(n, CREUX.saillie);
}

/**
 * L’olive s’enfonce dans le nid : tout s’écrase sous elle, vers le centre. Le tassement ne dépend que de la
 * direction et croît avec la distance ; l’ordre des rubans ne change donc jamais, et aucun ne traverse l’autre.
 */
const tassement = (() => {
  const olive = centreOlive(new THREE.Vector3()).setY(centreOlive(new THREE.Vector3()).y - NID.centre);
  const loin = olive.length();
  const axe = olive.clone().normalize(), est = new THREE.Vector3(axe.z, 0, -axe.x).normalize(), nord = new THREE.Vector3().crossVectors(axe, est);
  const sommet = loin - CREUX.saillie + 0.2, fond = sommet - 0.7;
  /** Facteur à appliquer à un point relatif au centre du nid, à la distance `d`. */
  return (x: number, y: number, z: number, d: number) => {
    if (d < fond || d > loin || x * axe.x + y * axe.y + z * axe.z < 0) return 1;
    const u = ((x * est.x + z * est.z) * loin) / (d * OLIVE.long), v = ((x * nord.x + y * nord.y + z * nord.z) * loin) / (d * OLIVE.travers);
    const q = u * u + v * v;
    if (q >= 1) return 1;
    const dessous = Math.min(sommet, loin - 0.02 - OLIVE.epais * Math.sqrt(1 - q));
    return (fond + ((d - fond) * (dessous - fond)) / (sommet - fond)) / d;
  };
})();

/**
 * Oriente un ruban le long d’un chemin : la face est transportée sans vrille, puis se couche
 * dans le sens des courbures. Un ruban plat plie sur sa face, jamais sur sa tranche.
 */
export function orienter(points: THREE.Vector3[], depart: THREE.Vector3, souplesse: number): THREE.Vector3[] {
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

/**
 * Le nid déroulé en longitude / latitude autour de son centre : la hauteur de ce qui affleure.
 * Il sert deux fois : à poser chaque ruban sur les précédents, puis à calculer les ombres de contact.
 */
export class Relief {
  readonly haut: number;
  readonly hauteurs: Float32Array<ArrayBuffer>;

  /** `large` est une puissance de deux : faire le tour n’est qu’un masque. */
  constructor(readonly large: number) {
    this.haut = large / 2;
    this.hauteurs = new Float32Array(large * this.haut).fill(0.5);
  }

  private case(lon: number, lat: number) {
    const j = Math.floor((lat / Math.PI + 0.5) * this.haut);
    return Math.min(Math.max(j, 0), this.haut - 1) * this.large + (Math.floor((lon / TAU) * this.large) & (this.large - 1));
  }

  lire(lon: number, lat: number) {
    return this.hauteurs[this.case(lon, lat)];
  }

  poser(lon: number, lat: number, d: number) {
    const k = this.case(lon, lat);
    if (d > this.hauteurs[k]) this.hauteurs[k] = d;
  }

  /** Remplit le quadrilatère entre deux anneaux (bords gauche et droit : longitude, latitude, distance). */
  tendre(a: Float32Array, i: number) {
    const o = (i - 1) * 6, n = i * 6;
    const pas = Math.PI / this.haut;
    const long = Math.ceil((Math.abs(a[n] - a[o]) + Math.abs(a[n + 1] - a[o + 1])) / pas) + 1;
    const travers = Math.ceil((Math.abs(a[o + 3] - a[o]) + Math.abs(a[o + 4] - a[o + 1])) / pas) + 1;
    for (let x = 0; x < long; x++) {
      const u = x / long;
      let lon = a[o] + (a[n] - a[o]) * u, lat = a[o + 1] + (a[n + 1] - a[o + 1]) * u, d = a[o + 2] + (a[n + 2] - a[o + 2]) * u;
      const dLon = (a[o + 3] + (a[n + 3] - a[o + 3]) * u - lon) / travers;
      const dLat = (a[o + 4] + (a[n + 4] - a[o + 4]) * u - lat) / travers;
      const dD = (a[o + 5] + (a[n + 5] - a[o + 5]) * u - d) / travers;
      for (let y = 0; y <= travers; y++, lon += dLon, lat += dLat, d += dD) this.poser(lon, lat, d);
    }
  }

  /** Le creux de l’olive, reporté sur ce qui affleure. */
  creuser() {
    const { large, haut, hauteurs } = this;
    for (let j = 0; j < haut; j++) {
      const lat = ((j + 0.5) / haut - 0.5) * Math.PI, y = Math.sin(lat), k = Math.cos(lat);
      for (let i = 0; i < large; i++) {
        const lon = ((i + 0.5) / large) * TAU, d = hauteurs[j * large + i];
        hauteurs[j * large + i] = d * tassement(k * Math.sin(lon) * d, y * d, k * Math.cos(lon) * d, d);
      }
    }
  }
}

/** Les bouts qui pendent, vus de face : la profondeur de ce qui est déjà là. C’est le même dépôt, à plat. */
class Nappe {
  private readonly profondeurs = new Float32Array(96 * 96).fill(-9);

  private case(p: THREE.Vector3) {
    const i = Math.floor((p.dot(A_DROITE) + 2.8) / 0.035), j = Math.floor((p.dot(BAS) + 0.4) / 0.035);
    return clamp(j, 0, 95) * 96 + clamp(i, 0, 95);
  }

  lire(p: THREE.Vector3) {
    return this.profondeurs[this.case(p)];
  }

  poser(p: THREE.Vector3) {
    const k = this.case(p);
    this.profondeurs[k] = Math.max(this.profondeurs[k], p.dot(VERS_NOUS));
  }
}

/** Jour laissé entre deux rubans : leur épaisseur et le froncé des bords en surface ; le cœur, lui, se tasse. */
const jeu = (rang: number) => lerp(0.004, 0.032, smoothstep(rang, 0.35, 0.85));

/** Un ruban du nid : son chemin idéal, puis sa place réelle une fois posé sur les autres. */
export class Brin {
  readonly points: THREE.Vector3[] = [];
  readonly normales: THREE.Vector3[] = [];
  /** Angle du contact, début et durée de l’enroulement, en radians. */
  readonly contact: number;
  readonly debut: number;
  readonly tours: number;
  readonly bout: number;
  /** Dernier anneau enroulé ; au-delà, c’est le bout libre. */
  readonly fin: number;
  private readonly bords: THREE.Vector3[] = [];
  private readonly tangentes: THREE.Vector3[] = [];
  /** 1 quand le ruban passe devant l’olive. */
  private readonly devant: Float32Array;
  private readonly plafond: Float32Array;
  private readonly plancher: Float32Array;
  private readonly allure: Float32Array;
  private readonly pentes: Float32Array;
  private readonly penche: Float32Array;
  private readonly leve: Float32Array;
  private readonly jeux: Float32Array;
  private readonly aretes: Float32Array;
  private faits = 0;

  constructor(
    readonly meche: Meche,
    readonly voie: number,
    readonly demi: number,
    readonly graine: number,
    private readonly anneaux: number,
    alea: () => number,
  ) {
    const milieu = (meche.brins - 1) / 2;
    const cote = voie - milieu;
    const phase = Array.from({ length: 5 }, () => alea() * TAU);
    this.contact = degToRad(meche.contact);
    this.debut = (meche.debut + 0.04 * (alea() - 0.5)) * TAU;
    this.tours = Math.min((meche.tours + 0.08 * (alea() - 0.5)) * TAU, FIN_ENROULE * TAU - this.debut);
    this.bout = (meche.bouts?.[Math.round(voie)] ?? 0) * (0.9 + 0.2 * alea());
    // le bout libre tourne plus court : ses anneaux sont plus serrés
    this.fin = Math.round((1 - (this.bout * 1.8) / (this.bout * 1.8 + this.tours * 1.2)) * (anneaux - 1));

    const pente = degToRad(meche.pente), sommet = degToRad(meche.sommet);
    const olive = degToRad(CREUX.angle), latOlive = degToRad(CREUX.lat);
    const n = this.fin + 1;
    [this.devant, this.plafond, this.plancher, this.allure, this.pentes, this.penche, this.leve, this.jeux] = Array.from({ length: 8 }, () => new Float32Array(n));
    this.aretes = new Float32Array(n * 6);

    for (let i = 0; i < n; i++) {
      const k = i / this.fin;
      const a = this.contact - this.debut - this.tours * k + TOURS_POSE * TAU;
      const rang = clamp((this.debut + this.tours * k - PREMIER) / (DERNIER - PREMIER), 0, 1);
      // la mèche s’évase et se resserre ; chaque brin flâne un peu
      const evase = 1 + 0.22 * Math.sin(a * 0.8 + phase[0] * 0.15 + meche.debut * 9);
      const flanerie = 0.024 * Math.sin(a * 1.5 + phase[1]) + 0.01 * Math.sin(a * 2.9 + phase[2]);
      const ecart = (cote * demi * 2 * (meche.lache ? 1.05 : 0.94) * evase) / ARC;
      const lat = clamp(degToRad(lerp(meche.lat[0], meche.lat[1], smoothstep(k, 0, 1))) + pente * Math.cos(a - sommet) + ecart + flanerie, -1.4, 1.4);

      const p = surLeNid(a, lat, rang, new THREE.Vector3());
      const normale = normaleDuNid(p, a, lat, rang, new THREE.Vector3());
      const boucle = (meche.lache ?? 0.012) * Math.max(0, Math.sin(a * 0.9 + graine)) ** 2;
      p.addScaledVector(normale, rang * boucle - (this.bout ? 0 : 0.1 * smoothstep(k, 0.94, 1)));

      // ceux qui tiennent l’olive passent devant elle ; au premier tour, elle n’est pas encore tombée
      const x = (a - olive - Math.round((a - olive) / TAU) * TAU) * NID.profondeur * Math.cos(lat);
      const y = (lat - latOlive) * ARC;
      const calotte = OLIVE.epais * Math.sqrt(Math.max(0, 1 - (x / OLIVE.long) ** 2 - (y / OLIVE.travers) ** 2));
      const tient = !!meche.tient && rang > 0.75;
      this.devant[i] = tient ? 1 : 0;
      this.plancher[i] = tient && calotte > 0 ? CREUX.saillie + calotte + 0.03 : -1;
      this.plafond[i] = tient ? 1 : 0.6;

      // la mèche tourne sur elle-même à l’unisson, comme les lames d’un store : c’est là que la soie apparaît
      this.allure[i] = (0.26 - 0.7 * lat + 0.28 * Math.sin(a * 1.25 + graine * 1.7) + 0.08 * Math.sin(a * 2.3 + phase[4])) * smoothstep(rang, 0.3, 0.8);
      this.jeux[i] = jeu(rang);
      this.points.push(p);
      this.normales.push(normale);
    }
    for (let i = 0; i < n; i++) {
      const t = new THREE.Vector3().subVectors(this.points[Math.min(i + 1, n - 1)], this.points[Math.max(i - 1, 0)]).normalize();
      this.tangentes.push(t);
      this.bords.push(new THREE.Vector3().crossVectors(t, this.normales[i]).normalize());
    }
  }

  /** Les deux rives de l’anneau, en longitude / latitude / distance, pour une inclinaison et une hauteur données. */
  private rives(i: number) {
    const p = this.points[i], n = this.normales[i], w = this.bords[i];
    const c = Math.cos(this.penche[i]) * this.demi, s = Math.sin(this.penche[i]) * this.demi;
    const base = Math.atan2(p.x, p.z);
    for (let r = 0; r < 2; r++) {
      const e = r * 2 - 1;
      const x = p.x + (w.x * c - n.x * s) * e + n.x * this.leve[i];
      const y = p.y + (w.y * c - n.y * s) * e + n.y * this.leve[i] - NID.centre;
      const z = p.z + (w.z * c - n.z * s) * e + n.z * this.leve[i];
      const d = Math.sqrt(x * x + y * y + z * z);
      // longitude continue autour de l’anneau, et d’un anneau au suivant
      const reference = r ? this.aretes[i * 6] : i ? this.aretes[i * 6 - 6] : base;
      let lon = Math.atan2(x, z);
      lon += Math.round((reference - lon) / TAU) * TAU;
      const o = i * 6 + r * 3;
      this.aretes[o] = lon;
      this.aretes[o + 1] = Math.asin(y / d);
      this.aretes[o + 2] = d;
    }
  }

  /** De combien il manque pour passer au-dessus de ce qui est déjà posé, en travers du ruban (c de −1 à 1). */
  private manque(i: number, c: number, relief: Relief) {
    const { aretes } = this;
    const o = i * 6, v = (c + 1) / 2;
    const lon = aretes[o] + (aretes[o + 3] - aretes[o]) * v;
    const lat = aretes[o + 1] + (aretes[o + 4] - aretes[o + 1]) * v;
    return relief.lire(lon, lat) + this.jeux[i] - (aretes[o + 2] + (aretes[o + 5] - aretes[o + 2]) * v);
  }

  /** Pose les anneaux atteints avant `theta` : chacun repose sur ce qui est déjà là, tendu d’une bosse à l’autre. */
  enrouler(theta: number, relief: Relief) {
    const { aretes, allure, pentes, penche, leve, plancher, plafond, demi } = this;
    const a = this.faits;
    const z = Math.min(this.fin + 1, Math.ceil(((theta - this.debut) / this.tours) * this.fin));
    if (z <= a) return;
    const loin = Math.min(this.fin + 1, z + 9); // on regarde un peu plus loin, pour monter en douceur

    for (let i = a; i < loin; i++) {
      leve[i] = 0;
      penche[i] = allure[i];
      this.rives(i);
      const haut = Math.max(this.manque(i, 0.9, relief), -0.03), bas = Math.max(this.manque(i, -0.9, relief), -0.03);
      pentes[i] = clamp((haut - bas) / (1.8 * demi), -0.3, 0.3);
    }
    const appui = new Float32Array(loin), cible = new Float32Array(loin);
    for (let i = a; i < loin; i++) {
      const de = Math.max(0, i - 3), vers = Math.min(loin - 1, i + 3);
      let somme = 0;
      for (let k = de; k <= vers; k++) somme += pentes[k];
      penche[i] -= somme / (vers - de + 1);
      this.rives(i);
      let h = Math.max(0, plancher[i]);
      for (let c = -1; c <= 1; c += 0.25) h = Math.max(h, this.manque(i, c, relief) - 0.03 * c * c);
      appui[i] = Math.min(h, plafond[i]);
    }
    // l’appui est élargi avant d’être lissé : arrondi, le ruban passe encore au-dessus de tout
    for (let i = a; i < loin; i++) {
      for (let k = Math.max(a, i - 2); k <= Math.min(loin - 1, i + 2); k++) cible[i] = Math.max(cible[i], appui[k]);
      leve[i] = cible[i];
    }
    for (let tour = 0; tour < 44; tour++) {
      for (let i = Math.max(a, 1); i < loin; i++) {
        const tendu = (leve[i - 1] + leve[Math.min(i + 1, loin - 1)]) / 2 - 0.004;
        leve[i] = Math.max(cible[i], tendu);
      }
    }
    this.adoucir(leve, Math.max(a, 1), loin - 1, 2);
    for (let i = a; i < z; i++) {
      this.rives(i);
      if (i > 0) relief.tendre(aretes, i);
    }
    this.faits = z;
  }

  /** Une pâte ne fait pas d’angles. */
  private adoucir(serie: Float32Array, de: number, vers: number, tours: number) {
    for (let tour = 0; tour < tours; tour++) {
      let avant = serie[de - 1];
      for (let i = de; i < vers; i++) {
        const ici = serie[i];
        serie[i] = (avant + 2 * ici + serie[i + 1]) / 4;
        avant = ici;
      }
    }
  }

  /** Fige la forme, creusée par l’olive. */
  figer() {
    this.adoucir(this.leve, 1, this.fin, 1);
    this.adoucir(this.penche, 1, this.fin, 1);
    const rives = [new THREE.Vector3(), new THREE.Vector3()];
    this.normales.forEach((n, i) => {
      const p = this.points[i].addScaledVector(n, this.leve[i]), w = this.bords[i];
      w.multiplyScalar(Math.cos(this.penche[i])).addScaledVector(n, -Math.sin(this.penche[i]));
      rives.forEach((r, k) => {
        r.copy(p).addScaledVector(w, k ? this.demi : -this.demi);
        r.y -= NID.centre;
        if (!this.devant[i]) r.multiplyScalar(tassement(r.x, r.y, r.z, r.length()));
        r.y += NID.centre;
      });
      p.addVectors(rives[0], rives[1]).multiplyScalar(0.5);
      n.crossVectors(w.subVectors(rives[1], rives[0]).normalize(), this.tangentes[i]).normalize();
    });
  }

  /**
   * Bout libre : il quitte le nid par la tangente et retombe un peu vers nous, pour que sa face prenne la lumière
   * du haut. Tous suivent le même courant, à gauche puis à droite : ils tombent emboîtés, comme une mèche de cheveux.
   */
  pendre(relief: Relief, nappe: Nappe) {
    const { points, normales, bords, fin, bout, voie, demi } = this;
    const nombre = this.anneaux - 1 - fin, pas = bout / nombre;
    const { rayon, phase } = this.meche.tient ? { rayon: 0.42 + 0.1 * voie, phase: 0 } : { rayon: 0.25 + 0.11 * voie, phase: 0.12 * voie };
    const base = normales[fin].clone(), depart = points[fin].clone().sub(points[fin - 1]).normalize();
    const chute = BAS.clone().addScaledVector(VERS_NOUS, 0.26);
    const p = points[fin].clone(), dir = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3();
    for (let i = 1; i <= nombre; i++) {
      const u = i * pas, e = Math.exp(-u / rayon), libre = smoothstep(u, 0.2, 1.1), bas = p.dot(BAS);
      dir.copy(depart).multiplyScalar(e).addScaledVector(chute, 1 - e);
      dir.addScaledVector(A_DROITE, -0.27 * libre * Math.cos(2.5 * (bas - 0.45) + phase)).addScaledVector(VERS_NOUS, 0.2 * libre * Math.cos(2.9 * bas + phase));
      dir.applyAxisAngle(A_DROITE, -0.7 * smoothstep(u, bout - 0.5, bout + 0.1)).normalize();
      p.addScaledVector(dir, pas);
      n.copy(base).lerp(VERS_NOUS, libre * 0.6).applyAxisAngle(BAS, 0.5 * libre * Math.sin(1.9 * bas + 0.6 + 2 * phase));
      n.addScaledVector(dir, -n.dot(dir)).normalize();
      points.push(p.clone());
      normales.push(n.clone());
      bords.push(new THREE.Vector3().crossVectors(dir, n));
    }

    // il repose sur le nid, puis sur les bouts déjà tombés ; il s’en écarte dès ses derniers anneaux enroulés
    const debut = fin - 8, dernier = points.length - 1;
    const pousser = (manque: (q: THREE.Vector3) => number, vers: (p: THREE.Vector3) => THREE.Vector3) => {
      const appui = new Float32Array(points.length), cible = new Float32Array(points.length);
      let chemin = 0;
      for (let i = debut + 1; i <= dernier; i++) {
        chemin += points[i].distanceTo(points[i - 1]);
        let h = 0;
        for (let c = -1; c <= 1; c += 0.25) h = Math.max(h, manque(q.copy(points[i]).addScaledVector(bords[i], c * demi)));
        appui[i] = Math.min(h, 0.5 * chemin);
      }
      for (let i = debut + 1; i <= dernier; i++) cible[i] = Math.max(appui[i], appui[i - 1], appui[Math.min(i + 1, dernier)]);
      this.adoucir(cible, debut + 1, dernier, 3);
      for (let i = debut + 1; i <= dernier; i++) points[i].addScaledVector(vers(points[i]), cible[i]);
    };
    pousser(
      (q) => {
        const y = q.y - NID.centre, d = Math.hypot(q.x, y, q.z);
        return d > 1.95 ? 0 : relief.lire(Math.atan2(q.x, q.z), Math.asin(y / d)) + 0.03 - d;
      },
      (p) => q.set(p.x, p.y - NID.centre, p.z).normalize(),
    );
    pousser((q) => nappe.lire(q) + 0.04 - q.dot(VERS_NOUS), () => VERS_NOUS);
    for (let i = debut + 1; i <= dernier; i++) {
      for (let x = 0; x < 1; x += 0.25) {
        for (let c = -1; c <= 1; c += 0.125) nappe.poser(q.lerpVectors(points[i - 1], points[i], x).addScaledVector(bords[i], c * demi));
      }
    }
  }
}

/** Enroule toutes les mèches, dans l’ordre du temps : le nid grossit comme sur la vraie fourchette. */
export function enroulerLeNid(leger: boolean) {
  const alea = seeded(20417);
  const relief = new Relief(leger ? 256 : 512);
  const anneaux = leger ? 112 : 160;
  const meches = MECHES.map((meche) => {
    const combien = leger ? Math.max(2, Math.round(meche.brins * 0.55)) : meche.brins;
    const graine = alea() * 100;
    return Array.from({ length: combien }, (_, j) => {
      const demi = (0.185 + 0.035 * alea()) * (leger ? 0.675 : 0.5);
      return new Brin(meche, (j * (meche.brins - 1)) / (combien - 1), demi, graine, anneaux, alea);
    });
  });
  const brins = meches.flat();
  // En un même point du nid, le premier arrivé reste dessous. On avance donc par secteurs d’angle, et non de temps :
  // à angle égal, l’ordre d’arrivée est celui des contacts.
  const ordre = [...brins].sort((a, b) => a.contact - b.contact);
  const SECTEUR = 0.8 * TAU;
  const fin = Math.min(...brins.map((b) => b.contact - b.debut - b.tours));
  for (let angle = -SECTEUR; angle > fin - SECTEUR; angle -= SECTEUR) ordre.forEach((b) => b.enrouler(b.contact - angle, relief));
  brins.forEach((b) => b.figer());
  relief.creuser();

  // les bouts libres, du plus bas au plus haut : chacun retombe par-dessus les précédents
  const nappe = new Nappe();
  const attache = (b: Brin) => b.points[b.fin].dot(BAS);
  brins.filter((b) => b.bout).sort((a, b) => attache(b) - attache(a)).forEach((b) => b.pendre(relief, nappe));

  // l’olive aussi projette son ombre de contact
  const centre = centreOlive(new THREE.Vector3());
  for (let i = 0; i <= 60; i++) {
    for (let j = 0; j < 120; j++) {
      const lat = (i / 60 - 0.5) * Math.PI, lon = (j / 120) * TAU, r = 0.4;
      const x = centre.x + r * Math.cos(lat) * Math.sin(lon), y = centre.y + r * Math.sin(lat) - NID.centre, z = centre.z + r * Math.cos(lat) * Math.cos(lon);
      const d = Math.hypot(x, y, z);
      relief.poser(Math.atan2(x, z), Math.asin(y / d), d);
    }
  }
  return { brins, relief, anneaux };
}
