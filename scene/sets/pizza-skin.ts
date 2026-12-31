import * as THREE from "three";
import { ALLOYS, type Alloy } from "../gold";
import type { Kit } from "../types";
import { GRAIN_GLSL, type Grain } from "./pizza-grain";
import { lightForFood, type Studio } from "./pizza-light";
import { MAP_REACH } from "./pizza-map";
import { BASE_Y, POOL_EDGE } from "./pizza-recipe";

/** Largeur, en unités, de la zone qui gonfle derrière le front. */
export const SWELL = 1.15;

export interface SkinUniforms {
  /** Avancement du décor. */
  uProgress: { value: number };
  /** Rayon atteint par la transformation. */
  uFront: { value: number };
  /** Onde de l’impact : rayon, amplitude, creux central. */
  uRipple: { value: THREE.Vector3 };
  /** Les temps forts : l’olive touche la pâte, première coupe, l’olive repart. */
  uBeats: { value: THREE.Vector3 };
  /** Écart entre les parts : leurs tranches restent dans l’ombre tant qu’elles se touchent. */
  uOpen: { value: number };
  /** Centre de l’olive dans la scène : elle se reflète dans l’or qu’elle survole. */
  uOlive: { value: THREE.Vector3 };
  /** Carte de la garniture : fromage, pente, ombres. */
  uMap: { value: THREE.Texture };
}

/** Partagé par les sommets et les pixels : épaisseur du fromage et empreinte de la roulette. */
const SHAPE_GLSL = /* glsl */ `
uniform float uProgress, uFront;
uniform vec3 uRipple, uBeats;

// le seuil des mares descend : elles naissent en leur centre, s’étalent, puis se rejoignent
float poolRise(float field, float behind) {
  return field - mix(1.7, ${POOL_EDGE}, smoothstep(.25, 1.6, behind));
}
// ménisque : pente de l’épaisseur, bord franc puis dôme à peine bombé
float meltSlope(float rise) { return .95 * exp(-max(rise, 0.) * 10.) * smoothstep(-.02, .07, rise) + .07; }
// les sommets, trop espacés pour ce bord, suivent une rampe plus douce
float meltHeight(float rise) { return .075 * smoothstep(-.14, .32, rise) + .03 * max(rise, 0.); }
float rolled(vec3 cut) { return smoothstep(cut.z, cut.z + .012, uProgress); }
`;

const VERTEX_PARS = /* glsl */ `
attribute vec3 aPizza, aAlong0, aAlong1, aAround1, aCut, aPart;
attribute vec4 aZone;
varying vec3 vBaked, vCut, vPart;
varying vec4 vZone;
varying vec2 vFlat;
varying float vBehind;
${SHAPE_GLSL}
`;

const VERTEX_SHAPE = /* glsl */ `
float unrolled = length(uv);
vec3 outward = vec3(uv.x, 0., uv.y) / max(unrolled, 1e-4);
float behind = uFront - unrolled;
float stretch = length(aAlong1);

// levée : la pâte dépasse un peu sa forme, puis se pose
float x = clamp(behind / ${SWELL.toFixed(2)}, 0., 1.);
float grown = x * x * (3. - 2. * x) + 5.5 * x * x * x * (1. - x) * (1. - x);
float growth = -(6. * x * (1. - x) + 5.5 * x * x * (1. - x) * (3. - 5. * x)) / ${SWELL.toFixed(2)} * stretch;

// onde circulaire et creux de l’impact
float q = unrolled - uRipple.x;
float envelope = exp(-q * q * 4.5) * uRipple.y;
float dent = exp(-unrolled * unrolled * 5.) * uRipple.z;
float wave = cos(q * 9.) * envelope - dent;
float waveSlope = (-9. * sin(q * 9.) - 9. * q * cos(q * 9.)) * envelope + 10. * unrolled * dent;

vec3 along = mix(aAlong0, aAlong1, grown) + (aPizza - position) * growth;
along.y += waveSlope * stretch;
vec3 around = mix(vec3(-position.z, 0., position.x), aAround1, grown);
vec3 objectNormal = normalize(cross(around, along) + vec3(0., 1e-6, 0.));
if (abs(aPart.x) > 1.5) objectNormal = vec3(0., -1., 0.);
else if (abs(aPart.x) > .5) {
  // la tranche : la feuille y est posée dans le plan de coupe
  objectNormal = aPart.x * vec3(-outward.z, 0., outward.x);
  vNormalMapUv = vRoughnessMapUv = vec2(length(aPizza.xz), aPizza.y) * uFoilRepeat;
}
`;

