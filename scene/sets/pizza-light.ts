import type * as THREE from "three";

/**
 * Le panneau du photographe : une grande source douce derrière et au-dessus du plat.
 * Vu d’en haut, l’or posé à plat ne renverrait que le fond noir de la pièce ; c’est ce panneau qu’il reflète.
 * Calculé dans la matière plutôt qu’ajouté à la scène : les autres décors ne le voient pas.
 */
const STUDIO_GLSL = /* glsl */ `
uniform float uSway;
vec3 studio(vec3 viewDir, vec3 normal, float rough, float wet) {
  vec3 r = reflect(-viewDir, normal);
  r = transformDirectionByInverseViewMatrix(normalize(mix(r, normal, pow4(rough))), viewMatrix);
  float c = cos(uSway), s = sin(uSway);
  r.xz = mat2(c, s, -s, c) * r.xz;
  // position sur le panneau, vu du plat : x vers la droite, y vers le haut
  vec3 axis = normalize(vec3(-.40, .60, -.78));
  vec3 side = normalize(cross(axis, vec3(0., 1., 0.)));
  float facing = dot(r, axis);
  vec2 q = vec2(dot(r, side), dot(r, cross(side, axis))) / max(facing, .05);
  vec2 soft = vec2(.10 + rough * 1.1), size = vec2(.60, .40);
  vec2 inside = 1. - smoothstep(size - soft, size + soft, abs(q));
  // plus chaud et plus faible en s’éloignant du foyer, à gauche
  float falloff = 1. - smoothstep(-.5, 1.1, q.x);
  vec3 light = mix(vec3(1., .72, .42), vec3(1., .90, .72), falloff) * inside.x * inside.y * mix(.28, 1.2, falloff);
  // un tube fin au-dessus du panneau : seules les pentes tournées vers nous l’accrochent, c’est lui qui « mouille »
  float width = .035 + rough * .42;
  float tube = exp(-pow((q.y - .60 - q.x * .12) / width, 2.)) * (1. - smoothstep(.7, 1.1 + soft.x, abs(q.x))) * .16 / width * wet;
  return (light + vec3(1., .88, .68) * tube) * step(0., facing);
}
`;

export interface Studio {
  /** Balancement du panneau avec le pointeur, en radians. */
  uSway: { value: number };
}

/** Éclaire un or de la scène avec le panneau du photographe ; `wet` dose le reflet du tube. */
export function lightForFood<T extends THREE.MeshPhysicalMaterial>(material: T, studio: Studio, wet = 1): T {
  const base = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    shader.uniforms.uSway = studio.uSway;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${STUDIO_GLSL}`)
      .replace(
        "#include <lights_fragment_maps>",
        `#include <lights_fragment_maps>
         radiance += studio(geometryViewDir, geometryNormal, material.roughness, ${wet.toFixed(2)});
         // au bord des silhouettes, les normales extrapolées sèment des pixels brillants : on les éteint
         radiance *= smoothstep(.0, .14, dot(geometryNormal, geometryViewDir));`,
      );
  };
  material.customProgramCacheKey = () => `food-light-${wet}`;
  return material;
}
