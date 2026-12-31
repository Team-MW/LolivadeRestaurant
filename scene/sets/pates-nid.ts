import * as THREE from "three";

const { lerp, degToRad } = THREE.MathUtils;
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
export const FIN_ENROULE = 2.925;

/** Le nid : un sphéroïde enfilé sur les dents. */
export const NID = { centre: -0.74, largeur: 1.52, profondeur: 1.38, haut: 1.12, bas: 1.22 };
const DENTS = { largeur: 0.64, profondeur: 0.27 };
/** Rayon moyen du méridien : convertit des longueurs en latitudes. */
export const ARC = 1.3;

/** L’olive, posée sur l’épaule du nid : angle et latitude, hauteur du centre au-dessus des rubans, échelle. */
export const CREUX = { angle: -14, lat: 24, saillie: 0.24, echelle: 1.16 };
/** Ses demi-axes vus par les rubans : le long du nid, en travers, en épaisseur. */
export const OLIVE = { long: 0.5, travers: 0.44, epais: 0.38 };

/** La fourchette penche, pas la pesanteur : le bas, dans le repère de la fourchette à la pose. */
export const INCLINAISON = new THREE.Euler(-0.07, 0, -0.15);
const REDRESSE = new THREE.Quaternion().setFromEuler(INCLINAISON).invert();
export const BAS = new THREE.Vector3(0, -1, 0).applyQuaternion(REDRESSE);
export const VERS_NOUS = new THREE.Vector3(0, 0, 1).applyQuaternion(REDRESSE);
export const A_DROITE = new THREE.Vector3(1, 0, 0).applyQuaternion(REDRESSE);

/** Quatre fleuves de rubans : haut gauche, gauche, haut droite, droite. */
const HG: Direction = [-0.62, 0.78, 0.05];
const G: Direction = [-1, 0.02, 0.12];
const HD: Direction = [0.6, 0.8, -0.1];
const D: Direction = [1, 0, 0.05];

/** Le cœur d’abord ; puis les mèches venues de droite, et celles de gauche, qui finissent devant. */
export const MECHES: Meche[] = [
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

/** Du premier contact au dernier tour, en radians : c’est l’âge d’un anneau qui dit s’il est au cœur ou en surface. */
export const PREMIER = Math.min(...MECHES.map((m) => m.debut)) * TAU;
export const DERNIER = Math.max(...MECHES.map((m) => Math.min(m.debut + m.tours, FIN_ENROULE))) * TAU;

/** Point du nid pour un angle, une latitude et un rang (0 : contre les dents, 1 : en surface). */
export function surLeNid(angle: number, lat: number, rang: number, out: THREE.Vector3) {
  const serre = lerp(0.52, 0.95, rang);
  const c = Math.cos(lat) ** 2, x = Math.sin(angle), z = Math.cos(angle);
  const a2 = lerp(DENTS.largeur ** 2, (NID.largeur * serre) ** 2, c), b2 = lerp(DENTS.profondeur ** 2, (NID.profondeur * serre) ** 2, c);
  const r = 1 / Math.sqrt((x * x) / a2 + (z * z) / b2);
  return out.set(r * x, NID.centre + Math.sin(lat) * (lat > 0 ? NID.haut : NID.bas), r * z);
}

/** Normale du sphéroïde au point `p`, vers l’extérieur. */
export const normaleDuNid = (() => {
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
export const tassement = (() => {
  const olive = centreOlive(new THREE.Vector3());
  olive.y -= NID.centre;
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
