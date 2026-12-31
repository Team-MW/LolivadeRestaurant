import * as THREE from "three";
import type { GoldFactory } from "../gold";
import { BAS, NID } from "./pates-nid";
import type { Rubans } from "./pates-rubans";

export interface EtatRubans {
  /** Rotation de la fourchette, en radians : c’est elle qui enroule tout. */
  uTheta: { value: number };
  uTemps: { value: number };
  /** 0 : nid serré, 1 : tous les rubans ont glissé des dents. */
  uRelache: { value: number };
  /** À quel point le nid est formé : dose les ombres de contact, et fait retomber les derniers bouts. */
  uForme: { value: number };
  /** De l’espace caméra vers le repère tournant de la fourchette. */
  uVersNid: { value: THREE.Matrix3 };
}

const RELIEF = /* glsl */ `
uniform sampler2D uRelief;
// Distance de ce qui affleure, floutée serré puis large, dans la direction d’un point relatif au centre du nid
vec2 lireRelief(vec3 q, float d){
  return texture2D(uRelief, vec2(atan(q.x, q.z) / 6.2831853, asin(q.y / d) / 3.14159265 + .5)).rg;
}
`;

// « centroid » : sur une tranche plus fine qu’un pixel, on lit la valeur sur la matière et non à côté, sinon l’arête pétille
const VARYINGS = /* glsl */ `
centroid varying vec2 vCoupe; // en travers du ruban, puis dans son épaisseur
centroid varying vec3 vFace, vBord;
centroid varying vec4 vNid; // position dans le repère de la fourchette, puis appartenance au nid
varying vec4 vTeinte;
varying float vFond;
`;

