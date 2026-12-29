import * as THREE from "three";

const { lerp, smoothstep, clamp } = THREE.MathUtils;

/** Repère de la fourchette : axe long sur y, dents vers le bas, face vers +z. */
export const FOURCHETTE = { pointe: -2.56, racine: 0.98, col: 2.42, bout: 7.1 };

const ENTRAXE = 0.33;
const BISEAU = 0.085;
const POINTE_LONGUEUR = 0.2;
const BOUT_LONGUEUR = 0.62;
const LARGEUR_COL = 0.1;

const versPointe = (y: number) => clamp((FOURCHETTE.racine - y) / (FOURCHETTE.racine - FOURCHETTE.pointe), 0, 1);
const demiDent = (y: number) => lerp(0.088, 0.066, versPointe(y));
/** Les dents se resserrent à peine vers le bas : c’est ce qui les rend élancées. */
const resserrement = (y: number) => 1 - 0.05 * versPointe(y) ** 2;
const arrondi = (t: number) => Math.sqrt(Math.max(0, 1 - (1 - clamp(t, 0, 1)) ** 2));

const LARGEUR_TETE = 1.5 * ENTRAXE + demiDent(FOURCHETTE.racine);

/** Demi-largeur hors tout : tête, épaules en doucine, col, puis manche qui s’élargit. */
function contour(y: number) {
  if (y <= FOURCHETTE.racine) return 1.5 * ENTRAXE * resserrement(y) + demiDent(y);
  if (y <= FOURCHETTE.col) {
    const u = (y - FOURCHETTE.racine) / (FOURCHETTE.col - FOURCHETTE.racine);
    return lerp(LARGEUR_TETE, LARGEUR_COL, smoothstep(u, 0.02, 1));
  }
  const v = (y - FOURCHETTE.col) / (FOURCHETTE.bout - FOURCHETTE.col);
  return LARGEUR_COL + 0.17 * Math.pow(smoothstep(v, 0, 1.05), 1.15);
}

function epaisseur(y: number) {
  if (y <= FOURCHETTE.racine) return lerp(0.062, 0.05, versPointe(y));
  if (y <= FOURCHETTE.col) return lerp(0.062, 0.094, smoothstep(y, FOURCHETTE.racine + 0.3, FOURCHETTE.col));
  return lerp(0.094, 0.062, smoothstep(y, FOURCHETTE.col, FOURCHETTE.bout));
}

const PROFIL = new THREE.CatmullRomCurve3(
  [
    [-2.56, 0.32], [-1.6, 0.1], [-0.4, -0.06], [0.6, -0.15], [1.5, -0.27], [2.42, -0.34], [3.6, -0.24], [5.2, 0.04], [7.1, 0.34],
  ].map(([y, z]) => new THREE.Vector3(0, y, z)),
);

/** Courbe de profil échantillonnée une fois : la cambrure des dents, puis celle du manche. */
const CAMBRURE = (() => {
  const points = PROFIL.getPoints(240);
  return (y: number) => {
    let a = 0, b = points.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (points[m].y > y) b = m;
      else a = m;
    }
    return lerp(points[a].z, points[b].z, clamp((y - points[a].y) / (points[b].y - points[a].y), 0, 1));
  };
})();

/** La tête est galbée en travers, comme une cuillère à peine creusée : les reflets y glissent. */
const galbe = (x: number, y: number) => 0.15 * (x / LARGEUR_TETE) ** 2 * (1 - smoothstep(y, FOURCHETTE.racine + 0.5, FOURCHETTE.col - 0.1));

const centreFente = (k: number, y: number) => (k - 1) * ENTRAXE * resserrement(y);
const demiFente = (y: number) => 0.5 * ENTRAXE * resserrement(y) - demiDent(y);
const FOND = FOURCHETTE.racine - demiFente(FOURCHETTE.racine);

/** Distance au bord le plus proche, fentes comprises : elle pilote le biseau. */
function distance(x: number, y: number) {
  const pente = (contour(y + 1e-3) - contour(y - 1e-3)) / 2e-3;
  let d = (contour(y) - Math.abs(x)) / Math.hypot(1, pente);
  for (let k = 0; k < 3; k++) {
    const dx = x - centreFente(k, Math.min(y, FOND));
    d = Math.min(d, Math.hypot(dx, Math.max(0, y - FOND)) - demiFente(Math.min(y, FOND)));
  }
  return Math.max(d, 0);
}

/** Bombé de la tête, puis arête centrale qui naît sur les épaules et file dans le manche. */
function bombe(x: number, y: number) {
  const u = x / contour(y);
  const arete = smoothstep(y, FOURCHETTE.racine + 0.12, FOURCHETTE.col - 0.1);
  return epaisseur(y) * lerp(1 + 0.2 * (1 - u * u), 1.3 - 0.62 * Math.sqrt(u * u + 0.004), arete);
}

/** Pointes et bout de manche : la section se referme en ellipse. */
function fermeture(y: number) {
  return Math.min(arrondi((y - FOURCHETTE.pointe) / POINTE_LONGUEUR), arrondi((FOURCHETTE.bout - y) / BOUT_LONGUEUR));
}

