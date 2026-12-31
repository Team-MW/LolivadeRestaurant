import * as THREE from "three";
import { NOISE_GLSL } from "../glsl";

/** Couleur de la braise selon sa chaleur, de la croûte éteinte au cœur jaune (linéaire, HDR). */
export const INCANDESCENCE_GLSL = /* glsl */ `
vec3 incandescence(float t){
  t = clamp(t, 0., 1.);
  vec3 c = vec3(1.9, .20, .012) * smoothstep(.02, .55, t);
  c += vec3(2.6, 1.05, .07) * smoothstep(.38, .85, t);
  return c + vec3(2.4, 2.0, .62) * smoothstep(.74, 1., t);
}`;

/**
 * Lumière du décor, calculée dans chaque matériau : le lit de braises vu en reflet par le dessous,
 * un panneau tendu derrière le sujet, sans lequel le dessus de la viande ne refléterait que la nuit,
 * et un tube qui souligne les barreaux.
 */
const LIGHT_GLSL = /* glsl */ `
varying vec3 vSet;
varying vec3 vLocal;
varying vec2 vOcc;
uniform mat4 uToSet;
uniform float uTime, uHeat, uGild;
uniform vec4 uRoom; // panneau, pièce, teinte conservée, réflecteur bas
uniform vec4 uBed, uOlive;
uniform vec3 uImpact;
${NOISE_GLSL}
${INCANDESCENCE_GLSL}

const vec3 BOX_Z = normalize(vec3(-.24, .70, -.67));
const vec3 BOX_X = normalize(cross(vec3(0., 1., 0.), BOX_Z));
const vec3 BOX_Y = cross(BOX_Z, BOX_X);
// un tube tendu au-dessus du gril, parallèle aux barreaux : il trace leur filet de lumière
const vec3 TUBE = vec3(-.5299, 0., .8480);
// le cœur des flammes, dans le repère du décor
const vec3 FLAMES = vec3(1.05, -.1, -.1);

// sur un bord lissé, la normale interpolée passe derrière l’objet et y accroche des reflets : on la ramène vers l’œil
vec3 facing(vec3 n){ vec3 eye = normalize(vViewPosition); return normalize(n + eye * max(.04 - dot(n, eye), 0.)); }

vec3 setDirection(vec3 v){ return normalize(mat3(uToSet) * transformDirectionByInverseViewMatrix(v, viewMatrix)); }

vec3 panelLight(vec3 r, float rough){
  float d = dot(r, BOX_Z);
  if (d <= 0.) return vec3(0.);
  // un cœur vif dans une lueur large : un panneau à bord franc tacherait la croûte comme un camouflage
  vec2 q = vec2(dot(r, BOX_X), dot(r, BOX_Y)) / d;
  vec2 e = q / (vec2(.85, .34) + rough * .45);
  float glow = exp(-dot(e, e));
  // un éclat ponctuel, qui fait perler la croûte
  vec2 s = q - vec2(-.22, .10);
  float glint = exp(-dot(s, s) / (.002 + rough * rough * .25)) * 2.4;
  return vec3(1., .82, .58) * (glow * (.55 + .75 * pow(glow, 5.)) * (1. - .35 * clamp(q.x, -1., 1.)) + glint);
}

vec3 tubeLight(vec3 r, float rough){
  float along = dot(r, TUBE);
  vec3 across = r - TUBE * along;
  float reach = length(across);
  float line = exp((across.y / max(reach, .001) - 1.) / (.003 + rough * rough * .4));
  // le filet se fond avant le bout du tube : sinon, il s’arrêterait net sur le cercle
  return vec3(1., .85, .62) * 2.6 * line * (1. - smoothstep(-.2, .5, along)) * smoothstep(.12, .62, reach);
}

// La pièce, plus ou moins réchauffée.
vec3 nightLight(vec3 c){
  return mix(dot(c, vec3(.2126, .7152, .0722)) * vec3(1.22, .92, .54), c * vec3(1., .90, .70), uRoom.z) * uRoom.y;
}

// Réflecteur bas, côté visiteur : les faces qui nous regardent restent dorées au lieu de refléter le vide.
vec3 fillLight(vec3 r, float rough){
  return vec3(.34, .215, .10) * smoothstep(-.35 - rough * .4, .75, r.z) * (1. - smoothstep(.35, 1.05, abs(r.y + .28)));
}

// Le rayon réfléchi atteint-il le lit de braises ? La rugosité élargit le lobe et noie les détails.
vec3 emberLight(vec3 p, vec3 r, float rough){
  float open = .08 + rough * .55;
  float seen = smoothstep(-open, open * 1.3, -r.y);
  if (seen <= 0.) return vec3(0.);
  float t = max(p.y - uBed.y, 0.) / max(-r.y, .14);
  vec2 hit = p.xz + r.xz * min(t, 5.) - uBed.xz;
  float spread = .30 + min(t, 5.) * rough * .8;
  float disc = 1. - smoothstep(uBed.w - spread, uBed.w + spread, length(hit));
  float grain = vnoise(vec3(hit * 2.6, uTime * .14));
  float spots = mix(.30 + 2.2 * grain * grain, .85, clamp(spread * .8, 0., 1.));
  return vec3(2.5, .62, .075) * disc * seen * spots * uHeat;
}

// Les flammes éclairent aussi : une colonne de lueur, vue par toutes les faces tournées vers elle.
vec3 flameLight(vec3 p, vec3 r, float rough){
  vec3 d = FLAMES - p;
  d.y += clamp(p.y - FLAMES.y, -.7, .7); // la colonne est haute : on vise son point le plus proche
  float l = length(d), wide = .35 + rough;
  float seen = exp((dot(r, d / l) - 1.) / (wide * wide * .5));
  return vec3(2.3, .66, .085) * seen * uHeat / (1. + l * l * .9) * (.85 + .3 * vnoise(vec3(uTime * 1.7, 3., 7.)));
}

// L’olive masque la pièce autour de son point de contact.
float oliveShade(vec3 p, vec3 n){
  vec3 d = uOlive.xyz - p;
  float l = max(length(d), uOlive.w);
  return 1. - clamp(dot(n, d / l) * .8 + .25, 0., 1.) * pow(uOlive.w / l, 2.) * .92;
}`;