const VERTEX_PLACE = /* glsl */ `
vec3 transformed = mix(position, aPizza, grown);
float press = rolled(aCut) * .012 * exp(-aCut.x * aCut.x * 1500.);
transformed.y += wave + (meltHeight(poolRise(aZone.z, behind)) - press) * aPart.y;
// tant que la pizza lève, ses tranches n’existent pas encore : réduites à un point
if (abs(aPart.x) == 1. && uProgress < uBeats.y) transformed = vec3(0.);
vBaked = aPizza;
vCut = aCut;
vPart = aPart;
vZone = aZone;
vFlat = uv;
vBehind = behind;
`;

const FRAGMENT_PARS = /* glsl */ `
varying vec3 vBaked, vCut, vPart;
varying vec4 vZone;
varying vec2 vFlat;
varying float vBehind;
uniform mat3 normalMatrix;
uniform sampler2D uMap;
uniform vec3 uOlive;
uniform float uOpen;
uniform vec3 uJaune, uClair, uRose, uCuivre, uBlanc, uBrule;
${GRAIN_GLSL}
${SHAPE_GLSL}

vec3 skinTint;
vec2 skinSlope;
float skinSatin, skinFoil, skinShade, skinCream, skinGloss, skinBounce, skinGlow, skinCrumb;

// pâte crue : un or mat et souple, étalé à la main et poudré de farine
void dressDough(vec2 c, vec3 broad, vec3 middle, vec3 fine) {
  float flour = smoothstep(-.1, .7, broad.x * 1.5 + middle.x * .4 + fine.x * .25);
  skinTint = mix(mix(uJaune, uClair, .6), uBlanc, flour * .45);
  skinSatin = mix(.6, .9, flour);
  skinFoil = .05;
  // les doigts ont laissé des creux ; le bord, où la pâte s’est amassée, est resté bosselé
  vec3 dent = swell(c * 2.5 + 5.3);
  float lip = smoothstep(-.1, .25, vZone.x);
  skinSlope = c * -.04 + broad.yz * mix(.04, .13, lip) + middle.yz * mix(.012, .05, lip) + dent.yz * max(-.05 - dent.x, 0.) * .5;
}

// croûte : pâle au pied, dorée puis ambrée au sommet, tigrée là où la flamme a léché les cloques
void dressCrust(vec2 c, vec3 broad, vec3 middle, vec3 fine, float amount) {
  float crown = smoothstep(.16, .42, vZone.x) * (1. - smoothstep(1., 1.35, vZone.x));
  float toast = crown * clamp(vZone.y + middle.x * .3 + fine.x * .12, 0., 1.);
  vec2 wobble = vec2(middle.x, fine.x) * .5;
  vec4 large = blisters(c * 4.6 + wobble, smoothstep(.30, .85, toast) * .85);
  vec4 small = blisters(c * 11. - wobble.yx + 4., smoothstep(.16, .75, toast) * .92);
  vec4 spot = large.x > small.x ? large : small;
  float burn = smoothstep(.0, .7, spot.x + fine.x * .35) * mix(.5, 1., spot.w);

  vec3 crust = mix(uClair, uJaune, smoothstep(-.1, .35, toast + broad.x * .35));
  crust = mix(crust, mix(uJaune, uRose, .6) * .78, smoothstep(.15, .7, toast) * .9);
  crust = mix(crust, uBrule * .8, smoothstep(.0, .25, spot.x) * .6);
  crust = mix(crust, uBrule * .10, burn);

  skinTint = mix(skinTint, crust, amount);
  skinSatin = mix(skinSatin, mix(.82, .95, burn), amount);
  skinFoil = mix(skinFoil, .14, amount);
  // le creux entre deux cloques voit moins de lumière que leurs sommets
  skinShade *= mix(1., mix(.62, 1., smoothstep(-.05, .34, toast)), crown * amount);
  skinGloss = .10 * amount * (1. - burn * .5);
  skinSlope = mix(skinSlope, middle.yz * .05 + fine.yz * .03 + spot.yz * .012, amount);
}

// sauce : de la tomate concassée, en or cuivré ; l’huile y fait des plages luisantes
void dressSauce(vec3 broad, vec3 middle, vec3 fine, float thin, float amount) {
  float pulp = clamp(.35 + broad.x * .4 + middle.x * .7 + fine.x * .5, 0., 1.);
  float oily = smoothstep(-.25, .35, broad.x + middle.x * .5);
  skinTint = mix(skinTint, mix(uCuivre * .72, uRose * .9, pulp * pulp * .6) * (1. - thin * .55), amount);
  skinSatin = mix(skinSatin, .56, amount);
  skinGloss = mix(skinGloss, mix(.22, .62, oily), amount);
  skinFoil *= 1. - amount;
  skinSlope = mix(skinSlope, broad.yz * .05 + middle.yz * .12 + fine.yz * .045, amount);
}

// mozzarella : bords minces où la sauce transparaît, cœur nacré, quelques cloques dorées
void dressCheese(vec2 c, vec3 broad, vec3 middle, vec3 fine, float rise, vec2 rim, float bake, float amount) {
  vec4 blister = blisters(c * 4.2 + 9. + middle.x * .6, .5 * bake);
  // tout juste versé, il est encore blanc jusqu’au bord
  float thick = smoothstep(.0, .28, rise + (1. - bake) * .2);
  float golden = smoothstep(.0, .8, blister.x + fine.x * .5) * mix(.35, 1., blister.w) * thick;
  vec3 cheese = mix(mix(uRose, uClair, .55), mix(uBlanc, uClair, .16), thick);
  skinTint = mix(skinTint, mix(cheese, mix(uJaune, uRose, .5) * .9, golden * .75), amount);
  skinSatin = mix(skinSatin, .8, amount);
  skinGloss = mix(skinGloss, .34, amount);
  skinFoil *= 1. - amount;
  skinCream = amount;
  skinSlope = mix(skinSlope, meltSlope(rise) * rim + broad.yz * .03 + middle.yz * .035 + blister.yz * .006, amount);
}

void dressTop() {
  vec2 c = vFlat;
  vec3 broad = swell(c * 1.7), middle = swell(c * 4.6 + 3.1);
  // l’octave fine est tournée puis tordue par la précédente : aucune trame ne doit se lire dans les reflets
  const mat2 turned = mat2(.80, .60, -.60, .80);
  vec3 fine = swell(turned * c * 13. + middle.yz * .22 + 7.7);
  fine.yz = fine.yz * turned;
  vec4 map = texture2D(uMap, c / ${(MAP_REACH * 2).toFixed(2)} + .5);
  map.xyz *= 1. - smoothstep(-.2, .0, vZone.x);
  float bake = smoothstep(.75, 1.7, vBehind);
  float shore = vZone.x + middle.x * .045 + fine.x * .02;
  float onCrust = smoothstep(.115, .135, shore);
  skinShade = 1.;
  skinCream = skinGloss = skinCrumb = 0.;
  skinBounce = (1. - smoothstep(.35, .62, vZone.x)) * bake;

  dressDough(c, broad, middle, fine);
  if (onCrust * bake > 0.) dressCrust(c, broad, middle, fine, onCrust * bake);

  // la sauce court derrière l’onde, en nappe ; son bord d’attaque fait un bourrelet qui accroche la lumière
  float tide = vBehind - .22 + (broad.x * .22 + middle.x * .05) * smoothstep(.0, 1.2, length(c));
  float sauce = (1. - onCrust) * smoothstep(.0, .025, tide);
  if (sauce > 0.) dressSauce(broad, middle, fine, (1. - smoothstep(.0, .12, .135 - shore)) * bake, sauce);
  vec2 er = normalize(c + 1e-5);
  skinSlope -= er * .55 * exp(-pow2((tide - .035) / .035)) * (1. - onCrust);

  float rise = poolRise(map.x + middle.x * .035, vBehind);
  float soft = fwidth(rise);
  float cheese = smoothstep(-soft, soft, rise);
  if (cheese > 0.) dressCheese(c, broad, middle, fine, rise, map.yz, bake, cheese);

  // --- ombres de contact
  float foot = shore - .125;
  skinShade *= 1. - .75 * exp(-pow2(foot) * (foot > 0. ? 160. : 420.)) * bake;
  skinShade *= 1. - .6 * exp(min(rise, 0.) * 16.) * (1. - cheese) * sauce;
  // l’ombre arrive avec la garniture ; celle de l’olive repart avec elle
  float present = smoothstep(vZone.w - .02, vZone.w + .004, uProgress);
  if (vZone.w < uBeats.x + .01) present *= present * (1. - smoothstep(uBeats.z, uBeats.z + .05, uProgress));
  skinShade *= 1. - map.w * present;
  skinShade *= mix(.25, 1., smoothstep(-.12, .02, vBaked.y));

  // --- le trait de la roulette : un sillon fin et noir, aux lèvres à peine arrondies ; de loin, il pâlit sans se rompre en pointillé
  float width = max(.0055, fwidth(vCut.x) * .8), cut = rolled(vCut) * .0055 / width;
  skinShade *= 1. - .95 * cut * exp(-pow2(vCut.x / width));
  skinSlope += vec2(-er.y, er.x) * vCut.y * cut * cut * vCut.x * 45. * exp(-vCut.x * vCut.x * 5000.);
  // un éclat court le long du trait, juste derrière la roulette
  skinGlow = exp(-pow2((uProgress - vCut.z - .004) / .004) - pow2(vCut.x / .03));
}

void dressSide() {
  // la coupe : mie claire et alvéolée, peau dorée, puis un filet de sauce et la nappe de fromage
  float depth = (1. - vPart.y) * vPart.z, up = vBaked.y - (${BASE_Y});
  vec2 c = vec2(length(vBaked.xz), vBaked.y);
  vec3 grain = swell(c * 9.);
  float bread = smoothstep(-.1, .15, vZone.x);
  vec4 holes = blisters(c * vec2(4.6, 6.4) + grain.x * .35, .95 * bread), pores = blisters(c * vec2(13., 17.) + 5., .72);
  float airy = max(smoothstep(.0, .3, holes.x), smoothstep(.05, .45, pores.x) * .55);
  // chaque alvéole est sombre au fond, et prend le jour sur sa lèvre basse
  float lip = clamp(holes.z * .07 * bread + pores.z * .02, -.25, .3);

  skinCrumb = smoothstep(.015, .05, depth) * smoothstep(.01, .04, up);
  skinTint = mix(mix(uJaune, uBrule, .7 * (1. - smoothstep(.0, .03, up))), mix(uClair, uBlanc, .45), skinCrumb);
  skinSatin = .7;
  skinFoil = .2;
  skinShade = mix(1., (1. - airy * .62) * (.95 + grain.x * .3) + lip, skinCrumb);
  skinCream = skinGloss = skinGlow = 0.;
  skinBounce = .25;
  skinSlope = vec2(0.);

  float inside = 1. - smoothstep(.06, .13, vZone.x);
  float sauce = inside * (1. - smoothstep(.032, .046, depth + grain.x * .008));
  float melted = texture2D(uMap, vFlat / ${(MAP_REACH * 2).toFixed(2)} + .5).x;
  float layer = inside * smoothstep(.0, .05, melted - ${POOL_EDGE}) * (1. - smoothstep(.05, .066, depth + grain.x * .012));
  skinTint = mix(mix(skinTint, uCuivre, sauce), mix(uBlanc, uClair, .2), layer);
  skinShade = mix(skinShade, 1., max(sauce, layer));
  skinCrumb = mix(skinCrumb * (1. - sauce), .8, layer);
  // tant que les parts se touchent, la lumière n’entre pas dans la coupe
  skinShade *= mix(.03, 1., smoothstep(.01, .16, uOpen));
}
`;

