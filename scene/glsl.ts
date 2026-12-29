/** Bruits partagés par les shaders. */
export const NOISE_GLSL = /* glsl */ `
float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }

float vnoise(vec3 p){
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p){
  float a = .5, s = 0.;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; }
  return s;
}
`;

/** Bruit de gradient périodique : sert à cuire des textures qui se répètent sans raccord. */
export const TILE_NOISE_GLSL = /* glsl */ `
vec2 tgrad(vec2 i, float per){ i = mod(i, per); float a = 6.2831853 * fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453); return vec2(cos(a), sin(a)); }
float tnoise(vec2 p, float per){
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(
    mix(dot(tgrad(i, per), f), dot(tgrad(i + vec2(1,0), per), f - vec2(1,0)), u.x),
    mix(dot(tgrad(i + vec2(0,1), per), f - vec2(0,1)), dot(tgrad(i + vec2(1,1), per), f - vec2(1,1)), u.x), u.y);
}
float tfbm(vec2 p, float per){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * tnoise(p, per); p *= 2.; per *= 2.; a *= .5; } return s; }
`;