const SOMMETS = /* glsl */ `
uniform highp sampler2D uNid, uLibre;
uniform float uTheta, uTemps, uRelache, uForme;
attribute vec4 iRuban;  // ligne, demi-largeur, longueur, graine
attribute vec4 iPose;   // angle du contact, début, tours, part enroulée
attribute vec4 iTeinte; // couleur, satin
attribute vec2 iBrin;   // place dans la mèche, puis 1 s’il tient l’olive
${VARYINGS}
vec3 enCartesien(float phi, vec3 c){
  float s = sin(phi), k = cos(phi);
  return vec3(c.x * s + c.y * k, c.z, c.x * k - c.y * s);
}
vec3 lireNid(int i, int couche){
  return texelFetch(uNid, ivec2(clamp(i, 0, ANNEAUX - 1), int(iRuban.x) * 2 + couche), 0).xyz;
}
vec3 lireLibre(float u, int couche){
  float x = clamp(u / PAS_LIBRE, 0., float(CASES - 2));
  int i = int(x);
  int ligne = int(iRuban.x) * 3 + couche;
  return mix(texelFetch(uLibre, ivec2(i, ligne), 0).xyz, texelFetch(uLibre, ivec2(i + 1, ligne), 0).xyz, x - float(i));
}

float glisse; // de 0 à 1 : le brin se desserre et quitte les dents

// Un anneau à sa place dans le nid, qui respire ; les bouts qui pendent se balancent
vec4 anneau(float x){
  x = clamp(x, 0., float(ANNEAUX - 1));
  int i = min(int(x), ANNEAUX - 2);
  float s = x / float(ANNEAUX - 1);
  vec3 q = mix(lireNid(i, 0), lireNid(i + 1, 0), x - float(i));
  float r = q.x * (1. + .008 * sin(uTemps * .8 + q.z * 1.4) + .3 * glisse * s);
  q.z -= glisse * glisse * (8. + 5. * s);
  float bout = max(0., s - iPose.w) * iRuban.z;
  vec2 vent = bout * bout * .018 * vec2(sin(uTemps * .9 + iRuban.x * .5 - bout), cos(uTemps * .7 + iRuban.x * .4 - bout));
  float phi = q.y + uTheta;
  return vec4(r * sin(phi) + vent.x, q.z, r * cos(phi) + vent.y, phi);
}
vec3 face(float x, float phi){
  int i = min(int(x), ANNEAUX - 2);
  return enCartesien(phi, mix(lireNid(i, 1), lireNid(i + 1, 1), x - float(i)));
}
vec3 tangente(float x){ return normalize(anneau(x + 1.).xyz - anneau(x - 1.).xyz); }
vec3 tourner(vec3 v, vec3 axe, float a){ return v * cos(a) + cross(axe, v) * sin(a) + axe * dot(axe, v) * (1. - cos(a)); }
// Un ruban qui pend pivote sur lui-même : il nous montre sa face plutôt que sa tranche
vec3 versNous(vec3 n, float u, float phi){ return mix(n, vec3(0., 0., cos(phi) < 0. ? -1. : 1.), .75 * smoothstep(.15, 1.1, u)); }

// Rayon du nid au plus large entre deux hauteurs : ce qui pend tombe d’aplomb depuis là
float ventre(float lon, float haut, float bas){
  float r = 0.;
  for (int i = 0; i < 6; i++) {
    float lat = mix(haut, bas, float(i) / 5.);
    r = max(r, texture2D(uRelief, vec2(lon / 6.2831853, lat / 3.14159265 + .5)).x * cos(lat));
  }
  return r;
}

// Là où le brin quitte le nid, et à quel point le fil est encore tendu
struct Attache { vec3 p, t, n; float phi, tendu; };

// Sans tension, il quitte son attache par la tangente et retombe en s’évasant, comme une jupe
void pendre(Attache a, float u, out vec3 P, out vec3 T, out vec3 N){
  float rayon = .28 + .2 * iBrin.x, e = exp(-u / rayon);
  vec3 dehors = normalize(a.n - BAS * dot(a.n, BAS));
  vec3 chute = BAS + dehors * .22;
  vec2 onde = .1 * smoothstep(.3, 3., u) * vec2(sin(u * 1.7 + iRuban.w - uTemps * .5), sin(u * 2.3 + iRuban.w * 1.7 - uTemps * .4));
  P = a.p + a.t * (rayon * (1. - e) + onde.x) + chute * (u - rayon * (1. - e)) + dehors * onde.y;
  T = normalize(a.t * (e + onde.x * .6) + chute * (1. - e) + dehors * .23 * smoothstep(.3, 3., u) * cos(u * 2.3 + iRuban.w * 1.7 - uTemps * .4));
  N = tourner(versNous(a.n, u, a.phi), BAS, smoothstep(0., 1.6, u) * .8 * sin(u * .9 + iRuban.w - uTemps * .3));
  // au dénouement, il glisse par-dessus le nid au lieu de le traverser
  if (uRelache > 0.) {
    float r = length(P.xz);
    float haut = atan(a.p.y - NID_CENTRE, length(a.p.xz)), bas = max(atan(P.y - NID_CENTRE, r), -1.);
    float manque = ventre(atan(P.x, P.z) - uTheta, haut, bas) + .04 + .07 * iBrin.x - r;
    P.xz += P.xz / r * .5 * (manque + sqrt(manque * manque + .004)) * smoothstep(0., .25, u) * (1. - smoothstep(.4, .6, uRelache));
  }
}

// Le brin libre, à la distance u de son attache : tant qu’il est long il suit sa grande courbe, puis sa fin retombe
void brinLibre(Attache a, float u, out vec3 P, out vec3 T, out vec3 N){
  pendre(a, u, P, T, N);
  if (a.tendu <= 0.) return;
  vec3 ecartT = a.t - enCartesien(a.phi, lireLibre(0., 1));
  vec3 ecartN = a.n - enCartesien(a.phi, lireLibre(0., 2));
  float amorti = exp(-u / .8);
  float phase = u * .85 - uTemps * .55 + iRuban.w;
  float onde = smoothstep(.4, 6., u) * .16;
  vec3 L = a.p + enCartesien(a.phi, lireLibre(u, 0)) + ecartT * .8 * (1. - amorti);
  vec3 M = enCartesien(a.phi, lireLibre(u, 1)) + ecartT * amorti;
  L.y += onde * sin(phase);
  M.y += onde * .85 * cos(phase);
  P = mix(P, L, a.tendu);
  T = mix(T, M, a.tendu);
  N = mix(N, enCartesien(a.phi, lireLibre(u, 2)) + ecartN * amorti, a.tendu);
}
`;

