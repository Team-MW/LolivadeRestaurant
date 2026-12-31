import * as THREE from "three";
import type { FoilTextures } from "./foil";
import { NOISE_GLSL } from "./glsl";

/** Les ors : un seul métal, plusieurs alliages. C’est ce qui rend une pizza lisible sans quitter la palette du logo. */
export const ALLOYS = {
  jaune: 0xe7bf6c,
  clair: 0xf3d58c,
  rose: 0xd98a5c,
  cuivre: 0xb4582f,
  blanc: 0xf2ead6,
  vert: 0xa7ab58,
  brule: 0x7a4a22,
} as const;
export type Alloy = keyof typeof ALLOYS;

export interface GoldOptions {
  alloy?: Alloy;
  color?: THREE.ColorRepresentation;
  roughness?: number;
  /** Intensité des plis de la feuille. */
  relief?: number;
  /** Répétition de la texture, en tuiles par unité d’UV. */
  repeat?: number;
  side?: THREE.Side;
  vertexColors?: boolean;
  envMapIntensity?: number;
}

/**
 * Au bord d’un volume, le lissage lit la normale hors du triangle, là où elle regarde ailleurs : des points blancs
 * clignotent sur la silhouette. `centroid` la fait lire à l’intérieur.
 */
const centroid = (chunk: "normal_pars_vertex" | "normal_pars_fragment") => THREE.ShaderChunk[chunk].replace(/\bvarying\b/g, "centroid varying");

/** Dorure progressive : tant que `value` n’a pas atteint la zone, l’objet reste en laque noire. */
export interface GildUniform {
  value: number;
}

export class GoldFactory {
  private readonly cache: THREE.Material[] = [];

  constructor(private readonly foil: FoilTextures) {}

  make(options: GoldOptions = {}): THREE.MeshPhysicalMaterial {
    const { alloy = "jaune", color, roughness = 0.34, relief = 0.55, repeat = 0.32, side = THREE.FrontSide } = options;
    const material = new THREE.MeshPhysicalMaterial({
      color: color ?? ALLOYS[alloy],
      metalness: 1,
      roughness: roughness * 1.4,
      roughnessMap: this.foil.surface,
      normalMap: this.foil.normal,
      normalScale: new THREE.Vector2(relief, relief),
      side,
      vertexColors: options.vertexColors ?? false,
      envMapIntensity: options.envMapIntensity ?? 1,
    });
    // Les textures sont partagées (cuites sur le GPU) : l’échelle se règle ici, par matériau.
    // Le ton de chaque carré de feuille module la couleur de base.
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uFoilRepeat = { value: repeat };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uFoilRepeat;")
        .replace("#include <normal_pars_vertex>", centroid("normal_pars_vertex"))
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvNormalMapUv *= uFoilRepeat;\nvRoughnessMapUv *= uFoilRepeat;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <normal_pars_fragment>", centroid("normal_pars_fragment"))
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
           diffuseColor.rgb *= texelRoughness.r;`,
        )
        .replace(
          "#include <lights_fragment_maps>",
          // vu par la tranche, l’or ne renvoie plus rien : ce qui y brillerait encore n’est que du bruit
          `#include <lights_fragment_maps>
           float silhouette = smoothstep(.0, .15, min(dot(nonPerturbedNormal, geometryViewDir), dot(geometryNormal, geometryViewDir)));
           radiance *= silhouette;
           reflectedLight.directSpecular *= silhouette;`,
        );
    };
    this.cache.push(material);
    return material;
  }

  /**
   * Or qui se dépose : balayage selon `axis` (vecteur en espace objet, déjà normalisé sur 0..1 par `range`).
   */
  makeGilded(gild: GildUniform, options: GoldOptions & { from: number; to: number }): THREE.MeshPhysicalMaterial {
    const material = this.make(options);
    const base = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      base.call(material, shader, renderer);
      shader.uniforms.uGild = gild;
      shader.uniforms.uGildRange = { value: new THREE.Vector2(options.from, options.to) };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\nvarying vec3 vGildPos;`)
        .replace("#include <project_vertex>", `#include <project_vertex>\nvGildPos = (modelMatrix * vec4(transformed, 1.)).xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
           varying vec3 vGildPos;
           uniform float uGild;
           uniform vec2 uGildRange;
           ${NOISE_GLSL}
           float gildEdge;`,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          `#include <metalnessmap_fragment>
           float gx = (vGildPos.x - uGildRange.x) / (uGildRange.y - uGildRange.x);
           float gn = fbm(vGildPos * 2.6) * .30 + fbm(vGildPos * 9.) * .12;
           float gd = mix(-.55, 1.12, uGild) - gx * .92 + gn - .12;
           float gilded = smoothstep(.0, .012, gd);
           gildEdge = smoothstep(-.002, .004, gd) * (1. - smoothstep(.004, .022, gd));
           diffuseColor.rgb = mix(vec3(.0125, .0119, .0112), diffuseColor.rgb, gilded);
           metalnessFactor = mix(.0, metalnessFactor, gilded);
           roughnessFactor = mix(.16, roughnessFactor, gilded);`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
           totalEmissiveRadiance += vec3(1.0, .56, .16) * gildEdge * 1.15 * step(uGild, .999);`,
        );
    };
    material.customProgramCacheKey = () => "gilded";
    return material;
  }

  /** Laque noire : le fond de l’enseigne, les points de l’olive. */
  lacquer(color: THREE.ColorRepresentation = 0x070706, roughness = 0.18): THREE.MeshPhysicalMaterial {
    const material = new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness, clearcoat: 1, clearcoatRoughness: 0.08 });
    this.cache.push(material);
    return material;
  }

  /** Noir mat, pour les creux. */
  matte(color: THREE.ColorRepresentation): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial({ color, metalness: 0, roughness: 0.75, envMapIntensity: 0.4 });
    this.cache.push(material);
    return material;
  }

  dispose() {
    this.cache.forEach((m) => m.dispose());
    this.foil.dispose();
  }
}
