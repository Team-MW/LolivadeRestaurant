import * as THREE from "three";
import type { Ambience } from "../types";
import { OLIVE_SPOTS } from "./olivade-feuilles";

/** Réglages communs à toute la pluie, mis à jour une fois par image. */
export function createWeather(ambience: Ambience) {
  return {
    uTime: { value: 0 },
    /** Avancée du décor, 0..1. */
    uP: { value: 0 },
    /** Vitesse de défilement, en écrans par seconde. */
    uRush: { value: 0 },
    uPointer: { value: new THREE.Vector2() },
    uOlive: { value: new THREE.Vector3() },
    /** Zone calme derrière le texte, en coordonnées d’écran : centre, demi-axes. */
    uCalm: { value: new THREE.Vector4(0, 0, 0.55, 0.5) },
    // la nuit du fond : une feuille dans l’ombre s’y dissout au lieu de s’y découper
    uTop: { value: ambience.top },
    uBottom: { value: ambience.bottom },
    uGlow: { value: ambience.glow },
  };
}
export type Weather = ReturnType<typeof createWeather>;

/**
 * La chute. Tout se déduit du temps, de `uP` et de quatre hasards par instance : rien à simuler, on peut remonter la page.
 * Le volume de pluie épouse le champ réel de l’objectif : aucune feuille gaspillée hors cadre, quel que soit l’écran.
 */
