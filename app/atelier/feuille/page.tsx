"use client";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { TILE_NOISE_GLSL } from "@/scene/glsl";

export default function Page() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const renderer = new THREE.WebGLRenderer({ canvas: ref.current!, antialias: false, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(1024, 1024, false);
    const material = new THREE.ShaderMaterial({
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
      fragmentShader: `
        precision highp float;
        varying vec2 vUv;
        ${TILE_NOISE_GLSL}
        const float G = 4.;
        vec3 rnd(vec2 c){ c = mod(c, G); return fract(sin(vec3(dot(c, vec2(12.9898, 78.233)), dot(c, vec2(39.346, 11.135)), dot(c, vec2(73.156, 52.235)))) * 43758.5453); }
        // carrés posés l’un après l’autre, qui se chevauchent d’un millimètre
        void leaf(vec2 uv, out vec3 id, out float edge, out float layers, out vec2 local){
          vec2 warp = vec2(tfbm(uv * 8., 8.), tfbm(uv * 8. + 5., 8.)) * .05 + vec2(tfbm(uv * 32., 32.), tfbm(uv * 32. + 5., 32.)) * .014;
          vec2 g = uv * G; vec2 base = floor(g);
          float best = -1.; layers = 0.; edge = 1.; id = vec3(0.); local = vec2(0.);
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec2 c = base + vec2(float(i), float(j)); vec3 r = rnd(c);
            vec2 p = g - c - .5 - (r.xy - .5) * .05 + warp;
            float a = (r.z - .5) * .05; p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
            float d = .535 - max(abs(p.x), abs(p.y));
            if (d > 0.) { layers += 1.; float pr = fract(r.x * 7.31 + r.y * 3.7); if (pr > best) { best = pr; id = r; edge = d; local = p; } }
          }
        }
        float relief(vec2 uv, vec3 id){
          vec2 w = vec2(tfbm(uv * 7., 7.), tfbm(uv * 7. + 3., 7.));
          float a = 1. - abs(tnoise(uv * 9. + w * 2.2, 9.) * 2.2);
          float b = 1. - abs(tnoise(uv * 21. + w * 4., 21.) * 2.);
          float mask = smoothstep(-.12, .30, tfbm(uv * 6. + 9., 6.));
          float c = tfbm(uv * 48. + w * 2., 48.);
          return pow(clamp(a, 0., 1.), 30.) * .045 * mask + pow(clamp(b, 0., 1.), 20.) * .014 * mask + c * .012 + tfbm(uv * 4., 4.) * .75;
        }
        void main(){
          vec3 id; float edge, layers; vec2 local;
          leaf(vUv, id, edge, layers, local);
          float e = 1. / 1024.;
          vec2 grad = vec2(relief(vUv + vec2(e, 0.), id) - relief(vUv - vec2(e, 0.), id), relief(vUv + vec2(0., e), id) - relief(vUv - vec2(0., e), id)) / (2. * e);
          // chaque carré renvoie un autre morceau de la pièce : c’est ce qui fait le métal
          vec2 n = grad * .055 + (id.xy - .5) * .9 + local * (id.yz - .5) * 1.8;
          float room = .5 + .5 * sin(dot(n, vec2(1.7, 2.3)) * 2.1 + id.z * 6.283);
          float glow = smoothstep(.45, 1., room);
          float light = mix(.76, 1.02, room) + glow * .11 + dot(grad, vec2(-.0105, .0145));
          vec3 deep = vec3(.330, .205, .058), mid = vec3(.580, .392, .126), high = vec3(.850, .655, .305);
          vec3 c = mix(deep, mid, smoothstep(.45, .85, light));
          c = mix(c, high, smoothstep(.82, 1.28, light));
          // chevauchement : la double épaisseur est un peu plus dense ; le bord accroche la lumière
          c *= 1. + .09 * step(1.5, layers);
          c += vec3(.20, .15, .07) * smoothstep(.006, .0, edge) * (.5 + .7 * id.x);
          c *= 1. - .22 * smoothstep(.030, .006, edge) * smoothstep(.0, .006, edge);
          // petites usures le long des bords, où la laque affleure
          float wear = tfbm(vUv * 46., 46.) + .55 * tfbm(vUv * 110., 110.);
          float hole = smoothstep(.30, .36, wear - smoothstep(.0, .05, edge) * .34 - .06);
          c = mix(c, vec3(.060, .038, .020), hole * .8);
          c *= 1. + tfbm(vUv * 150., 150.) * .10;
          c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
          gl_FragColor = vec4(c, 1.);
        }`,
    });
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
    renderer.render(scene, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
    Object.assign(window, { __tile: true });
    return () => renderer.dispose();
  }, []);
  return <canvas ref={ref} style={{ position: "fixed", inset: 0, width: 1024, height: 1024 }} />;
}