const ASSEMBLAGE = /* glsl */ `
vec3 rP, rT, rN;
float hl = iRuban.y;
{
  const float DERNIER = float(ANNEAUX - 1);
  float s = position.x / DERNIER;
  // enfin tout glisse des dents, un brin après l’autre
  glisse = clamp((uRelache - .5 - .3 * fract(iRuban.x * .618)) / .3, 0., 1.);
  vec4 a = anneau(position.x);
  rP = a.xyz;
  rT = tangente(position.x);
  rN = face(position.x, a.w);
  vNid.w = 1.;

  // la part enroulée suit la fourchette ; à rebours, le même mouvement déroule tout, et libère d’abord l’olive
  float w = min(iPose.w * (uTheta - iPose.y) / iPose.z, iPose.w) - iPose.w * .2 * iBrin.y * smoothstep(0., .16, uRelache);
  if (s > w) {
    float x = max(w, 0.) * DERNIER;
    vec4 c = anneau(x);
    float phi = w < 0. ? iPose.x : c.w;
    vec3 t = tangente(x);
    Attache attache;
    attache.p = vec3(length(c.xz) * sin(phi), c.y, length(c.xz) * cos(phi));
    attache.t = enCartesien(phi - c.w, vec3(t.z, t.x, t.y));
    attache.n = face(x, phi);
    attache.phi = phi;
    attache.tendu = uRelache > 0. ? 0. : smoothstep(1.5, 6., (1. - max(w, 0.)) * iRuban.z);

    vec3 P, T, N;
    float u = (s - w) * iRuban.z;
    brinLibre(attache, u, P, T, N);

    // le bout du ruban a sa forme à lui dans la mèche qui pend : il la prend en se posant, et la garde en s’en allant
    float pose = 0.;
    if (s > iPose.w) {
      float fini = max(0., uTheta - iPose.y - iPose.z), debut = (iPose.w - w) * iRuban.z;
      pose = uRelache > 0. ? smoothstep(.14, 0., iPose.w - w) : smoothstep(0., 1., max(fini / 1.9, uForme));
      if (debut > 0. && pose > 0.) {
        vec3 P0, T0, N0;
        brinLibre(attache, debut, P0, T0, N0);
        rP += P0 - anneau(iPose.w * DERNIER).xyz;
        pose *= smoothstep(0., debut + 1e-3, u - debut);
      }
    }
    rP = mix(P, rP, pose);
    rT = mix(T, rT, pose);
    rN = mix(N, versNous(rN, (s - iPose.w) * iRuban.z, phi), pose);
    vNid.w = max(pose, exp(-u * 5.));
  }

  rT = normalize(rT);
  rN = normalize(rN - rT * dot(rN, rT));
  vec3 rW = cross(rT, rN);

  // bords à peine froncés, chaque rive à son rythme ; plus libres loin du nid
  float l = s * iRuban.z;
  float ampleur = mix(.026, .013, vNid.w) * (1. + .6 * sin(l * 1.1 + iRuban.w * 5.));
  vec4 onde = vec4(l * 5.1, l * 7.9, l * 4.6, l * 8.7) + iRuban.w * vec4(1., 2.3, 3.1, 4.7);
  vec2 fronce = vec2(sin(onde.x) + .5 * sin(onde.y), sin(onde.z) + .5 * sin(onde.w)) * ampleur;
  vec2 pente = vec2(5.1 * cos(onde.x) + 3.95 * cos(onde.y), 4.6 * cos(onde.z) + 4.35 * cos(onde.w)) * ampleur;
  bool droite = position.y > 0.;
  // les bouts sont coupés en biseau, comme un ruban
  float coupe = clamp(min(s, 1. - s) * iRuban.z / .17, 0., 1.);
  float y = droite ? 1. : mix(1., -1., coupe);
  rP += rW * y * hl + rN * ((droite ? fronce.y : fronce.x) * coupe + position.z * .016 * step(1e-4, coupe));
  rN = normalize(rN - rT * (droite ? pente.y : pente.x) - rW * (fronce.y - fronce.x) / (2. * hl));

  vNid.xyz = enCartesien(-uTheta, vec3(rP.z, rP.x, rP.y));
  vFond = smoothstep(.1, -1.5, rP.z);
  vCoupe = position.yz;
  vFace = normalMatrix * rN;
  vBord = normalMatrix * rW;
  vTeinte = iTeinte;
  vNormalMapUv = vec2(l + iRuban.w * 3.1, y * hl + iRuban.w * 1.7) * uFoilRepeat;
  vRoughnessMapUv = vNormalMapUv;
}
`;

