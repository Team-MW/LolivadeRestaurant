import type * as THREE from "three";

/**
 * Le panneau du photographe : une grande source douce derrière et au-dessus du plat.
 * Vu d’en haut, l’or posé à plat ne renverrait que le fond noir de la pièce ; c’est ce panneau qu’il reflète.
 * Calculé dans la matière plutôt qu’ajouté à la scène : les autres décors ne le voient pas.
 */
const STUDIO_GLSL = /* glsl */ `
uniform float uSway, uHouse;
// où tombe le reflet sur le panneau, vu du plat : x vers la droite, y vers le haut ; z = 0 s’il passe derrière
vec3 onPanel(vec3 r) {
  float c = cos(uSway), s = sin(uSway);
  r.xz = mat2(c, s, -s, c) * r.xz;
  const vec3 axis = normalize(vec3(-.40, .60, -.78)), side = normalize(cross(axis, vec3(0., 1., 0.))), up = cross(side, axis);
  float facing = dot(r, axis);
  return vec3(vec2(dot(r, side), dot(r, up)) / max(facing, .05), step(0., facing));
}
vec3 studio(vec3 viewDir, vec3 normal, float rough, float wet) {
  vec3 r = reflect(-viewDir, normal);
  r = transformDirectionByInverseViewMatrix(normalize(mix(r, normal, pow4(rough))), viewMatrix);
  vec3 q = onPanel(r);
  vec2 soft = vec2(.10 + rough * 1.1), size = vec2(.72, .42);
  vec2 inside = 1. - smoothstep(size - soft, size + soft, abs(q.xy));
  // plus chaud et plus faible en s’éloignant du foyer, à gauche
  float falloff = 1. - smoothstep(-.5, 1.2, q.x);
  vec3 light = mix(vec3(1., .72, .42), vec3(1., .90, .72), falloff) * inside.x * inside.y * mix(.28, 1.2, falloff);
  // un tube fin au-dessus du panneau : seules les pentes tournées vers nous l’accrochent, c’est lui qui « mouille »
  float width = .035 + rough * .42;
  float tube = exp(-pow2((q.y - .60 - q.x * .12) / width)) * (1. - smoothstep(.7, 1.1 + soft.x, abs(q.x))) * .16 / width * wet;
  // une lueur basse, derrière le plat : elle borde les flancs que le panneau n’atteint pas
  vec3 rim = vec3(1., .66, .36) * smoothstep(.0, .8, -r.z) * exp(-pow2((r.y + .05) / (.20 + rough * .5))) * .34;
  return (light + vec3(1., .88, .68) * tube) * q.z + rim;
}
// la guirlande d’ampoules au-dessus du passe : ses reflets, petits et vifs, font l’huile et la sauce
vec3 bulbs(vec3 viewDir, vec3 normal, float size) {
  vec3 q = onPanel(transformDirectionByInverseViewMatrix(reflect(-viewDir, normal), viewMatrix));
  vec2 near = vec2(fract(q.x / .42 + .3) * .42 - .21, q.y - .30 - .05 * sin(q.x * 5.));
  return vec3(1., .84, .60) * exp(-dot(near, near) / (size * size)) * (1. - smoothstep(.9, 1.4, abs(q.x))) * q.z;
}
`;

export interface Studio {
  /** Balancement du panneau avec le pointeur, en radians. */
  uSway: { value: number };
  /** Lumières de la salle : 1 pendant le service, elles baissent quand l’olive s’en va. */
  uHouse: { value: number };
}

/**
 * Éclaire un or de la scène avec le panneau du photographe ; `wet` dose le reflet du tube.
 * La lampe du site est écartée : placée devant, elle aplatirait le plat, et la calculer coûte autant que le panneau.
 */
export function lightForFood<T extends THREE.MeshPhysicalMaterial>(material: T, studio: Studio, wet = 1): T {
  const base = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    Object.assign(shader.uniforms, studio);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${STUDIO_GLSL}`)
      .replace("#include <lights_fragment_begin>", "#undef RE_Direct\n#include <lights_fragment_begin>")
      .replace(
        "#include <opaque_fragment>",
        `// un aplat tourné vers une source ferait une plaque blanche : au-delà d’un certain éclat, l’or sature en douceur
         float peak = max(dot(outgoingLight, vec3(.35, .55, .10)), 1e-4);
         if (peak > .7) outgoingLight *= (.7 + 1.1 * (1. - exp((.7 - peak) / 1.1))) / peak;
         outgoingLight *= uHouse;
         #include <opaque_fragment>`,
      )
      .replace(
        "#include <lights_fragment_maps>",
        `#include <lights_fragment_maps>
         radiance += studio(geometryViewDir, geometryNormal, material.roughness, ${wet.toFixed(2)});
         // l’or ne garde qu’un soupçon de la teinte de la pièce
         radiance = mix(radiance, dot(radiance, vec3(.35, .55, .10)) * vec3(1.05, .97, .82), .6);
         // au bord des silhouettes, les normales extrapolées sèment des pixels brillants : on les éteint
         radiance *= smoothstep(.0, .14, dot(geometryNormal, geometryViewDir));`,
      );
  };
  material.customProgramCacheKey = () => `food-light-${wet}`;
  return material;
}