const FRAGMENT_NORMAL = /* glsl */ `
#include <normal_fragment_begin>
if (abs(vPart.x) < .5) {
  // la pente est connue à plat : on la reporte le long de la pâte (rayon déroulé) et autour d’elle
  vec2 er = normalize(vFlat + 1e-5);
  vec3 ring = normalize(normalMatrix * vec3(-er.y, 0., er.x));
  vec3 ray = cross(normal, ring);
  normal = normalize(normal - ray * dot(skinSlope, er) - ring * dot(skinSlope, vec2(-er.y, er.x)));
  // une bosse ne tourne jamais l’or dos à nous : au bord, elle y ferait une encoche noire
  vec3 eye = normalize(vViewPosition);
  normal = normalize(normal + eye * max(.07 - dot(normal, eye), 0.));
  tbn[2] = normal;
}
`;

const FRAGMENT_LIGHT = /* glsl */ `
// les parties sombres de la croûte s’enfoncent dans l’ambre plutôt que dans le gris
float lit = dot(radiance, vec3(.35, .55, .10));
radiance = mix(radiance, lit * mix(vec3(1.30, .84, .42), vec3(1.08, .97, .80), smoothstep(.04, .75, lit)), .8);
radiance += .10 * skinCream;
// la mie est poreuse : elle prend la lumière de partout, sans reflet
radiance = mix(radiance, vec3(.62, .50, .34), .7 * skinCrumb);

// l’olive se reflète dans l’or : une tache sombre qui monte à sa rencontre
vec3 mirrored = reflect(-geometryViewDir, geometryNormal);
vec3 toOlive = (viewMatrix * vec4(uOlive, 1.)).xyz - geometryPosition;
float reach = dot(toOlive, mirrored);
float blur = .05 + material.roughness * .45 * max(reach, 0.);
float hit = (1. - smoothstep(.31 - blur, .33 + blur, length(toOlive - mirrored * reach))) * smoothstep(.0, .2, reach);
radiance = mix(radiance, vec3(.19, .15, .10), hit * .85);

// l’intérieur de la croûte voit la sauce et le fromage, pas le noir de la pièce
vec3 seen = transformDirectionByInverseViewMatrix(mirrored, viewMatrix);
radiance += vec3(.42, .20, .085) * (1. - smoothstep(-.35, .30, seen.y)) * skinBounce;

// l’ombre d’un creux d’or reste chaude elle aussi : la lumière y rebondit de métal en métal
vec3 hollow = pow(vec3(clamp(skinShade, .02, 1.)), vec3(.9, 1.3, 1.8));
radiance = radiance * hollow + vec3(1., .74, .40) * skinGlow * 1.8;

// le film gras : ses reflets vifs gardent la couleur de la lumière, pas celle du métal qu’il recouvre
vec3 film = vec3(0.);
if (skinGloss > 0.) {
  float wax = mix(.20, .24, skinCream);
  vec3 bright = getIBLRadiance(geometryViewDir, geometryNormal, wax) * mix(.45, 1., skinCream) + studio(geometryViewDir, geometryNormal, wax, 1.) * mix(.05, 1., skinCream);
  bright += bulbs(geometryViewDir, geometryNormal, .07) * mix(2.4, 1.1, skinCream);
  film = dot(bright, vec3(.35, .55, .10)) * mix(vec3(1.12, .80, .44), vec3(1.12, .97, .74), skinCream) * hollow * skinGloss;
  radiance *= 1. - skinGloss * skinCream;
}
#include <lights_fragment_end>
reflectedLight.indirectSpecular += film;
`;