function rangees(finesse: number) {
  const y: number[] = [];
  const serie = (n: number, f: (t: number) => number, inclus = false) => {
    const total = Math.max(3, Math.round(n * finesse));
    for (let i = 0; i < total + (inclus ? 1 : 0); i++) y.push(f(i / total));
  };
  const { pointe, racine, col, bout } = FOURCHETTE;
  const quart = (t: number) => 1 - Math.cos((t * Math.PI) / 2);
  serie(9, (t) => pointe + POINTE_LONGUEUR * quart(t));
  serie(30, (t) => lerp(pointe + POINTE_LONGUEUR, FOND, t));
  serie(9, (t) => FOND + (racine - FOND) * Math.sin((t * Math.PI) / 2));
  serie(9, (t) => racine + 0.12 * quart(t));
  serie(34, (t) => lerp(racine + 0.12, col, t));
  serie(30, (t) => lerp(col, bout - BOUT_LONGUEUR, t));
  serie(12, (t) => bout - BOUT_LONGUEUR + BOUT_LONGUEUR * Math.sin((t * Math.PI) / 2), true);
  return y;
}

/**
 * La fourchette d’un seul tenant : quatre bandes côte à côte, soudées dans la tête et le manche,
 * écartées dans les dents. Normales analytiques, parce qu’un métal poli ne pardonne rien.
 */
export function fourchetteGeometry(finesse = 1): THREE.BufferGeometry {
  const colonnes = Math.max(4, Math.round(8 * finesse));
  const lignes = rangees(finesse);
  const parLigne = 4 * 2 * (colonnes + 1);
  const positions = new Float32Array(lignes.length * parLigne * 3);
  const normales = new Float32Array(lignes.length * parLigne * 3);
  const uvs = new Float32Array(lignes.length * parLigne * 2);
  const index: number[] = [];
  const n = new THREE.Vector3();
  const e = 1e-3;
  let v = 0;

  lignes.forEach((y, ligne) => {
    const ferme = fermeture(y);
    const enBas = y < FOURCHETTE.racine;
    const creux = demiFente(y) * arrondi((FOURCHETTE.racine - y) / demiFente(FOURCHETTE.racine));
    const echelle = enBas ? 1 : contour(y) / LARGEUR_TETE;
    const cambre = CAMBRURE(y);
    const pente = (CAMBRURE(y + 0.02) - CAMBRURE(y - 0.02)) / 0.04;
    const df = (fermeture(y + e) - fermeture(y - e)) / (2 * e);
    for (let bande = 0; bande < 4; bande++) {
      let xa = bande === 0 ? -contour(y) : centreFente(bande - 1, y) * echelle + creux;
      let xb = bande === 3 ? contour(y) : centreFente(bande, y) * echelle - creux;
      const milieu = enBas ? (xa + xb) / 2 : 0;
      xa = milieu + (xa - milieu) * ferme;
      xb = milieu + (xb - milieu) * ferme;
      for (const face of [1, -1]) {
        for (let c = 0; c <= colonnes; c++) {
          const x = lerp(xa, xb, 0.5 - 0.5 * Math.cos((c / colonnes) * Math.PI));
          const plein = ferme > 0.02 ? milieu + (x - milieu) / ferme : x;
          const biseau = Math.min(BISEAU, contour(y));
          const q = clamp(distance(plein, y) / biseau, 0, 1);
          const p = arrondi(q);
          const h = bombe(plein, y);
          const relief = h * ferme;
          const chute = (relief * (1 - q)) / (biseau * Math.max(ferme, 0.05));
          const z = cambre + galbe(x, y);
          const zx = (galbe(x + e, y) - galbe(x - e, y)) / (2 * e);
          const zy = pente + (galbe(x, y + e) - galbe(x, y - e)) / (2 * e);
          const dx = (distance(plein + e, y) - distance(plein - e, y)) / (2 * e);
          const dy = (distance(plein, y + e) - distance(plein, y - e)) / (2 * e);
          const hx = (bombe(plein + e, y) - bombe(plein - e, y)) / (2 * e);
          const hy = ((bombe(plein, y + e) - bombe(plein, y - e)) / (2 * e)) * ferme + h * df;
          n.set(-(face * zx * p + hx * p * p + chute * dx), -(face * zy * p + hy * p * p + chute * dy), face * p);
          if (ferme < 0.02) n.set(0, y < 0 ? -1 : 1, 0);
          n.normalize();
          positions.set([x, y, z + face * relief * p], v * 3);
          normales.set([n.x, n.y, n.z], v * 3);
          uvs.set([x, y], v * 2);
          v++;
        }
      }
    }
    if (ligne === 0) return;
    const haut = ligne * parLigne;
    const bas = haut - parLigne;
    for (let bande = 0; bande < 8; bande++) {
      const o = bande * (colonnes + 1);
      for (let c = 0; c < colonnes; c++) {
        const [a, b, d, f] = [bas + o + c, bas + o + c + 1, haut + o + c, haut + o + c + 1];
        if (bande % 2 === 0) index.push(a, b, f, a, f, d);
        else index.push(a, f, b, a, d, f);
      }
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normales, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  return geometry;
}
