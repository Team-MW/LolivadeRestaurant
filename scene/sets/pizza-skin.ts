import * as THREE from "three";
import { NOISE_GLSL } from "../glsl";
import { ALLOYS, type Alloy } from "../gold";
import type { Kit } from "../types";
import { lightForFood, type Studio } from "./pizza-light";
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
  /** L’olive au centre : instants d’arrivée et de départ. */
  uLeaving: { value: THREE.Vector2 };
}

/** Partagé par les sommets et les pixels : épaisseur du fromage et empreinte de la roulette. */
const SHAPE_GLSL = /* glsl */ `
uniform float uProgress, uFront;
uniform vec3 uRipple;

// le seuil des mares descend : elles naissent en leur centre, s’étalent, puis se rejoignent
float poolRise(float field, float behind) {
  return field - mix(1.7, ${POOL_EDGE}, smoothstep(.25, 1.6, behind));
}
// ménisque : pente de l’épaisseur, bord franc puis dôme à peine bombé
float meltSlope(float rise) { return .80 * exp(-max(rise, 0.) * 11.) + .07; }
// les sommets, trop espacés pour ce bord, suivent une rampe plus douce
float meltHeight(float rise) { return .075 * smoothstep(-.14, .32, rise) + .03 * max(rise, 0.); }
float rolled(vec3 cut) { return smoothstep(cut.z, cut.z + .012, uProgress); }
`;

const VERTEX_PARS = /* glsl */ `
attribute vec3 aPizza, aAlong0, aAlong1, aAround1, aField, aCut, aPart;
attribute vec4 aZone;
varying vec3 vBaked, vField, vCut, vPart;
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
  objectNormal = aPart.x * vec3(-outward.z, 0., outward.x);
  vNormalMapUv = vRoughnessMapUv = vec2(length(aPizza.xz), aPizza.y) * uFoilRepeat;
}
`;

const VERTEX_PLACE = /* glsl */ `
vec3 transformed = mix(position, aPizza, grown);
float press = rolled(aCut) * .03 * exp(-aCut.x * aCut.x * 1500.);
transformed.y += wave + (meltHeight(poolRise(aField.x, behind)) - press) * aPart.y;
vBaked = aPizza;
vField = aField;
vCut = aCut;
vPart = aPart;
vZone = aZone;
vFlat = uv;
vBehind = behind;
`;

