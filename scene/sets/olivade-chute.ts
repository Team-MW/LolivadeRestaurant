import * as THREE from "three";
import type { Ambience } from "../types";
import { OLIVE_SPOT } from "./olivade-feuilles";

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
    /** Part de la pluie qui tombe : un cadre étroit en demande moins qu’un large. */
    uDensity: { value: 1 },
    /** Colonne de l’olive pendant la lecture (−1..1) : elle départage les feuilles qui passent à sa gauche ou à sa droite. */
    uSide: { value: 0 },
    /** Zone calme derrière le texte, en coordonnées d’écran : centre, demi-axes. */
    uCalm: { value: new THREE.Vector4(0, 0, 0.55, 0.5) },
    // la nuit du fond : une feuille dans l’ombre s’y dissout au lieu de s’y découper
    uTop: { value: ambience.top },
    uBottom: { value: ambience.bottom },
    uGlow: { value: ambience.glow },
  };
}
export type Weather = ReturnType<typeof createWeather>;

/** Recul de l’aura derrière l’olive, et son rayon. */
const AURA_BACK = 1.5;
const AURA_RADIUS = 3;
const AURA_GLSL = /* glsl */ `
uniform float uP;
// l’aura de l’olive, à cet écart de son centre ; elle ne vit que le temps du décor
vec3 auraAt(vec2 off){
  return vec3(1., .66, .36) * .022 * pow(max(1. - length(off) / ${AURA_RADIUS.toFixed(1)}, 0.), 3.)
    * smoothstep(.03, .14, uP) * (1. - smoothstep(.84, .95, uP));
}
`;

/**
 * La chute. Tout se déduit du temps, de `uP` et de quatre hasards par instance : rien à simuler, on peut remonter la page.
 * Le volume de pluie épouse le champ réel de l’objectif : aucune feuille gaspillée hors cadre, quel que soit l’écran.
 */