const FALL_GLSL = /* glsl */ `
#define TAU 6.2831853
#define SLOPE .154 // pente de l’axe de visée : la caméra regarde l’olive d’un peu plus haut
attribute vec4 aPlace; // colonne (−1..1), départ (0..1), profondeur (1 = plan de l’olive), taille
attribute vec4 aSeed;
uniform float uTime, uP, uRush;
uniform vec2 uPointer;
uniform vec3 uOlive, uTop, uBottom, uGlow;
uniform vec4 uCalm;

struct Fall { mat3 turn; vec3 at; float size; float light; vec3 night; };

mat3 aboutX(float a){ float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
mat3 aboutY(float a){ float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
mat3 aboutZ(float a){ float c = cos(a), s = sin(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }

vec2 onScreen(vec3 at){ vec4 clip = projectionMatrix * modelViewMatrix * vec4(at, 1.); return clip.xy / clip.w; }
float r9(float x){ return fract(x * 91.37 + .71); }
float aspect(){ return projectionMatrix[1][1] / projectionMatrix[0][0]; }

// 0 au cœur de la zone de texte, 1 vers les bords du cadre
float margin(vec2 screen){ return smoothstep(.8, 1.75, length((screen - uCalm.xy) / uCalm.zw)); }

// même dégradé que scene/backdrop.ts
vec3 nightAt(vec2 screen){
  vec2 d = screen * vec2(aspect(), 1.);
  return mix(uBottom, uTop, smoothstep(-1.1, 1.1, screen.y)) + uGlow * exp(-dot(d, d) * 1.5);
}

// weight : 0 pour une feuille qui plane, 1 pour une olive qui tombe droit
Fall fall(float weight){
  Fall f;
  vec4 s = aSeed, r = fract(aSeed.wxyz * 43.71 + .137);
  float leaf = 1. - weight, close = step(aPlace.z, .6);
  float lens = cameraPosition.z - modelMatrix[3].z; // recul réel de la caméra
  float depth = lens * aPlace.z;
  vec2 field = depth / vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
  vec2 axis = vec2(projectionMatrix[2][0], projectionMatrix[2][1]) * field;
  vec3 at = vec3(axis.x + aPlace.x * field.x, axis.y, lens - depth);
  at.y += at.z * SLOPE;

  // la chute tourne en boucle ; le défilement nous fait rattraper les feuilles, qui remontent alors dans le cadre
  float span = field.y * 2.5 + 1.4;
  float pace = mix(.24, .56, s.x) * mix(1.8, 1., leaf) * min(aPlace.z + .3, 1.);
  float lift = mix(1., 3.2, r.x) * mix(.25, 1., leaf);
  float run = fract(aPlace.y + (uTime * pace - (uP + uRush * .1) * lift) / span);
  float inside = smoothstep(0., .07, run) * smoothstep(1., .93, run);
  at.y += span * (.5 - run);

  // premières feuilles, puis départ : elles suivent l’olive
  float before = 1. - clamp((uP - .04 - s.y * .08) / .15, 0., 1.);
  float after = clamp((uP - .74 - s.z * .09) / .16, 0., 1.);
  at.y += span * (before * before - after * after * 1.05);

  // l’olive ouvre la pluie : les feuilles la contournent, et le couloir de son sillage reste libre au-dessus d’elle.
  // (l’écart se mesure sur la colonne, sans le balancement : une feuille ne change jamais de côté)
  vec2 off = (at.xy - mix(vec2(0., lens * SLOPE), uOlive.xy, aPlace.z)) / aPlace.z;
  float berth = .6 * smoothstep(-1.6, .2, off.y) + (.5 + .5 * aPlace.w) * exp(-off.y * off.y * .7);
  at.x += (off.x < 0. ? -1. : 1.) * berth * exp(-off.x * off.x * .6) * aPlace.z;

  // balancement : la feuille plonge au milieu de sa course et remonte aux extrémités
  float a = uTime * mix(.5, 1.1, s.w) + s.y * TAU + uP * 3.;
  float sway = mix(.16, .5, s.z) * leaf * min(aPlace.z, 1.);
  at += vec3(sin(a), cos(a * 2.) * .24, sin(a * .63 + r.y * TAU) * .5) * sway;

  // rafale : une onde traverse la pluie, les feuilles se couchent et s’allument ensemble
  float gust = smoothstep(.3, 1., sin(at.x * .42 - at.y * .2 + at.z * .1 - uTime * .55)) * leaf;
  at.x += gust * .4 + uPointer.x * mix(.15, .5, r.z) * mix(.3, 1., leaf);

  // le pointeur remue l’or : les feuilles proches s’écartent et se retournent
  vec2 hand = (onScreen(at) - uPointer) * vec2(aspect(), 1.);
  float stir = exp(-dot(hand, hand) * 8.) * leaf;
  at.xy += normalize(hand + 1e-4) * stir * .3 * aPlace.z;

  // une feuille sur trois vrille autour de sa nervure, les autres roulent d’un bord sur l’autre
  float whirl = step(.66, r.w) * leaf * step(.6, aPlace.z) * step(aPlace.z, 1.4);
  float roll = sin(a + .7) * .85 + (r.y - .5) * .9;
  float spin = mix(roll, (uTime * mix(.5, 1.3, s.y) + uP * 4.) * sign(s.x - .5) + r.y * TAU, whirl) + (gust * .7 + stir * 1.6) * sign(s.z - .5);
  float pitch = sin(a * .71 + s.z * TAU) * .5 + (r.z - .5) * .8 - gust * .4;
  // tout près de l’objectif les feuilles tombent droites, face à la lumière : elles restent sur le bord du cadre
  spin = mix(spin, sin(a + .7) * .38 + (r.y - .5) * .3, close);
  pitch = mix(pitch, sin(a * .71 + s.z * TAU) * .25 - .28, close);
  // jamais à l’horizontale : une feuille couchée dessine une bouche, une olive couchée un visage
  float heading = (r.x - .5) * mix(1.95, 1.1, close) + step(.5, r.w) * 3.14159 * leaf;
  heading += (cos(a) * .3 - gust * .3 - uPointer.x * .25) * leaf;
  f.turn = aboutZ(heading) * aboutX(pitch) * aboutY(spin);

  vec2 screen = onScreen(at);
  f.light = mix(.02, 1., margin(screen)) * mix(1., .4, smoothstep(1.1, 2.6, aPlace.z));
  // la lumière vient d’en haut, et toutes les feuilles ne sont pas au même jour
  f.light *= mix(.5, 1.1, smoothstep(-1.1, .6, screen.y)) * mix(.65, 1.2, r.y);
  f.night = nightAt(screen);
  f.size = aPlace.w * inside * smoothstep(0., .05, uP) * smoothstep(1., .95, uP);
  f.at = at;
  return f;
}
`;

interface Graft {
  weight?: number;
  head?: string;
  normal: string;
  position: string;
  fragmentHead?: string;
  surface?: string;
  output?: string;
  uniforms?: Record<string, THREE.IUniform>;
}