const FRAGMENT_PARS = /* glsl */ `
varying vec3 vBaked, vField, vCut, vPart;
varying vec4 vZone;
varying vec2 vFlat;
varying float vBehind;
uniform mat3 normalMatrix;
uniform vec2 uLeaving; // l’olive : instants d’arrivée et de départ
uniform vec3 uJaune, uClair, uRose, uCuivre, uBlanc, uBrule;
${NOISE_GLSL}
${SHAPE_GLSL}

vec3 skinTint;
vec2 skinSlope;
float skinSatin, skinFoil, skinFold, skinShade, skinCream, skinGloss, skinBounce;

// bruit de gradient : x = valeur, yz = pente exacte
vec3 swell(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.);
  vec2 ga = hash22(i) * 2. - 1., gb = hash22(i + vec2(1, 0)) * 2. - 1.;
  vec2 gc = hash22(i + vec2(0, 1)) * 2. - 1., gd = hash22(i + vec2(1, 1)) * 2. - 1.;
  float a = dot(ga, f), b = dot(gb, f - vec2(1, 0)), c = dot(gc, f - vec2(0, 1)), d = dot(gd, f - vec2(1, 1));
  float k = a - b - c + d;
  return vec3(
    a + u.x * (b - a) + u.y * (c - a) + u.x * u.y * k,
    ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * k + vec2(b, c) - a));
}

// cloques semées sur une grille : x = noirceur, yz = pente du bombé
vec3 blisters(vec2 p, float density) {
  vec2 cell = floor(p);
  vec3 found = vec3(0.);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 id = cell + vec2(i, j);
    vec2 size = hash22(id + 57.3);
    // la densité règle la taille plutôt que la présence : pas de tache tranchée net
    float radius = mix(.18, .64, size.x * size.x) * smoothstep(size.y, size.y + .22, density);
    if (radius < .06) continue;
    vec2 d = (p - id - hash22(id)) / radius;
    float k = 1. - dot(d, d);
    if (k > found.x) found = vec3(k, d * k * -4.);
  }
  return found;
}

void dressTop() {
  vec2 c = vFlat;
  vec3 broad = swell(c * 1.7), middle = swell(c * 4.6 + 3.1), fine = swell(c * 13. + 7.7);

  // --- pâte crue : un or satiné, à peine marqué par les doigts
  skinTint = mix(uJaune, uClair, .5 + broad.x * .5);
  skinSatin = .40;
  skinFoil = .2;
  skinFold = 1.;
  skinShade = 1.;
  skinCream = 0.;
  skinGloss = 0.;
  skinBounce = 1. - smoothstep(.35, .62, vZone.x);
  skinSlope = c * -.05 + broad.yz * .022 + middle.yz * .006;

  // --- croûte : dorée au sommet, tigrée sur les bulles
  float bake = smoothstep(.75, 1.7, vBehind);
  float shore = vZone.x + middle.x * .045 + fine.x * .02;
  float onCrust = smoothstep(.115, .135, shore);
  float ridge = smoothstep(.2, .5, vZone.x) * (1. - smoothstep(.9, 1.2, vZone.x));
  float toast = bake * ridge * clamp(vZone.y + middle.x * .25, 0., 1.);
  vec2 wobble = vec2(middle.x, fine.x) * .55;
  vec3 large = blisters(c * 5.2 + wobble, smoothstep(.42, .9, toast) * .75);
  vec3 small = blisters(c * 11. - wobble.yx + 4., smoothstep(.3, .85, toast) * .8);
  vec3 spots = large.x > small.x ? large * vec3(1., 5.2, 5.2) : small * vec3(1., 11., 11.);
  float halo = smoothstep(.0, .4, spots.x), charred = smoothstep(.25, .6, spots.x + fine.x * .14);
  vec3 crust = mix(mix(uClair, uJaune, .5), uJaune, clamp(toast * 1.4 + broad.x * .5, 0., 1.));
  crust = mix(crust, uRose * .78, smoothstep(.4, .95, toast) * .6);
  crust = mix(crust, uBrule * .8, halo * .8);
  crust = mix(crust, uBrule * .10, charred);
  skinTint = mix(skinTint, crust, onCrust * bake);
  skinSatin = mix(skinSatin, mix(.38, .56, halo), onCrust);
  skinSlope = mix(skinSlope, middle.yz * .022 + fine.yz * .016 + spots.yz * .010, onCrust * bake);

  // --- sauce : elle court derrière l’onde, en nappe
  float tide = vBehind - .22 + (broad.x * .22 + middle.x * .05) * smoothstep(.0, 1.2, length(c));
  float spread = smoothstep(.0, .025, tide);
  float sauce = (1. - onCrust) * spread;
  float pulp = clamp(.35 + broad.x * .5 + middle.x * .4 + fine.x * .5, 0., 1.);
  float thin = (1. - smoothstep(.0, .10, .135 - shore)) * bake;
  skinTint = mix(skinTint, mix(uCuivre * .82, uRose, pulp * .5) * (1. - thin * .5), sauce);
  skinSatin = mix(skinSatin, .52, sauce);
  skinGloss = sauce * .5;
  skinFoil = mix(skinFoil, .95, sauce);
  skinFold = 1. + 1.3 * sauce;
  skinSlope = mix(skinSlope, broad.yz * .06 + middle.yz * .07 + fine.yz * .03, sauce);
  // bord d’attaque de la nappe : un bourrelet qui accroche la lumière
  skinSlope -= normalize(c + 1e-5) * .55 * exp(-pow((tide - .035) / .035, 2.)) * (1. - onCrust);

  // --- mozzarella
  float rise = poolRise(vField.x + middle.x * .035, vBehind);
  float soft = fwidth(rise);
  float cheese = smoothstep(-soft, soft, rise);
  vec3 scorch = blisters(c * 5.6 + wobble.yx * 1.3 + 21., (.34 + broad.x * .4) * bake);
  float golden = smoothstep(.0, .75, scorch.x) * smoothstep(.05, .2, rise);
  skinTint = mix(skinTint, mix(mix(uBlanc, uClair, .22), mix(uJaune, uBrule, .3), golden * .6), cheese);
  skinSatin = mix(skinSatin, .82, cheese);
  skinGloss = mix(skinGloss, .32, cheese);
  skinFoil = mix(skinFoil, .05, cheese);
  skinCream = cheese;
  skinSlope = mix(skinSlope, meltSlope(rise) * vField.yz + broad.yz * .02, cheese);

  // --- ombres de contact
  float foot = shore - .125;
  skinShade *= 1. - .75 * exp(-foot * foot * (foot > 0. ? 160. : 420.)) * bake;
  skinShade *= 1. - .6 * exp(min(rise, 0.) * 16.) * (1. - cheese) * sauce;
  // l’ombre arrive avec la garniture ; celle de l’olive repart avec elle
  float present = smoothstep(vZone.w - .03, vZone.w, uProgress);
  if (vZone.w < uLeaving.x + .01) present *= 1. - smoothstep(uLeaving.y, uLeaving.y + .05, uProgress);
  skinShade *= 1. - vZone.z * present;
  skinShade *= mix(.25, 1., smoothstep(-.12, .02, vBaked.y));
  float cut = rolled(vCut);
  skinShade *= 1. - .95 * cut * exp(-pow(vCut.x / .013, 2.));
  vec2 er = normalize(c + 1e-5);
  skinSlope += vec2(-er.y, er.x) * vCut.y * cut * vCut.x * 60. * exp(-vCut.x * vCut.x * 1500.);
}

void dressSide() {
  // la coupe : mie claire et alvéolée, peau dorée, puis un filet de sauce et la nappe de fromage
  float depth = (1. - vPart.y) * vPart.z;
  vec2 c = vec2(length(vBaked.xz), vBaked.y);
  vec3 grain = swell(c * 11.), crumb = swell(c * 30.);
  vec3 holes = blisters(c * vec2(6.5, 8.5) + grain.x * .3, .62), pores = blisters(c * 19. + 5., .5);
  float inCrumb = smoothstep(.03, .06, depth) * smoothstep(.02, .045, c.y - (${BASE_Y}));
  float airy = inCrumb * max(smoothstep(.05, .4, holes.x) * smoothstep(-.12, .02, vZone.x), smoothstep(.1, .5, pores.x) * .5);
  skinTint = mix(uJaune, mix(uClair, uBlanc, .35), inCrumb);
  skinTint = mix(skinTint, uBrule, (1. - smoothstep(.0, .03, c.y - (${BASE_Y}))) * .7);
  skinSatin = .62;
  skinFoil = .5;
  skinFold = 1.;
  skinShade = (1. - airy * .72) * (.86 + grain.x * .25);
  skinCream = 0.;
  skinGloss = 0.;
  skinBounce = .8;
  skinSlope = vec2(0.);
  float inside = 1. - smoothstep(.06, .13, vZone.x);
  skinTint = mix(skinTint, uCuivre, inside * (1. - smoothstep(.040, .055, depth)));
  float layer = inside * smoothstep(.0, .05, vField.x - ${POOL_EDGE}) * (1. - smoothstep(.055, .07, depth + crumb.x * .01));
  skinTint = mix(skinTint, mix(uBlanc, uClair, .3), layer);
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
  tbn[2] = normal;
}
`;

