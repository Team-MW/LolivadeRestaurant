import * as THREE from "three";
import type { GoldFactory } from "../gold";
import { NID, type Rubans } from "./pates-rubans";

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

const SOMMETS = /* glsl */ `
uniform highp sampler2D uNid, uLibre;
uniform float uTheta, uTemps, uRelache, uForme;
attribute vec4 iRuban; // ligne, demi-largeur, longueur, graine
attribute vec4 iPose;  // angle du contact, début, tours, part enroulée
attribute vec3 iTeinte;
varying vec2 vCoupe;
varying vec3 vFace, vBord, vTeinte;
varying vec4 vNid; // position dans le repère de la fourchette, puis tenue du nid

vec3 enCartesien(float phi, vec3 c){
  float s = sin(phi), k = cos(phi);
  return vec3(c.x * s + c.y * k, c.z, c.x * k - c.y * s);
}
vec4 lireNid(int i, int couche){
  return texelFetch(uNid, ivec2(clamp(i, 0, ANNEAUX - 1), int(iRuban.x) * 2 + couche), 0);
}
vec3 lireLibre(float u, int couche){
  float x = clamp(u / PAS_LIBRE, 0., float(CASES - 2));
  int i = int(x);
  int ligne = int(iRuban.x) * 3 + couche;
  return mix(texelFetch(uLibre, ivec2(i, ligne), 0).xyz, texelFetch(uLibre, ivec2(i + 1, ligne), 0).xyz, x - float(i));
}

// Un anneau du nid, qui respire, puis se déroule et glisse vers le bas
vec4 surNid(int i, float phi0){
  vec4 q = lireNid(i, 0);
  float s = float(i) / float(ANNEAUX - 1);
  float r = q.x * (1. + .008 * sin(uTemps * .8 + q.z * 1.4));
  float phi = q.y, y = q.z;
  if (uRelache > 0.) {
    float retard = fract(iRuban.x * .618), large = fract(iRuban.x * .755);
    float k = clamp(uRelache * 1.8 - retard * .4 - (1. - s) * .4, 0., 1.);
    k = k * k * (3. - 2. * k);
    float a = k * 1.5708, c = cos(a), d = sin(a);
    phi = phi0 + (phi - phi0) * c + d * .5 * sin(s * 7. + iRuban.w);
    r = mix(r, .3 + .55 * large + .1 * sin(s * 11. + iRuban.w), d) + .16 * sin(2. * a) * r;
    y = y * c + (.1 - s * iRuban.z) * d - (1.2 + 4.6 * retard) * k * k * uRelache;
  }
  phi += uTheta;
  return vec4(r * sin(phi), y, r * cos(phi), phi);
}
`;

const ASSEMBLAGE = /* glsl */ `
vec3 rP, rT, rN;
float hl = iRuban.y;
{
  int i = int(position.x);
  float s = position.x / float(ANNEAUX - 1);
  float phi0 = lireNid(0, 0).y;
  float enroule = iPose.w * (uTheta - iPose.y) / iPose.z;
  float w = min(enroule, iPose.w);
  vec4 ici = surNid(i, phi0);
  vec3 pN = ici.xyz;
  vec3 tN = normalize(surNid(i + 1, phi0).xyz - surNid(i - 1, phi0).xyz);
  vec3 nN = enCartesien(ici.w, lireNid(i, 1).xyz);
  rP = pN; rT = tN; rN = nN;
  vNid.w = 1.;
  if (s > w) {
    // brin encore libre : il part du contact par la tangente, puis suit sa grande courbe
    float x = max(w, 0.) * float(ANNEAUX - 1);
    int c = int(x);
    float f = x - float(c);
    vec4 a = surNid(c, phi0), b = surNid(c + 1, phi0);
    vec3 avant = surNid(c - 1, phi0).xyz, apres = surNid(c + 2, phi0).xyz;
    float phiC = iPose.x + max(0., uTheta - iPose.y - iPose.z);
    vec3 contact = mix(a.xyz, b.xyz, f);
    contact = vec3(length(contact.xz) * sin(phiC), contact.y, length(contact.xz) * cos(phiC));
    vec3 tC = normalize(mix(b.xyz - avant, apres - a.xyz, f));
    vec3 nC = mix(lireNid(c, 1).xyz, lireNid(c + 1, 1).xyz, f);
    float u = (s - w) * iRuban.z;
    if (enroule < 0.) tC = enCartesien(phiC, enCartesien(-a.w, tC));
    vec3 ecartT = tC - enCartesien(phiC, lireLibre(0., 1));
    float amorti = exp(-u / .8);
    float onde = smoothstep(.4, 6., u) * .16;
    float phase = u * .85 - uTemps * .55 + iRuban.w;
    rP = contact + enCartesien(phiC, lireLibre(u, 0)) + ecartT * .8 * (1. - amorti);
    rT = enCartesien(phiC, lireLibre(u, 1)) + ecartT * amorti;
    rN = enCartesien(phiC, lireLibre(u, 2) + (nC - lireLibre(0., 2)) * amorti);
    rP.y += onde * sin(phase);
    rT.y += onde * .85 * cos(phase);
    // le bout libre d’un brin posé quitte sa course et vient pendre au nid
    float pendu = s > iPose.w ? smoothstep(0., 1., max((uTheta - iPose.y - iPose.z) / 1.9, uForme * step(iPose.y + iPose.z, uTheta))) : 0.;
    rP = mix(rP, pN, pendu);
    rT = mix(rT, tN, pendu);
    rN = mix(rN, nN, pendu);
    vNid.w = max(pendu, exp(-u * 5.));
  }
  rT = normalize(rT);
  rN = normalize(rN - rT * dot(rN, rT));
  vec3 rW = cross(rT, rN);

  // bord à peine froncé, chaque rive à son rythme
  float l = s * iRuban.z;
  vec4 onde = vec4(l * 5.1, l * 7.9, l * 4.6, l * 8.7) + iRuban.w * vec4(1., 2.3, 3.1, 4.7);
  vec2 fronce = vec2(sin(onde.x) + .5 * sin(onde.y), sin(onde.z) + .5 * sin(onde.w)) * .018;
  vec2 pente = vec2(5.1 * cos(onde.x) + 3.95 * cos(onde.y), 4.6 * cos(onde.z) + 4.35 * cos(onde.w)) * .018;
  bool droite = position.y > 0.;
  float bout = step(.5, position.x) * step(position.x, float(ANNEAUX) - 1.5);
  rP += rW * position.y * hl * mix(.9, 1., bout) + rN * ((droite ? fronce.y : fronce.x) + position.z * .016 * bout);
  rN = normalize(rN - rT * (droite ? pente.y : pente.x) - rW * (fronce.y - fronce.x) / (2. * hl));
  vNid.xyz = enCartesien(-uTheta, vec3(rP.z, rP.x, rP.y));
  vCoupe = position.yz;
  vFace = normalMatrix * rN;
  vBord = normalMatrix * rW;
  vTeinte = iTeinte;
  vNormalMapUv = vec2(l + iRuban.w * 3.1, position.y * hl + iRuban.w * 1.7) * uFoilRepeat;
  vRoughnessMapUv = vNormalMapUv;
}
`;