/** Greffe la chute sur un or existant : la pose de chaque instance se calcule dans le vertex shader. */
function graft(material: THREE.MeshPhysicalMaterial, weather: Weather, key: string, glsl: Graft) {
  const base = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    Object.assign(shader.uniforms, weather, glsl.uniforms);
    const shared = "varying float vLight;\nvarying vec3 vNight;";
    // dans l’ombre, le panneau ambré fait virer l’or au cuivre : on ramène ces reflets-là vers le jaune du logo
    const gilt = "float lum = luminance(outgoingLight);\noutgoingLight = mix(outgoingLight, lum * vec3(1.5, .91, .26), .7 * smoothstep(.45, .05, lum));";
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${FALL_GLSL}\n${shared}\n${glsl.head ?? ""}`)
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>\nFall f = fall(${(glsl.weight ?? 0).toFixed(1)});\nvLight = f.light;\nvNight = f.night;\n${glsl.normal}`,
      )
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${glsl.position}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${shared}\n${glsl.fragmentHead ?? ""}`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\n${glsl.surface ?? ""}`)
      .replace(
        "#include <opaque_fragment>",
        `${gilt}\noutgoingLight = outgoingLight * vLight + vNight * max(1. - vLight, 0.);\n${glsl.output ?? ""}\n#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `olivade-${key}`;
  return material;
}

/** Feuilles nettes : chacune a sa cambrure et son vrillage, pour que le reflet coule le long de la lame. */
export function fallingLeaf(material: THREE.MeshPhysicalMaterial, weather: Weather) {
  return graft(material, weather, "feuille", {
    normal: /* glsl */ `
      float arch = (aSeed.z - .35) * .46;
      mat3 twist = aboutY((aSeed.w - .5) * 1.1 * position.y);
      objectNormal.y -= 2. * arch * position.y * objectNormal.z;
      objectNormal = f.turn * twist * objectNormal;
      // d’une feuille à l’autre, l’alliage varie à peine : or rose, or vert
      vColor.rgb *= mix(vec3(1.05, .95, .84), vec3(.97, 1.02, .96), fract(aSeed.x * 7.3));`,
    position: /* glsl */ `
      transformed.z += arch * position.y * position.y;
      transformed = f.turn * twist * transformed * f.size;
      transformed.y *= 1. + abs(uRush) * .1;
      transformed += f.at;`,
  });
}

/** Petites olives : mêmes ors, deux points sombres peints à même la peau. */
export function fallingOlive(material: THREE.MeshPhysicalMaterial, weather: Weather) {
  return graft(material, weather, "olive", {
    weight: 1,
    head: "varying vec3 vSkin;",
    normal: "objectNormal = f.turn * objectNormal;\nvLight *= .55;",
    position: "vSkin = position;\ntransformed = f.turn * transformed * f.size + f.at;",
    fragmentHead: "varying vec3 vSkin;\nuniform vec4 uSpots[2];",
    surface: /* glsl */ `
      float away = min(distance(vSkin, uSpots[0].xyz) - uSpots[0].w, distance(vSkin, uSpots[1].xyz) - uSpots[1].w);
      float spot = 1. - smoothstep(-.004, .004 + fwidth(away), away);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.002, .002, .004), spot);
      metalnessFactor *= 1. - spot;
      roughnessFactor = mix(roughnessFactor, .8, spot);`,
    uniforms: { uSpots: { value: OLIVE_SPOTS } },
  });
}

/**
 * Feuilles hors foyer : le contour se dissout sur la largeur du cercle de confusion, devant comme derrière l’olive.
 * L’opacité est celle d’un trait flouté : montée au bord, creux à la nervure, descente à l’autre bord.
 */
export function fallingBlur(material: THREE.MeshPhysicalMaterial, weather: Weather, aperture: number) {
  material.transparent = true;
  material.depthWrite = false;
  material.side = THREE.DoubleSide;
  material.forceSinglePass = true;
  return graft(material, weather, "flou", {
    head: "attribute vec2 aAcross;\nattribute vec4 aCuts;\nuniform float uAperture;\nvarying vec4 vCuts;\nvarying float vFade;",
    normal: /* glsl */ `
      float blur = uAperture * abs(1. - aPlace.z) / aPlace.w;
      float x = mix(-blur, aCuts.z + blur, position.z);
      vCuts = vec4(x, x - aCuts.x, x - aCuts.y, x - aCuts.z) / blur;
      // deux coussins de part et d’autre de la nervure, d’autant plus plats que le flou est large
      float soft = 1. / (1. + 2.5 * blur / max(aCuts.x, .02));
      float hump = x < aCuts.x ? -cos(3.14159 * clamp(x / max(aCuts.x, 1e-3), 0., 1.))
        : x > aCuts.y ? cos(3.14159 * clamp((aCuts.z - x) / max(aCuts.z - aCuts.y, 1e-3), 0., 1.))
        : mix(1., -1., (x - aCuts.x) / max(aCuts.y - aCuts.x, 1e-3));
      float arch = (aSeed.z - .35) * .5;
      mat3 twist = aboutY((aSeed.w - .5) * 1.4 * position.y);
      objectNormal = vec3(aAcross * hump * soft * 1.1, 1.);
      objectNormal.y -= 2. * arch * position.y;
      objectNormal = f.turn * twist * normalize(objectNormal);`,
    position: /* glsl */ `
      transformed = vec3(position.xy + aAcross * x, arch * position.y * position.y);
      transformed = f.turn * twist * transformed * f.size + f.at;
      // translucide, elle peut fondre sans voile ; et une feuille proche est grande : son ombre se calcule sommet par sommet
      float edge = margin(onScreen(transformed));
      vFade = (aPlace.z < 1. ? smoothstep(0., .35, edge) : f.light) * smoothstep(0., 2.4 * blur, aCuts.w);
      vLight = aPlace.z < 1. ? edge : 1.;`,
    fragmentHead: /* glsl */ `
      varying vec4 vCuts;
      varying float vFade;
      float ramp(float x){ return smoothstep(-1., 1., x); }`,
    output: "diffuseColor.a = vFade * smoothstep(0., .8, ramp(vCuts.x) - ramp(vCuts.y) + ramp(vCuts.z) - ramp(vCuts.w));",
    uniforms: { uAperture: { value: aperture } },
  });
}

/** Paillettes additives : `main` pose chaque instance, puis écrit `vGrain` (−1..1) et `vGlow`. */
function sparkle(weather: Weather, main: string, shape: string) {
  return new THREE.ShaderMaterial({
    uniforms: weather,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `${FALL_GLSL}\nvarying vec2 vGrain;\nvarying float vGlow;\n${main}`,
    fragmentShader: /* glsl */ `
      varying vec2 vGrain;
      varying float vGlow;
      void main(){
        ${shape}
        gl_FragColor = vec4(vec3(1., .60, .20) * vGlow * a, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * Le lointain : des feuilles si petites qu’on n’en voit que l’éclat, quand leur face croise un des panneaux de lumière.
 * Les directions sont celles de scene/environment.ts, pour que tout l’or du décor s’allume ensemble.
 */
export function createGlints(weather: Weather) {
  return sparkle(
    weather,
    /* glsl */ `
    float panels(vec3 r){
      return .16 * pow(max(r.z, 0.), 3.) + 5. * pow(max(dot(r, vec3(-.374, .874, .312)), 0.), 18.)
        + 3. * pow(max(dot(r, vec3(-.958, .128, .256)), 0.), 26.) + 3. * pow(max(dot(r, vec3(.866, .247, .433)), 0.), 34.)
        + 1. * pow(max(dot(r, vec3(.427, -.64, .64)), 0.), 20.);
    }
    void main(){
      Fall f = fall(0.);
      vec3 n = f.turn[2];
      n *= sign(n.z + 1e-4);
      vGlow = panels(2. * n.z * n - vec3(0., 0., 1.)) * f.light;
      vGrain = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(f.at + f.turn * vec3(position.x * .34, position.y, 0.) * f.size, 1.);
    }`,
    "float width = max(1. - vGrain.y * vGrain.y, 1e-3);\nfloat a = smoothstep(1., .3, abs(vGrain.x) / width) * smoothstep(1., .6, abs(vGrain.y));",
  );
}

/** Le sillage : la poussière d’or que l’olive laisse au-dessus d’elle, un ruban fin qui ondule et s’éteint en s’écartant. */
export function createWake(weather: Weather) {
  return sparkle(
    weather,
    /* glsl */ `
    void main(){
      vec4 s = aSeed;
      float age = fract(s.x + uTime * mix(.014, .034, s.y) + uP * 1.2);
      float rise = pow(age, 1.35) * (4.2 + abs(uRush));
      float swirl = s.z * TAU + age * 5. + uTime * .25;
      vec3 at = uOlive + vec3(cos(swirl), 0., sin(swirl)) * (.05 + .42 * age) * sqrt(s.w);
      at.x += sin(rise * 1.3 - uTime * .45) * .2 * age;
      at.y += .3 + rise;
      float twinkle = pow(.5 + .5 * sin(uTime * mix(1., 3.2, s.w) + s.z * 40.), 9.);
      vGlow = (.24 + 3.4 * twinkle) * pow(1. - age, 1.6) * smoothstep(0., .1, age) * smoothstep(.02, .1, uP) * smoothstep(1., .92, uP);
      vGrain = position.xy;
      // quelques paillettes, beaucoup de poussière
      vec4 view = modelViewMatrix * vec4(at, 1.);
      view.xy += position.xy * vec2(.62, 1.5 + abs(uRush)) * mix(.35, 1., pow(r9(s.z), 6.)) * aPlace.w;
      gl_Position = projectionMatrix * view;
    }`,
    "float a = exp(-dot(vGrain, vGrain) * 7.);",
  );
}

/** Aura de l’olive : une lueur large, à peine visible, qui la détache de la nuit. */
export function createHalo() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP;
      void main(){
        float near = max(1. - length(vP), 0.);
        gl_FragColor = vec4(vec3(1., .66, .36) * pow(near, 3.) * .022, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