/** La peau de la pizza : pâte, croûte tigrée, sauce et mozzarella dans une seule matière. */
export function createSkin(kit: Kit, studio: Studio, uniforms: SkinUniforms): THREE.MeshPhysicalMaterial {
  const material = kit.gold.make({ color: 0xffffff, roughness: 1, relief: 1, repeat: 0.3 });
  const alloy = (name: Alloy) => ({ value: new THREE.Color(ALLOYS[name]) });
  const base = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms, {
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
         diffuseColor.rgb = mix(vec3(.93), diffuseColor.rgb, clamp(skinFoil * 2., 0., 1.) * (1. - .7 * skinGloss)) * skinTint;
         roughnessFactor *= skinSatin;`,
      )
      .replace("#include <normal_fragment_begin>", FRAGMENT_NORMAL)
      .replace(
        "#include <normal_fragment_maps>",
        `vec3 leaf = texture2D(normalMap, vNormalMapUv * skinFold).xyz * 2. - 1.;
         normal = normalize(tbn * vec3(leaf.xy * normalScale * skinFoil, leaf.z));`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `// l’ombre d’un creux d’or reste chaude : la lumière y rebondit de métal en métal
         vec3 hollow = pow(vec3(clamp(skinShade, .02, 1.)), vec3(.9, 1.3, 1.8));
         // sauce et fromage : un corps mat sous un vernis gras ; l’or blanc ne garde que les reflets chauds
         if (skinGloss > 0.) {
           float wax = mix(.27, .19, skinCream);
           vec3 gloss = getIBLRadiance(geometryViewDir, geometryNormal, wax) + studio(geometryViewDir, geometryNormal, wax, 1.);
           radiance = mix(radiance + .10 * skinCream, gloss, skinGloss);
           radiance = mix(radiance, dot(radiance, vec3(.35, .55, .10)) * vec3(1.12, .97, .72), skinCream);
         }
         // l’intérieur de la croûte voit la sauce et le fromage, pas le noir de la pièce
         vec3 seen = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, geometryNormal), viewMatrix);
         radiance += vec3(.42, .20, .085) * (1. - smoothstep(-.35, .30, seen.y)) * skinBounce;
         radiance *= hollow;
         reflectedLight.directSpecular *= skinShade;
         #include <lights_fragment_end>`,
      );
  };
  lightForFood(material, studio, 0.4);
  material.customProgramCacheKey = () => "pizza-skin";
  return material;
}
