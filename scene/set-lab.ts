import * as THREE from "three";
import { Backdrop } from "./backdrop";
import { createEnvironment } from "./environment";
import { bakeFoil } from "./foil";
import { createOlive } from "./geometry";
import { GoldFactory } from "./gold";
import { Post } from "./post";
import type { CameraPose, Frame, Kit, OlivePose, StageSet } from "./types";

export const FOV = 28;

/** Banc d’essai d’un décor (outil de développement, absent du site final). */
export function mountSetLab(canvas: HTMLCanvasElement, factory: (kit: Kit) => StageSet) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  const scene = new THREE.Scene();
  scene.environment = createEnvironment(renderer);
  const gold = new GoldFactory(bakeFoil(renderer));
  const kit: Kit = { renderer, gold, light: innerWidth < 700 };
  const backdrop = new Backdrop();
  scene.add(backdrop.mesh);
  const set = factory(kit);
  scene.add(set.group);
  const olive = createOlive(gold.make({ roughness: 0.28, relief: 0.4 }), gold.matte(0x05060c)).group;
  scene.add(olive);
  const lamp = new THREE.PointLight(0xffdca0, 26, 30, 1.6);
  scene.add(lamp);
  const aspect = innerWidth / innerHeight;
  const camera = new THREE.PerspectiveCamera(FOV, aspect, 0.1, 200);
  const post = new Post(renderer, 4, 5);
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  post.resize(size.x, size.y);

  const pose: CameraPose = { position: new THREE.Vector3(), target: new THREE.Vector3() };
  const olivePose: OlivePose = { position: new THREE.Vector3(), rotation: new THREE.Euler(), scale: 1 };
  const state = { p: 0.5, px: 0, py: 0, time: 0, velocity: 0, shiftX: 0, shiftY: 0 };

  const draw = (dt = 1 / 60) => {
    state.time += dt;
    const frame: Frame = { time: state.time, dt, pointer: { x: state.px, y: state.py }, velocity: state.velocity, aspect };
    set.update(state.p, frame);
    set.camera(state.p, pose);
    set.olive(state.p, olivePose);
    olive.position.copy(olivePose.position);
    olive.rotation.copy(olivePose.rotation);
    olive.scale.setScalar(olivePose.scale);
    // en portrait, on recule pour garder tout le sujet dans la largeur
    const back = Math.max(1, 1 / (aspect * 1.12));
    camera.position.copy(pose.position).sub(pose.target).multiplyScalar(back).add(pose.target);
    camera.position.x += state.px * 0.5;
    camera.position.y += state.py * 0.3;
    camera.lookAt(pose.target);
    // décalage du sujet pour laisser la place au texte
    camera.setViewOffset(innerWidth, innerHeight, -state.shiftX * innerWidth, -state.shiftY * innerHeight, innerWidth, innerHeight);
    lamp.position.set(state.px * 5, 3 + state.py * 3, 5);
    scene.environmentRotation.set(state.py * 0.25, state.px * 0.5, 0);
    post.exposure = backdrop.blend(set.ambience, set.ambience, 0, { x: state.shiftX * 2, y: -state.shiftY * 2 }, aspect);
    renderer.info.autoReset = false;
    renderer.info.reset();
    post.render(scene, camera, state.time);
  };
  draw();
  const run = (p: number, seconds = 0.5) => {
    state.p = p;
    for (let i = 0; i < Math.round(seconds * 60); i++) draw();
    return { triangles: renderer.info.render.triangles, calls: renderer.info.render.calls };
  };
  Object.assign(window, { __set: { state, draw, run, renderer, scene, camera, set, THREE } });
  return () => {
    set.dispose();
    renderer.dispose();
  };
}
