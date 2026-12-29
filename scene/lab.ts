import * as THREE from "three";
import { createEnvironment } from "./environment";
import { bakeFoil } from "./foil";
import { GoldFactory } from "./gold";
import { Post } from "./post";
import { SignSet } from "./sets/sign";
import type { Frame, Kit } from "./types";

/** Banc d’essai provisoire. */
export function mountLab(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03040a);
  scene.environment = createEnvironment(renderer);
  const foil = bakeFoil(renderer);
  const gold = new GoldFactory(foil);
  const kit: Kit = { renderer, gold, light: innerWidth < 700 };
  const sign = new SignSet(kit);
  scene.add(sign.group);
  const aspect = innerWidth / innerHeight;
  const portrait = sign.layout(aspect);
  const camera = new THREE.PerspectiveCamera(26, aspect, 0.1, 200);
  const lamp = new THREE.PointLight(0xffdca0, 26, 30, 1.6);
  lamp.position.set(-2, 4, 5);
  scene.add(lamp);
  const post = new Post(renderer, 4, 5);
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  post.resize(size.x, size.y);
  const api = { post, gild: 1, px: 0, py: 0, time: 0, renderer, scene, camera, sign, lamp, THREE, mode: "" };
  const frameAll = () => {
    const width = THREE.MathUtils.lerp(11.7, 11.0, portrait);
    const d = width / (2 * Math.tan(THREE.MathUtils.degToRad(13)) * aspect);
    camera.position.set(api.px * 1.4, 1.75 + THREE.MathUtils.lerp(0.35, 1.8, portrait) + api.py * 0.5, d);
    camera.lookAt(0, THREE.MathUtils.lerp(1.72, 2.6, portrait), 0);
  };
  const draw = (dt = 1 / 60) => {
    api.time += dt;
    sign.gild.value = api.gild;
    const frame: Frame = { time: api.time, dt, pointer: { x: api.px, y: api.py }, velocity: 0, aspect };
    sign.update(frame);
    scene.environmentRotation.set(api.py * 0.25, api.px * 0.5, 0);
    lamp.position.set(api.px * 5, 2 + api.py * 3, 4.5);
    frameAll();
    post.render(scene, camera, api.time);
  };
  draw();
  Object.assign(window, { __lab: { ...api, api, draw } });
  return () => renderer.dispose();
}