const CREUX = /* glsl */ `
uniform float uForme;
uniform mat3 uVersNid;
${VARYINGS}
// Ce qui dépasse autour du point, puis ce que croise le reflet : l’or ne s’assombrit que s’il réfléchit de l’or
float creux(vec3 reflet){
  vec3 q = vNid.xyz - vec3(0., NID_CENTRE, 0.);
  float d = length(q);
  vec2 h = lireRelief(q, d);
  float c = clamp((h.x - d - .002) / .05, 0., 1.) * .8 + clamp((h.y - d) / .2, 0., 1.) * .7;
  vec3 a = q + reflet * .06, b = q + reflet * .15;
  float da = length(a), db = length(b);
  c += clamp((lireRelief(a, da).x - da) / .05, 0., 1.) * .4 + clamp((lireRelief(b, db).x - db) / .08, 0., 1.) * .3;
  // un sillon de chaque côté du ruban : il suffit tant que le nid se forme, et détache les bouts qui pendent
  float sillon = smoothstep(.4, 1., abs(vCoupe.x)) * mix(.45, .3, uForme);
  // dans le nid, la tranche fait face à sa voisine : elle reste dans l’ombre
  float tranche = (1. - smoothstep(.9, 1., abs(vCoupe.y))) * .9;
  return max(sillon, max(min(c, 1.), tranche) * uForme * vNid.w);
}
`;

const OMBRE = /* glsl */ `
{
  float c = creux(uVersNid * reflect(-geometryViewDir, normal));
  vec3 ombre = pow(vTeinte.rgb * .92, vec3(c * 2.2)) * (1. - .94 * c) * mix(1., .22, vFond);
  reflectedLight.indirectSpecular *= ombre;
  reflectedLight.directSpecular *= ombre;
  // au fond d’un pli aucune lampe n’arrive : l’éclat y est rabattu
  vec3 total = reflectedLight.indirectSpecular + reflectedLight.directSpecular;
  float rabat = min(1., mix(12., .3, smoothstep(.4, .85, c)) / max(max(total.r, total.g), 1e-4));
  reflectedLight.indirectSpecular *= rabat;
  reflectedLight.directSpecular *= rabat;
}
`;

const NORMALE = THREE.ShaderChunk.normal_fragment_begin.replace(
  "normalize( vNormal )",
  "normalize( vFace * vCoupe.y + vBord * sign( vCoupe.x ) * smoothstep( .78, 1., abs( vCoupe.x ) ) * .9 )",
);

export function matiereRubans(gold: GoldFactory, rubans: Rubans, etat: EtatRubans) {
  const material = gold.make({ color: 0xffffff, roughness: 0.33, relief: 0.3, repeat: 0.3 });
  const base = material.onBeforeCompile;
  material.defines = {
    ...material.defines,
    ANNEAUX: rubans.anneaux,
    CASES: rubans.cases,
    PAS_LIBRE: rubans.pasLibre.toFixed(4),
    NID_CENTRE: NID.centre.toFixed(4),
    BAS: `vec3(${BAS.toArray().map((x) => x.toFixed(4)).join(", ")})`,
  };
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    Object.assign(shader.uniforms, etat, { uNid: { value: rubans.nid }, uLibre: { value: rubans.libre }, uRelief: { value: rubans.relief } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${RELIEF}${SOMMETS}`)
      .replace("#include <color_vertex>", `#include <color_vertex>\n${ASSEMBLAGE}`)
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = rN;")
      .replace("#include <begin_vertex>", "vec3 transformed = rP;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${RELIEF}${CREUX}`)
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= vTeinte.rgb;")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nroughnessFactor *= vTeinte.w;")
      .replace("#include <normal_fragment_begin>", NORMALE)
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>\n${OMBRE}`);
  };
  material.customProgramCacheKey = () => "pates-ruban";
  return material;
}

/** Or poli de la fourchette ; les dents s’éteignent là où elles plongent dans le nid. */
export function matiereFourchette(gold: GoldFactory, { uForme }: EtatRubans) {
  const material = gold.make({ alloy: "jaune", roughness: 0.16, relief: 0.2, repeat: 0.3 });
  const base = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    shader.uniforms.uForme = uForme;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vHaut;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvHaut = position.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vHaut;\nuniform float uForme;")
      .replace(
        "#include <aomap_fragment>",
        `#include <aomap_fragment>
         {
           float c = uForme * smoothstep(.72, .22, vHaut) * smoothstep(-2.2, -1.8, vHaut);
           vec3 ombre = pow(diffuseColor.rgb, vec3(c * 1.6)) * (1. - .9 * c);
           reflectedLight.indirectSpecular *= ombre;
           reflectedLight.directSpecular *= ombre;
         }`,
      );
  };
  material.customProgramCacheKey = () => "pates-fourchette";
  return material;
}