const CREUX = /* glsl */ `
uniform sampler2D uRelief;
uniform float uForme;
uniform mat3 uVersNid;
varying vec4 vNid;
vec2 lireRelief(vec3 q, float d){
  return texture2D(uRelief, vec2(atan(q.x, q.z) / 6.2831853, asin(q.y / d) / 3.14159265 + .5)).rg;
}
// Ce qui dépasse autour du point, puis ce que croise le reflet : l’or ne s’assombrit que s’il réfléchit de l’or
float creux(vec3 reflet){
  vec3 q = vNid.xyz - vec3(0., NID_CENTRE, 0.);
  float d = length(q);
  vec2 h = lireRelief(q, d);
  float c = clamp((h.x - d - .002) / .05, 0., 1.) * .8 + clamp((h.y - d) / .2, 0., 1.) * .7;
  vec3 a = q + reflet * .06, b = q + reflet * .15;
  float da = length(a), db = length(b);
  c += clamp((lireRelief(a, da).x - da) / .05, 0., 1.) * .4 + clamp((lireRelief(b, db).x - db) / .08, 0., 1.) * .3;
  return min(c, 1.) * vNid.w * uForme;
}
`;

const OMBRE = /* glsl */ `
{
  float c = creux(uVersNid * reflect(-geometryViewDir, normal));
  vec3 ombre = pow(vTeinte * .92, vec3(c * 2.2)) * (1. - .94 * c);
  reflectedLight.indirectSpecular *= ombre;
  reflectedLight.directSpecular *= ombre;
}
`;

const NORMALE = THREE.ShaderChunk.normal_fragment_begin.replace(
  "normalize( vNormal )",
  "normalize( vFace * vCoupe.y + vBord * sign( vCoupe.x ) * smoothstep( .78, 1., abs( vCoupe.x ) ) * .9 )",
);

export function matiereRubans(gold: GoldFactory, rubans: Rubans, etat: EtatRubans) {
  const material = gold.make({ color: 0xffffff, roughness: 0.3, relief: 0.3, repeat: 0.3 });
  const base = material.onBeforeCompile;
  material.defines = {
    ...material.defines,
    ANNEAUX: rubans.anneaux,
    CASES: rubans.cases,
    PAS_LIBRE: rubans.pasLibre.toFixed(4),
    NID_CENTRE: NID.centre.toFixed(4),
  };
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    Object.assign(shader.uniforms, etat, { uNid: { value: rubans.nid }, uLibre: { value: rubans.libre }, uRelief: { value: rubans.relief } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${SOMMETS}`)
      .replace("#include <color_vertex>", `#include <color_vertex>\n${ASSEMBLAGE}`)
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = rN;")
      .replace("#include <begin_vertex>", "vec3 transformed = rP;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vCoupe;\nvarying vec3 vFace, vBord, vTeinte;\n${CREUX}`)
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>\n${OMBRE}`)
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= vTeinte;")
      .replace("#include <normal_fragment_begin>", NORMALE);
  };
  material.customProgramCacheKey = () => "pates-ruban";
  return material;
}