const FALL_GLSL = /* glsl */ `
${AURA_GLSL}
#define TAU 6.2831853
#define SLOPE .154 // pente de l’axe de visée : la caméra regarde l’olive d’un peu plus haut
#define AURA_BACK ${AURA_BACK.toFixed(1)}
attribute vec4 aPlace; // colonne (−1..1), départ (0..1), profondeur (1 = plan de l’olive), taille
attribute vec4 aSeed;
uniform float uTime, uRush, uSide, uDensity;
uniform vec2 uPointer;
uniform vec3 uOlive, uTop, uBottom, uGlow;
uniform vec4 uCalm;

struct Fall { mat3 turn; vec3 at; float size; float here; float light; };

mat3 aboutX(float a){ float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
mat3 aboutY(float a){ float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
mat3 aboutZ(float a){ float c = cos(a), s = sin(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }

float aspect(){ return projectionMatrix[1][1] / projectionMatrix[0][0]; }
vec2 onScreen(vec3 at){ vec4 clip = projectionMatrix * modelViewMatrix * vec4(at, 1.); return clip.xy / clip.w; }

// 0 derrière le texte (un rectangle aux coins ronds), 1 vers les bords du cadre
float margin(vec2 screen){
  vec2 d = (screen - uCalm.xy) / uCalm.zw;
  d *= d;
  return smoothstep(1., 1.55, pow(dot(d, d), .25));
}
// l’en-tête garde sa nuit : l’adresse et le menu se lisent par-dessus la pluie
float header(vec2 screen){ return 1. - .88 * smoothstep(.62, .85, screen.y); }

// ce qu’on verrait à travers la feuille : le dégradé de scene/backdrop.ts, lueur centrée sur le sujet, et l’aura
vec3 nightAt(vec3 at, vec2 screen){
  vec2 d = (screen + vec2(projectionMatrix[2][0], projectionMatrix[2][1])) * vec2(aspect(), 1.);
  vec3 eye = cameraPosition - modelMatrix[3].xyz;
  vec3 behind = mix(eye, at, (eye.z - uOlive.z + AURA_BACK) / (eye.z - at.z));
  return mix(uBottom, uTop, smoothstep(-1.1, 1.1, screen.y)) + uGlow * exp(-dot(d, d) * 3.4)
    + auraAt(behind.xy - uOlive.xy) * step(uOlive.z - AURA_BACK, at.z);
}

// weight : 0 pour une feuille qui plane, 1 pour une olive qui tombe droit
Fall fall(float weight){
  Fall f;
  vec4 s = aSeed, r = fract(aSeed.wxyz * 43.71 + .137);
  float leaf = 1. - weight, close = step(aPlace.z, .6), far = step(1.9, aPlace.z);
  vec3 eye = cameraPosition - modelMatrix[3].xyz; // la vraie caméra : d’un décor à l’autre, elle n’est pas encore, ou plus, à son poste
  float depth = eye.z * aPlace.z;
  vec2 field = depth / vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
  vec3 at = vec3((aPlace.x + projectionMatrix[2][0]) * field.x, projectionMatrix[2][1] * field.y, eye.z - depth);
  at.y += at.z * SLOPE;

  // la chute tourne en boucle ; le défilement nous fait rattraper les feuilles, qui remontent alors dans le cadre
  float span = field.y * 2.5 + 1.4;
  float pace = mix(.24, .56, s.x) * mix(1.8, 1., leaf) * min(aPlace.z + .3, 1.);
  float lift = mix(1.4, 2.6, r.x) * mix(.25, 1., leaf);
  float run = fract(aPlace.y + (uTime * pace - (uP + uRush * .1) * lift) / span);
  float inside = smoothstep(0., .07, run) * (1. - smoothstep(.93, 1., run));
  float height = span * (.5 - run);
  at.y += height;

  // arrivée : chaque feuille part de juste au-dessus du cadre, derrière l’olive, et n’a que sa hauteur à parcourir ;
  // le lointain, lui, scintille déjà quand elle perce la nuit
  float before = (1. - clamp((uP - .015 - s.y * .07) / .17, 0., 1.)) * (1. - far);
  at.y += (max(field.y + 1.2 - height, 0.) + max(eye.y - eye.z * SLOPE, 0.)) * before * before;
  // départ : chacune à son heure, elle accélère et s’éteint ; la caméra plonge avec l’olive et les laisse derrière elle
  float gone = clamp((uP - .74 - s.z * .1) / .15, 0., 1.);
  at.y -= gone * gone * mix(1.2, 4., r.x);
  f.here = 1. - smoothstep(.4, .95, gone);

  // balancement : la feuille plonge au milieu de sa course et remonte aux extrémités
  float a = uTime * mix(.5, 1.1, s.w) + s.y * TAU + uP * 3.;
  float sway = mix(.16, .5, s.z) * leaf * min(aPlace.z, 1.);
  at += vec3(sin(a), cos(a * 2.) * .24, sin(a * .63 + r.y * TAU) * .5) * sway;

  // rafale : une onde traverse la pluie, les feuilles se couchent et s’allument ensemble
  float gust = smoothstep(.3, 1., sin(at.x * .42 - at.y * .2 + at.z * .1 - uTime * .55)) * leaf;
  at.x += gust * .4 + uPointer.x * mix(.15, .5, r.z) * mix(.3, 1., leaf);

  // l’olive ouvre la pluie, et le couloir de son sillage reste libre au-dessus d’elle : chaque feuille s’écarte de son côté,
  // toujours le même. L’écart se mesure dans le plan de l’olive, le long du regard : rien ne passe devant elle.
  vec2 off = (at.xy - mix(eye.xy, uOlive.xy, aPlace.z)) / aPlace.z;
  float side = aPlace.x < uSide ? -1. : 1.;
  float room = .85 + .62 * aPlace.w / aPlace.z; // l’olive, une demi-feuille en travers, un peu de nuit entre les deux
  float berth = max(room / (1. + pow(abs(off.y) / 1.45, 4.)), .8 * smoothstep(-1.6, .2, off.y));
  float lack = berth - side * off.x;
  // le lointain, lui, passe derrière elle sans se déranger
  at.x += side * smoothstep(0., .3, berth) * (1. - smoothstep(1.4, 1.7, aPlace.z)) * .5 * (lack + sqrt(lack * lack + .2)) * aPlace.z;

  // le pointeur remue l’or : les feuilles proches s’écartent et se retournent
  vec2 hand = (onScreen(at) - uPointer) * vec2(aspect(), 1.);
  float stir = exp(-dot(hand, hand) * 8.) * leaf;
  at.xy += normalize(hand + 1e-4) * stir * .3 * aPlace.z;

  // une feuille sur trois vrille autour de sa nervure, les autres roulent d’un bord sur l’autre
  float whirl = step(.66, r.w) * leaf * step(.6, aPlace.z) * step(aPlace.z, 1.4);
  float roll = sin(a + .7) * .85 + (r.y - .5) * .9;
  float spin = mix(roll, (uTime * mix(.5, 1.3, s.y) + uP * 4.) * sign(s.x - .5) + r.y * TAU, whirl) + (gust * .7 + stir * 1.6) * sign(s.z - .5);
  float pitch = sin(a * .71 + s.z * TAU) * .32 + (r.z - .5) * .5;
  // tout près de l’objectif les feuilles tombent droites, face à la lumière : elles restent sur le bord du cadre
  spin = mix(spin, sin(a + .7) * .38 + (r.y - .5) * .3, close);
  pitch = mix(pitch, sin(a * .71 + s.z * TAU) * .2, close);
  // une feuille qui plane offre sa face au ciel, où sont les lampes : c’est de là que vient l’éclat
  float bask = -.34 * leaf + sin(uTime * mix(.35, .7, r.y) + r.z * TAU) * .24 * leaf - gust * .3;
  // jamais à l’horizontale : une feuille couchée dessine une bouche, une olive couchée un visage
  float heading = (r.x - .5) * mix(1.3, 1.1, close) + step(.5, r.w) * 3.14159 * leaf;
  heading += (cos(a) * .3 - gust * .3 - uPointer.x * .25) * leaf;
  f.turn = aboutX(bask) * aboutZ(heading) * aboutX(pitch) * aboutY(spin);

  vec2 screen = onScreen(at);
  float seen = margin(screen);
  f.light = seen * mix(1., .4, smoothstep(1.1, 2.6, aPlace.z)) * f.here;
  // la lumière vient d’en haut, et toutes les feuilles ne sont pas au même jour
  f.light *= mix(.55, 1.1, smoothstep(-1.1, .6, screen.y)) * mix(.65, 1.2, r.y);
  // derrière le texte, plus rien : une feuille éteinte se retire tout à fait, plutôt que d’y traîner son ombre ;
  // les plus proches, translucides, savent s’effacer sans rétrécir
  float called = aPlace.z < .75 ? 1. : step(r.z, uDensity);
  f.size = aPlace.w * called * inside * max(smoothstep(0., .16, seen), close) * mix(smoothstep(0., .03, uP), 1., far) * (1. - smoothstep(.9, 1., gone));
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
  /** Galbe ajouté à `normal`, pixel par pixel. */
  bend?: string;
  /** Étalonnage de `outgoingLight`, dont la luminance est `lum`. */
  grade: string;
  output?: string;
  uniforms?: Record<string, THREE.IUniform>;
}

/** Le jaune du logo, à luminance 1. */
const GILT = "vec3(1.5, .91, .26)";
/**
 * L’or dans la nuit n’a pas de demi-teintes : ce qui brille brille, le reste rend la lumière au noir.
 * Dans l’ombre, le panneau ambré ferait virer l’or au cuivre ; en plein éclat, une grande lame virerait au blanc.
 * Aux deux bouts, on le ramène vers le jaune du logo, et l’olive garde le point le plus clair.
 */
const CRISP = /* glsl */ `
  outgoingLight = mix(outgoingLight, lum * ${GILT}, .5 * (1. - smoothstep(.05, .45, lum)) + .4 * smoothstep(1., 2.6, lum));
  outgoingLight *= 1.15 * lum / (lum + .18) / (1. + max(lum - 1.4, 0.) * .3);`;

/** Greffe la chute sur un or existant : la pose de chaque instance se calcule dans le vertex shader. */
function graft(material: THREE.MeshPhysicalMaterial, weather: Weather, key: string, glsl: Graft) {
  const base = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    Object.assign(shader.uniforms, weather, glsl.uniforms);
    const shared = "varying float vLight;\nvarying vec3 vNight;";
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${FALL_GLSL}\n${shared}\n${glsl.head ?? ""}`)
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>\nFall f = fall(${(glsl.weight ?? 0).toFixed(1)});\nvLight = f.light;\n${glsl.normal}`,
      )
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${glsl.position}\nvec2 spot = onScreen(transformed);\nvNight = nightAt(transformed, spot);\nvLight *= header(spot);`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${shared}\n${glsl.fragmentHead ?? ""}`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\ndiffuseColor.rgb = clamp(diffuseColor.rgb, 0., 1.);\n${glsl.surface ?? ""}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${glsl.bend ?? ""}`)
      .replace(
        "#include <opaque_fragment>",
        `// au bord d’un triangle mince, l’anticrénelage extrapole les valeurs des sommets, jusqu’au-dessous de zéro ;
         // une seule lumière négative, et le halo optique explose en un éclair blanc
         outgoingLight = max(outgoingLight, 0.);
         float lum = luminance(outgoingLight), day = max(vLight, 0.);
         ${glsl.grade}
         outgoingLight = outgoingLight * day + vNight * max(1. - day, 0.);
         ${glsl.output ?? ""}
         #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `olivade-${key}`;
  return material;
}

/** Feuilles nettes : chacune a sa cambrure et son vrillage, pour que le reflet coule le long de la lame. */
export function fallingLeaf(material: THREE.MeshPhysicalMaterial, weather: Weather) {
  return graft(material, weather, "feuille", {
    head: "attribute float aSpan;\nvarying float vSpan;",
    fragmentHead: "varying float vSpan;",
    // le bord et la gorge de la nervure s’éteignent sur deux pixels au moins : plus fins, leurs reflets se briseraient en pointillés
    grade: /* glsl */ `
      ${CRISP}
      float pixel = fwidth(vSpan) * 2.2;
      outgoingLight *= smoothstep(0., max(.16, pixel), vSpan) * (1. - .95 * smoothstep(1. - max(.16, pixel), 1., vSpan));`,
    normal: /* glsl */ `
      float arch = (aSeed.z - .35) * .46;
      mat3 twist = aboutY((aSeed.w - .5) * 1.1 * position.y);
      objectNormal.y -= 2. * arch * position.y * objectNormal.z;
      objectNormal = f.turn * twist * objectNormal;
      vSpan = aSpan;
      // d’une feuille à l’autre, l’alliage varie à peine : or rose, or vert
      vColor.rgb *= mix(vec3(1.05, .95, .84), vec3(.97, 1.02, .96), fract(aSeed.x * 7.3));`,
    position: /* glsl */ `
      transformed.z += arch * position.y * position.y;
      transformed = f.turn * twist * transformed * f.size;
      transformed.y *= 1. + abs(uRush) * .1;
      transformed += f.at;`,
  });
}

/** Petites olives : mêmes ors, et un seul des deux points du logo, peint à même la peau : à deux, elles ont l’air de boutons. */
export function fallingOlive(material: THREE.MeshPhysicalMaterial, weather: Weather) {
  return graft(material, weather, "olive", {
    grade: CRISP,
    weight: 1,
    head: "varying vec3 vSkin;",
    normal: "objectNormal = f.turn * objectNormal;\nvLight *= .55;",
    position: "vSkin = position;\ntransformed = f.turn * transformed * f.size + f.at;",
    fragmentHead: "varying vec3 vSkin;\nuniform vec4 uSpot;",
    surface: /* glsl */ `
      float away = distance(vSkin, uSpot.xyz) - uSpot.w;
      diffuseColor.rgb *= smoothstep(-.004, .004 + fwidth(away), away);`,
    uniforms: { uSpot: { value: OLIVE_SPOT } },
  });
}

/**
 * Feuilles hors foyer : le contour se dissout sur la largeur du cercle de confusion, devant comme derrière l’olive.
 * L’opacité est celle d’un trait flouté : montée au bord, creux à la nervure, descente à l’autre bord.
 * `press` tasse les reflets : un éclat flou s’étale, il ne doit pas voler la vedette à l’olive.
 */
export function fallingBlur(material: THREE.MeshPhysicalMaterial, weather: Weather, aperture: number, press: number) {
  material.transparent = true;
  material.depthWrite = false;
  material.side = THREE.DoubleSide;
  material.forceSinglePass = true;
  return graft(material, weather, "flou", {
    head: "attribute vec2 aAcross;\nattribute vec4 aCuts;\nuniform float uAperture;\nvarying vec4 vCuts;\nvarying vec3 vAcross;\nvarying float vFade;",
    normal: /* glsl */ `
      float close = step(aPlace.z, 1.);
      float blur = uAperture * abs(1. - aPlace.z) / aPlace.w;
      float x = mix(-blur, aCuts.z + blur, position.z);
      vCuts = vec4(x, x - aCuts.x, x - aCuts.y, x - aCuts.z) / blur;
      // les deux textures de l’or suivent la traverse ; qu’une seule l’oublie, et la lame se raye d’un bord à l’autre
      vNormalMapUv += aAcross * x * uFoilRepeat;
      vRoughnessMapUv += aAcross * x * uFoilRepeat;
      // de près, la lame se cambre pour que la lumière y coule
      float arch = (aSeed.z - .35) * mix(.5, 1.1, close);
      mat3 pose = f.turn * aboutY((aSeed.w - .5) * 1.4 * position.y);
      objectNormal = pose * normalize(vec3(0., -2. * arch * position.y, 1.));
      vAcross = normalMatrix * pose * vec3(aAcross, 0.);`,
    position: /* glsl */ `
      transformed = pose * vec3(position.xy + aAcross * x, arch * position.y * position.y) * f.size;
      float up = transformed.y / aPlace.w;
      transformed += f.at;
      // une grande feuille proche s’efface d’un bloc, avant qu’une de ses pointes ne touche le texte ; sa base reste dans l’ombre
      vec3 reach = pose * vec3(0., .9 * f.size, 0.);
      float whole = min(margin(onScreen(f.at)), min(margin(onScreen(f.at + reach)), margin(onScreen(f.at - reach))));
      vFade = mix(f.light, whole * f.here, close) * smoothstep(0., 2.4 * blur, aCuts.w);
      vLight = mix(1., mix(.12, 1., smoothstep(-.7, .8, up)), close);`,
    fragmentHead: /* glsl */ `
      uniform float uPress;
      varying vec4 vCuts;
      varying vec3 vAcross;
      varying float vFade;
      float ramp(float x){ return smoothstep(-1., 1., x); }`,
    bend: /* glsl */ `
      // pliée le long de la nervure : un pan prend la lampe pendant que l’autre reste à l’ombre ; le pli est flou comme le contour
      float across = clamp(2. * vCuts.x / max(vCuts.x - vCuts.w, .01) - 1., -1., 1.);
      float fold = 2. * ramp(.5 * (vCuts.y + vCuts.z)) - 1.;
      normal = normalize(normal + faceDirection * (fold * .3 + across * .35) * vAcross);`,
    grade: `${CRISP}\noutgoingLight /= 1. + uPress * lum;`,
    output: "diffuseColor.a = clamp(vFade, 0., 1.) * smoothstep(0., .8, ramp(vCuts.x) - ramp(vCuts.y) + ramp(vCuts.z) - ramp(vCuts.w));",
    uniforms: { uAperture: { value: aperture }, uPress: { value: press } },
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
      return .16 * pow(max(r.z, 0.), 3.) + 7. * pow(max(dot(r, vec3(-.374, .874, .312)), 0.), 18.)
        + 4. * pow(max(dot(r, vec3(-.958, .128, .256)), 0.), 26.) + 4. * pow(max(dot(r, vec3(.866, .247, .433)), 0.), 34.)
        + 1. * pow(max(dot(r, vec3(.427, -.64, .64)), 0.), 20.);
    }
    void main(){
      Fall f = fall(0.);
      vec3 n = f.turn[2];
      n *= sign(n.z + 1e-4);
      vGlow = panels(2. * n.z * n - vec3(0., 0., 1.)) * f.light * header(onScreen(f.at));
      vGrain = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(f.at + f.turn * vec3(position.x * .34, position.y, 0.) * f.size, 1.);
    }`,
    `float x = abs(vGrain.x) / max(1. - vGrain.y * vGrain.y, 1e-3);
     float a = (1. - smoothstep(.3, 1., x)) * mix(.45, 1.3, smoothstep(0., .4, x)) * (1. - smoothstep(.6, 1., abs(vGrain.y)));`,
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
      at.y += .38 + rise;
      float twinkle = pow(.5 + .5 * sin(uTime * mix(1., 3.2, s.w) + s.z * 40.), 9.);
      vGlow = (.24 + 3.4 * twinkle) * pow(1. - age, 1.6) * smoothstep(0., .1, age) * smoothstep(.04, .12, uP) * (1. - smoothstep(.86, .95, uP));
      vGrain = position.xy;
      // quelques paillettes, beaucoup de poussière
      vec4 view = modelViewMatrix * vec4(at, 1.);
      view.xy += position.xy * vec2(.62, 1.5 + abs(uRush)) * mix(.35, 1., pow(fract(s.z * 91.37 + .71), 6.)) * aPlace.w;
      gl_Position = projectionMatrix * view;
    }`,
    "float a = exp(-dot(vGrain, vGrain) * 7.);",
  );
}

/** Aura de l’olive : une lueur large, à peine visible, qui la détache de la nuit. */
export function createHalo(weather: Weather) {
  return new THREE.ShaderMaterial({
    uniforms: weather,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform vec3 uOlive;
      varying vec2 vOff;
      void main(){
        vOff = position.xy * ${AURA_RADIUS.toFixed(1)};
        gl_Position = projectionMatrix * modelViewMatrix * vec4(uOlive + vec3(vOff, -${AURA_BACK.toFixed(1)}), 1.);
      }`,
    fragmentShader: /* glsl */ `
      ${AURA_GLSL}
      varying vec2 vOff;
      void main(){
        gl_FragColor = vec4(auraAt(vOff), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