/** Même recette que la dorure de l’enseigne, mais l’or part d’un point et gagne de proche en proche. */
const GILD_SURFACE = /* glsl */ `
float gilded = 1., gildEdge = 0.;
if (uGild < 6.) {
  float g = uGild - distance(vSet, uImpact) + (fbm(vSet * 2.6) - .5) * .55 + (fbm(vSet * 9.) - .5) * .22;
  gilded = smoothstep(0., .02, g);
  gildEdge = smoothstep(-.004, .006, g) * (1. - smoothstep(.006, .055, g));
  diffuseColor.rgb = mix(vec3(.0125, .0119, .0112), diffuseColor.rgb, gilded);
  metalnessFactor *= gilded;
  roughnessFactor = mix(.17, roughnessFactor, gilded);
}`;
const GILD_EDGE = "totalEmissiveRadiance += vec3(1.6, .85, .22) * gildEdge;";

export interface LitOptions {
  /** Deux matériaux de même nom partagent le même programme. */
  name: string;
  /** Force du panneau arrière. */
  panel?: number;
  /** Part de la pièce dans les reflets. */
  room?: number;
  /** Force du réflecteur bas, côté visiteur : un métal très poli en demande peu. */
  fill?: number;
  /** Ce qu’il reste de la teinte de la pièce : 0 pour la viande, qu’elle ferait virer. */
  cold?: number;
  /** Laque noire jusqu’à ce que l’or, parti du point d’impact de l’olive, l’atteigne. */
  gilded?: boolean;
  uniforms?: Record<string, THREE.IUniform>;
  vertexPars?: string;
  /** Peut déplacer `setPos` (repère du décor), avant projection. */
  vertexMain?: string;
  pars?: string;
  surface?: string;
  relief?: string;
  emission?: string;
  coat?: string;
}

export class EmberLight {
  readonly uniforms = {
    uTime: { value: 0 },
    /** 1 : braise au repos ; au-delà, elle s’embrase. */
    uHeat: { value: 1 },
    uToSet: { value: new THREE.Matrix4() },
    /** Centre x, hauteur, centre z, rayon. */
    uBed: { value: new THREE.Vector4() },
    /** Centre et rayon moyen de l’olive. */
    uOlive: { value: new THREE.Vector4(0, 50, 0, 0.3) },
    uImpact: { value: new THREE.Vector3() },
    /** Rayon atteint par la dorure depuis le point d’impact. */
    uGild: { value: -1 },
  };