/** La peau de la pizza : pâte, croûte tigrée, sauce et mozzarella dans une seule matière. */
export function createSkin(kit: Kit, studio: Studio, grain: Grain, uniforms: SkinUniforms): THREE.MeshPhysicalMaterial {
  const material = kit.gold.make({ color: 0xffffff, roughness: 1, relief: 1, repeat: 0.3 });
  const alloy = (name: Alloy) => ({ value: new THREE.Color(ALLOYS[name]) });
  const base = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms, grain.uniforms, {
      uJaune: alloy("jaune"), uClair: alloy("clair"), uRose: alloy("rose"),
      uCuivre: alloy("cuivre"), uBlanc: alloy("blanc"), uBrule: alloy("brule"),
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <beginnormal_vertex>", VERTEX_SHAPE)
      .replace("#include <begin_vertex>", VERTEX_PLACE);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
         if (abs(vPart.x) < .5) dressTop(); else dressSide();
         // les joints de la feuille s’effacent là où l’or doit paraître fondu
         diffuseColor.rgb = mix(vec3(.93), diffuseColor.rgb, clamp(skinFoil * 2., 0., 1.)) * skinTint;
         roughnessFactor = mix(.74, roughnessFactor, min(1., skinFoil * 2.5)) * skinSatin;`,
      )
      .replace("#include <normal_fragment_begin>", FRAGMENT_NORMAL)
      .replace(
        "#include <normal_fragment_maps>",
        `vec3 leaf = texture2D(normalMap, vNormalMapUv).xyz * 2. - 1.;
         normal = normalize(tbn * vec3(leaf.xy * normalScale * skinFoil, leaf.z));`,
      )
      .replace("#include <lights_fragment_end>", FRAGMENT_LIGHT);
  };
  lightForFood(material, studio, 0.4);
  material.customProgramCacheKey = () => "pizza-skin";
  return material;
}