  constructor(bed: THREE.Vector4) {
    this.uniforms.uBed.value.copy(bed);
  }

  /** Branche la lumière du décor (et des détails de surface) sur un or existant. */
  lit(material: THREE.MeshPhysicalMaterial, options: LitOptions): THREE.MeshPhysicalMaterial {
    const base = material.onBeforeCompile;
    const { uniforms } = this;
    const { panel = 1, room = 1, cold = 0.35, fill = panel } = options;
    const { vertexPars = "", vertexMain = "", pars = "", surface = "", relief = "", emission = "", coat = "" } = options;
    material.onBeforeCompile = (shader, renderer) => {
      base.call(material, shader, renderer);
      Object.assign(shader.uniforms, uniforms, options.uniforms, { uRoom: { value: new THREE.Vector4(panel, room, cold, fill) } });
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
           attribute vec2 aOcc;
           uniform mat4 uToSet;
           varying vec3 vSet;
           varying vec3 vLocal;
           varying vec2 vOcc;
           ${vertexPars}`,
        )
        .replace(
          "#include <project_vertex>",
          `vec4 setPos = vec4(transformed, 1.);
           #ifdef USE_INSTANCING
             setPos = instanceMatrix * setPos;
           #endif
           vLocal = position;
           vOcc = aOcc;
           ${vertexMain}
           vec4 mvPosition = modelViewMatrix * setPos;
           gl_Position = projectionMatrix * mvPosition;
           vSet = (uToSet * modelMatrix * setPos).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\nuniform mat3 normalMatrix;\n${LIGHT_GLSL}\n${pars}`)
        .replace(
          "#include <metalnessmap_fragment>",
          `#include <metalnessmap_fragment>
           float hollow = 1.; // part de la pièce qui atteint un creux de la surface
           ${surface}
           ${options.gilded ? GILD_SURFACE : ""}`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
           ${relief}
           normal = facing(normal);
           nonPerturbedNormal = facing(nonPerturbedNormal);`,
        )
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${emission}\n${options.gilded ? GILD_EDGE : ""}`)
        .replace(
          "#include <lights_physical_fragment>",
          `#include <lights_physical_fragment>
           // three élargit la rugosité selon la courbure : de face, cela calme les filets de lumière ;
           // sur les silhouettes, cela sèmerait des points clairs
           material.roughness = min(material.roughness, roughnessFactor + .3 * saturate(dot(normal, normalize(vViewPosition))));
           ${coat}`,
        )
        .replace(
          "#include <lights_fragment_maps>",
          `#include <lights_fragment_maps>
           {
             vec3 n = setDirection(geometryNormal), v = setDirection(geometryViewDir);
             float room = vOcc.x * hollow * oliveShade(vSet, n);
             float rough = material.roughness;
             vec3 r = normalize(mix(reflect(-v, n), n, pow4(rough)));
             // encore en laque, la viande est noire et ne vit que du feu qu’elle reflète
             float gold = ${options.gilded ? "gilded" : "1."}, lacquer = 6. - 5. * gold;
             // la laque de l’enseigne reste sombre, l’or est chaud
             vec3 glaze = mix(vec3(.41, .38, .34), vec3(1.), gold);
             radiance = glaze * (nightLight(radiance) + (panelLight(r, rough) + tubeLight(r, rough)) * uRoom.x + fillLight(r, rough) * uRoom.w) * room;
             radiance += (emberLight(vSet, r, rough) + flameLight(vSet, r, rough)) * vOcc.y * lacquer;
             #ifdef USE_CLEARCOAT
               vec3 cn = setDirection(geometryClearcoatNormal);
               vec3 cr = reflect(-v, cn);
               clearcoatRadiance = (nightLight(clearcoatRadiance) + panelLight(cr, clearcoatRoughness) * uRoom.x) * room * .6;
               clearcoatRadiance += emberLight(vSet, cr, clearcoatRoughness) * vOcc.y * 2. * lacquer;
             #endif
           }`,
        );
    };
    material.customProgramCacheKey = () => `braise-${options.name}`;
    return material;
  }
}
