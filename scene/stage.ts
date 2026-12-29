import * as THREE from "three";
import { Backdrop } from "./backdrop";
import { Dust } from "./dust";
import { createEnvironment } from "./environment";
import { Flakes, scatter } from "./flakes";
import { bakeFoil } from "./foil";
import { createOlive } from "./geometry";
import { GoldFactory } from "./gold";
import { Post } from "./post";
import { seeded } from "./random";
import { FLOOR_Y, SignSet } from "./sets/sign";
import type { Ambience, CameraPose, Frame, Kit, OlivePose, StageSet } from "./types";

const { clamp, lerp, smoothstep, smootherstep, damp } = THREE.MathUtils;

const FOV = 28;
/** Hauteur visible à un mètre de distance, pour ce champ. */
const SPAN = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
/** Distance verticale entre deux décors. */
const STEP = 16;
const INTRO = 2.5;

export const SECTIONS = ["accueil", "olivade", "pizza", "grillades", "pates", "carte", "reserver", "venir", "fin"] as const;
export type SectionName = (typeof SECTIONS)[number];
/** Position de chaque section dans la page, en pixels. */
export type Layout = Record<SectionName, { top: number; height: number }>;

/** Les décors traversés par l’olive, dans l’ordre de la page. `side` : où se place le sujet, à l’opposé du texte. */
const ACTS = [
  { name: "olivade", side: 0, dust: 0.7, load: () => import("./sets/olivade").then((m) => m.createOlivadeSet) },
  { name: "pizza", side: 0.2, dust: 0.6, load: () => import("./sets/pizza").then((m) => m.createPizzaSet) },
  { name: "grillades", side: -0.2, dust: 0.3, load: () => import("./sets/grillades").then((m) => m.createGrilladesSet) },
  { name: "pates", side: 0.2, dust: 0.6, load: () => import("./sets/pates").then((m) => m.createPatesSet) },
] as const satisfies readonly { name: SectionName; side: number; dust: number; load: () => Promise<(kit: Kit) => StageSet> }[];

const NIGHT: Ambience = {
  top: new THREE.Color(0.009, 0.0115, 0.026),
  bottom: new THREE.Color(0.003, 0.0036, 0.0085),
  glow: new THREE.Color(0, 0, 0),
  exposure: 1,
};

/** Un cadrage : où est la caméra, et de combien le sujet est décalé dans l’image. */
interface Shot extends CameraPose {
  shiftX: number;
  shiftY: number;
}

const newShot = (): Shot => ({ position: new THREE.Vector3(), target: new THREE.Vector3(), shiftX: 0, shiftY: 0 });
const newOlivePose = (): OlivePose => ({ position: new THREE.Vector3(), rotation: new THREE.Euler(), scale: 1 });

export interface StageOptions {
  /** Écran de téléphone : moins de matière, moins de pixels. */
  light: boolean;
  onReady?: () => void;
  onFail?: () => void;
  /** Hauteur à l’écran du pied de l’enseigne, en pixels, tant qu’elle est visible : le texte peint dessous la suit. */
  onGround?: (y: number | null) => void;
}

/**
 * La scène unique du site : l’olive se détache de l’enseigne, traverse les décors au rythme du défilement,
 * puis revient sur sa branche. Tout l’état principal est une fonction pure de la position de défilement.
 */
export class Stage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 220);
  private readonly gold: GoldFactory;
  private readonly kit: Kit;
  private readonly post: Post;
  private readonly backdrop = new Backdrop();
  private readonly sign: SignSet;
  private readonly olive: THREE.Group;
  private readonly lamp = new THREE.PointLight(0xffdca0, 26, 30, 1.6);
  private readonly dust: Dust;
  private readonly flakes: Flakes;
  private readonly random = seeded(1912);
  private readonly sets: (StageSet | null)[] = ACTS.map(() => null);

  private layout: Layout | null = null;
  private width = 1;
  private height = 1;
  private viewport = 1;
  private aspect = 1;
  private portrait = 0;
  private pixelRatio: number;

  private raf = 0;
  private last = 0;
  private time = 0;
  private scroll = 0;
  private velocity = 0;
  private fall = 0;
  private introStart = -1;
  private disposed = false;
  private pointerTarget = new THREE.Vector2();
  private pointer = { x: 0, y: 0 };
  private pointerWeight = 0;
  private guests = 2;
  private landed = false;
  private oliveY = 10;
  private slow = { frames: 0, total: 0, warmup: 90 };

  private readonly shotA = newShot();
  private readonly shotB = newShot();
  private readonly oliveA = newOlivePose();
  private readonly oliveB = newOlivePose();
  private readonly socket = new THREE.Vector3();
  private readonly socketScale = new THREE.Vector3();
  private readonly quatA = new THREE.Quaternion();
  private readonly quatB = new THREE.Quaternion();
  private readonly vector = new THREE.Vector3();
  private readonly frame: Frame = { time: 0, dt: 0, pointer: this.pointer, velocity: 0, aspect: 1 };

  constructor(private readonly canvas: HTMLCanvasElement, private readonly options: StageOptions) {
    const { light } = options;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, light ? 1.75 : 2);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.scene.environment = createEnvironment(this.renderer);
    this.gold = new GoldFactory(bakeFoil(this.renderer));
    this.kit = { renderer: this.renderer, gold: this.gold, light };
    this.post = new Post(this.renderer, 4, light ? 4 : 5);

    this.sign = new SignSet(this.kit);
    this.sign.guests.onLand = (at) => this.flakes.burst(at, this.time, 7, 0.55);
    this.olive = createOlive(this.gold.make({ roughness: 0.28, relief: 0.4 }), this.gold.matte(0x05060c)).group;
    this.olive.visible = false;
    this.dust = new Dust(light ? 130 : 300, this.random);
    this.flakes = new Flakes(this.kit, light ? 110 : 260, this.random);
    this.scene.add(this.backdrop.mesh, this.sign.group, this.olive, this.lamp, this.dust.mesh, this.flakes.mesh);

    canvas.addEventListener("webglcontextlost", this.onLost);
  }

  private readonly onLost = (event: Event) => {
    event.preventDefault();
    this.stop();
    this.options.onFail?.();
  };

  /** Prépare l’enseigne, lance la dorure, puis construit les décors suivants pendant les temps morts. */
  async start() {
    this.resize();
    this.scroll = window.scrollY;
    await this.renderer.compileAsync(this.scene, this.camera);
    if (this.disposed) return;
    this.last = performance.now();
    this.render(1 / 60);
    const skipIntro = this.layout !== null && this.scroll > this.viewport * 0.6;
    this.introStart = skipIntro ? -INTRO : this.time + 0.35;
    if (!skipIntro) this.gatherFlakes();
    this.options.onReady?.();
    this.loop(performance.now());
    for (let i = 0; i < ACTS.length; i++) await this.build(i);
  }

  private async build(i: number) {
    const create = await ACTS[i].load();
    await new Promise<void>((resolve) => ("requestIdleCallback" in window ? requestIdleCallback(() => resolve(), { timeout: 500 }) : setTimeout(resolve, 60)));
    if (this.disposed) return;
    const set = create(this.kit);
    set.group.position.y = -STEP * (i + 1);
    set.group.visible = false;
    this.scene.add(set.group);
    this.frame.aspect = this.aspect;
    set.update(0.5, this.frame);
    set.group.visible = true;
    set.group.updateMatrixWorld(true);
    await this.renderer.compileAsync(set.group, this.camera, this.scene);
    if (this.disposed) return set.dispose();
    set.group.visible = false;
    this.sets[i] = set;
  }

  /** Les feuilles d’or arrivent sur l’enseigne en même temps que le front de dorure. */
  private gatherFlakes() {
    const count = this.options.light ? 110 : 260;
    const points = scatter(this.sign.surfaces, count, this.random).filter((p) => p.z > -0.05);
    const arrival = (x: number) => {
      // même relation que dans le shader de dorure : à quel instant le front passe-t-il en x ?
      const g = (((x + 5) / 10) * 0.92 + 0.45) / 1.67;
      let lo = 0, hi = 1;
      for (let k = 0; k < 14; k++) {
        const mid = (lo + hi) / 2;
        if (Stage.introEase(mid) < g) lo = mid;
        else hi = mid;
      }
      return 0.35 + lo * INTRO;
    };
    this.flakes.gather(points, arrival, this.time);
  }

  private static introEase(t: number) {
    return t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
  }

  setLayout(layout: Layout) {
    this.layout = layout;
  }

  setPointer(x: number, y: number) {
    this.pointerTarget.set(x, y);
    this.pointerWeight = 1;
  }

  setGuests(count: number) {
    this.guests = count;
  }

  /** L’olive est-elle sous ce point de l’écran ? (en pixels) */
  hits(x: number, y: number) {
    if (this.covered(this.scroll)) return false;
    const olive = this.olive.visible ? this.olive : this.sign.olive;
    olive.getWorldPosition(this.vector);
    const distance = this.vector.distanceTo(this.camera.position);
    const radius = ((olive.getWorldScale(this.socketScale).x * 0.42) / (SPAN * distance)) * this.height;
    this.vector.project(this.camera);
    const dx = (this.vector.x * 0.5 + 0.5) * this.width - x;
    const dy = (0.5 - this.vector.y * 0.5) * this.height - y;
    return Math.hypot(dx, dy) < Math.max(radius * 1.5, 24);
  }

  /** Une goutte dans l’huile noire, là où l’on clique. */
  ripple(x: number, y: number) {
    if (this.scroll > this.viewport * 0.5) return;
    const from = this.camera.position;
    this.vector.set((x / this.width) * 2 - 1, 1 - (y / this.height) * 2, 0.5).unproject(this.camera).sub(from);
    const t = (FLOOR_Y - from.y) / this.vector.y;
    if (t > 0) this.sign.drop(from.x + this.vector.x * t, from.z + this.vector.z * t, this.time, 0.6);
  }

  /** Le mot de l’enseigne à l’écran, en pixels : sa largeur, et la hauteur du sol à l’ouverture et au final. */
  wordOnScreen() {
    const project = (index: number, shot: Shot) => {
      this.shot(index, 0, shot);
      const { camera } = this;
      camera.position.copy(shot.position);
      camera.up.set(0, 1, 0);
      camera.lookAt(shot.target);
      camera.setViewOffset(this.width, this.height, -shot.shiftX * this.width, -shot.shiftY * this.height, this.width, this.height);
      camera.updateMatrixWorld();
      const left = this.vector.set(-5, 0, 0.1).project(camera).x;
      const right = this.vector.set(5, 0, 0.1).project(camera);
      return { width: ((right.x - left) / 2) * this.width, ground: (0.5 - right.y / 2) * this.height };
    };
    const open = project(0, this.shotA);
    return { ...open, groundEnd: project(7, this.shotA).ground };
  }

  resize() {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.viewport = window.innerHeight;
    const same = width === this.width && height === this.height && this.renderer.getPixelRatio() === this.pixelRatio;
    if (same) return;
    this.width = width;
    this.height = height;
    this.aspect = width / height;
    this.camera.aspect = this.aspect;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post.resize(size.x, size.y);
    this.portrait = this.sign.layout(this.aspect);
    // l’olive bouge avec le pendule : on garde sa place au repos
    this.sign.group.updateMatrixWorld(true);
    this.sign.olive.getWorldPosition(this.socket);
    this.sign.olive.getWorldScale(this.socketScale);
  }

  // --- déroulé -------------------------------------------------------------------------------------------------

  private covered(s: number) {
    const l = this.layout;
    return !!l && s >= l.carte.top && s <= l.reserver.top - this.viewport;
  }

  /** Bornes de l’acte i en pixels de défilement. */
  private bounds(i: number): [number, number] {
    const l = this.layout!;
    const start = l[ACTS[i].name].top - this.viewport / 2;
    const end = i + 1 < ACTS.length ? l[ACTS[i + 1].name].top - this.viewport / 2 : l.carte.top;
    return [start, end];
  }

  private progress(i: number, s: number) {
    const [start, end] = this.bounds(i);
    return clamp((s - start) / Math.max(end - start, 1), 0, 1);
  }

  /** Cadre la zone (cx, cy) de l’enseigne sur `width` unités de large. */
  private frameSign(out: Shot, cx: number, cy: number, width: number, minHeight: number, yaw: number, lift: number, shiftX: number, shiftY: number) {
    const d = Math.max(width / (SPAN * this.aspect), minHeight / SPAN);
    out.target.set(cx, cy, 0);
    out.position.set(cx + Math.sin(yaw) * d, cy + lift, Math.cos(yaw) * d);
    out.shiftX = shiftX;
    out.shiftY = shiftY;
  }

  /** Cadrages : 0 enseigne, 1–4 décors, 5 branche (réserver), 6 olive (venir), 7 enseigne entière. */
  private shot(i: number, s: number, out: Shot) {
    const k = this.portrait;
    if (i >= 1 && i <= 4) {
      const act = ACTS[i - 1];
      const set = this.sets[i - 1];
      if (set) set.camera(this.progress(i - 1, s), out);
      else {
        out.position.set(0, 2.5, 13);
        out.target.set(0, 0, 0);
      }
      const back = Math.max(1, 1 / (this.aspect * 1.12));
      out.position.sub(out.target).multiplyScalar(back).add(out.target);
      out.position.y -= STEP * i;
      out.target.y -= STEP * i;
      const tall = this.aspect < 1;
      out.shiftX = tall ? 0 : act.side;
      out.shiftY = tall ? -0.18 : 0;
    } else if (i === 5) {
      this.frameSign(out, lerp(0.36, -0.1, k), lerp(2.95, 5.6, k), lerp(10.2, 10.8, k), 5.4, lerp(-0.34, -0.12, k), lerp(-0.7, 0.6, k), lerp(0.22, 0, k), lerp(0.02, -0.235, k));
    } else if (i === 6) {
      this.frameSign(out, lerp(0.5, -0.4, k), lerp(2.5, 5.2, k), lerp(8.7, 8.2, k), 3.8, lerp(0.42, 0.24, k), lerp(-0.5, 0.4, k), lerp(-0.36, 0, k), lerp(0.05, -0.26, k));
    } else {
      this.frameSign(out, 0, lerp(1.72, 2.9, k), lerp(11.7, 10.9, k), 6, 0, lerp(0.38, 1.8, k), 0, i === 7 ? lerp(-0.045, -0.03, k) : lerp(0, 0.026, k));
    }
  }

  /** Entre quels cadrages est-on, et à quelle fraction du trajet ? */
  private locate(s: number): [from: number, to: number, u: number] {
    const l = this.layout!;
    const v = this.viewport;
    if (s < l.carte.top) {
      let leave = v * 0.1;
      for (let i = 0; i < ACTS.length; i++) {
        const [start, end] = this.bounds(i);
        const enter = lerp(start, end, 0.2);
        if (s < enter) return s <= leave ? [i, i, 0] : [i, i + 1, (s - leave) / (enter - leave)];
        leave = lerp(start, end, 0.8);
      }
      return [ACTS.length, ACTS.length, 0];
    }
    const end = l.fin.top + l.fin.height - v;
    const legs: [number, number, number][] = [
      [5, l.reserver.top + l.reserver.height - v, l.venir.top],
      [6, Math.max(l.venir.top + l.venir.height - v, l.venir.top + 1), end],
    ];
    for (const [i, leave, enter] of legs) {
      if (s <= leave) return [i, i, 0];
      if (s < enter) return [i, i + 1, (s - leave) / Math.max(enter - leave, 1)];
    }
    return [7, 7, 0];
  }

  /** L’olive quitte la branche, traverse l’huile noire et file vers le premier décor. */
  private oliveFromSign(p: number, out: OlivePose) {
    const t = clamp((p - 0.03) / 0.97, 0, 1);
    const drop = t ** 1.7;
    const toY = -STEP + 7;
    out.position.set(lerp(this.socket.x, 0, smoothstep(t, 0.3, 1)), lerp(this.socket.y, toY, drop), lerp(this.socket.z, 1.7, smoothstep(t, 0, 0.24)));
    out.position.z = lerp(out.position.z, 0, smoothstep(t, 0.55, 1));
    out.rotation.set(-t * 6.2, t * 2, t * 3.4);
    out.scale = lerp(this.socketScale.x, 1, smoothstep(t, 0.15, 0.7));
  }

  /** Au final, elle retombe du ciel sur la branche. Renvoie sa progression : 1 = posée. */
  private oliveHome(s: number, out: OlivePose) {
    const { top } = this.layout!.reserver;
    const f = clamp((s - (top - this.viewport * 0.8)) / (this.viewport * 0.72), 0, 1);
    const rise = lerp(6.5, 17, this.portrait) * (1 - f * f);
    out.position.set(this.socket.x + (1 - f) * 0.5, this.socket.y + rise, this.socket.z + (1 - f) * 0.7);
    out.rotation.set((1 - f) * 5, (1 - f) * 3, (1 - f) * -4);
    out.scale = this.socketScale.x;
    return f;
  }

  private blendOlive(a: OlivePose, b: OlivePose, t: number) {
    const { olive } = this;
    olive.position.lerpVectors(a.position, b.position, t);
    olive.quaternion.slerpQuaternions(this.quatA.setFromEuler(a.rotation), this.quatB.setFromEuler(b.rotation), t);
    olive.scale.setScalar(lerp(a.scale, b.scale, t));
  }

  /** Place l’olive pour la position de défilement `s`. */
  private updateOlive(s: number) {
    const l = this.layout!;
    const { sign, olive } = this;
    let attached = false;

    if (s >= l.carte.top) {
      const f = this.oliveHome(s, this.oliveA);
      attached = f >= 1;
      this.blendOlive(this.oliveA, this.oliveA, 0);
      if (attached && !this.landed) {
        sign.nudge(4.5);
        this.flakes.burst(this.socket, this.time, 26, 0.9);
      }
      this.landed = attached;
    } else {
      this.landed = false;
      const [first] = this.bounds(0);
      const heroP = clamp(s / Math.max(first, 1), 0, 1);
      attached = heroP <= 0.03;
      // quel tronçon ? on fond la pose d’un acte à l’autre autour de la frontière
      let i = -1;
      while (i + 1 < ACTS.length && s >= this.bounds(i + 1)[0]) i++;
      const pose = (act: number, out: OlivePose) => {
        if (act < 0) return this.oliveFromSign(heroP, out);
        const p = this.progress(act, s);
        const set = this.sets[act];
        if (set) set.olive(p, out);
        else {
          out.position.set(0, 7 - p * 14, 0);
          out.rotation.set(p * 6, 0, p * 3);
          out.scale = 1;
        }
        out.position.y -= STEP * (act + 1);
      };
      const start = i < 0 ? 0 : this.bounds(i)[0];
      const end = i < 0 ? first : this.bounds(i)[1];
      const zone = (end - start) * 0.07;
      pose(i, this.oliveA);
      if (i + 1 < ACTS.length && s > end - zone) {
        pose(i + 1, this.oliveB);
        this.blendOlive(this.oliveA, this.oliveB, smoothstep(s, end - zone, end + zone));
      } else if (i >= 0 && s < start + zone) {
        pose(i - 1, this.oliveB);
        this.blendOlive(this.oliveB, this.oliveA, smoothstep(s, start - zone, start + zone));
      } else this.blendOlive(this.oliveA, this.oliveA, 0);

      // elle crève la surface : des ronds dans l’huile, un éclat d’or
      const y = olive.position.y;
      if (!attached && i < 0 && (this.oliveY - FLOOR_Y) * (y - FLOOR_Y) < 0) {
        sign.drop(olive.position.x, olive.position.z, this.time, 1);
        this.vector.set(olive.position.x, FLOOR_Y + 0.05, olive.position.z);
        this.flakes.burst(this.vector, this.time, 18, 0.8);
      }
      this.oliveY = y;
    }
    sign.olive.visible = attached;
    olive.visible = !attached;
  }

  private readonly loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const raw = (now - this.last) / 1000;
    this.last = now;
    if (document.hidden) return;
    this.render(clamp(raw, 1 / 240, 1 / 20));
    this.watch(raw);
  };

  /** Si l’appareil peine, on rend moins de pixels ; on ne remonte jamais. */
  private watch(raw: number) {
    const w = this.slow;
    if (w.warmup > 0) {
      w.warmup--;
      return;
    }
    if (raw > 0.25) return;
    w.total += raw;
    if (++w.frames < 50) return;
    const mean = w.total / w.frames;
    w.frames = w.total = 0;
    if (mean > 1 / 42 && this.pixelRatio > 0.8) {
      this.pixelRatio = Math.max(0.8, this.pixelRatio * 0.84);
      w.warmup = 20;
      this.resize();
    }
  }

  private render(dt: number) {
    const { frame, layout } = this;
    this.time += dt;
    const target = window.scrollY;
    // reprise directe après un saut (ancre, rechargement), sinon on lisse
    const before = this.scroll;
    this.scroll = Math.abs(target - before) > this.viewport * 4 ? target : damp(before, target, 16, dt);
    this.velocity = damp(this.velocity, clamp((this.scroll - before) / dt / this.viewport, -6, 6), 9, dt);
    if (!layout || this.covered(this.scroll)) return;

    const s = this.scroll;
    const finale = s >= layout.carte.top;

    // le regard : pointeur, ou lente dérive quand il n’y en a pas
    const drift = 1 - this.pointerWeight * 0.8;
    this.pointer.x = damp(this.pointer.x, this.pointerTarget.x + Math.sin(this.time * 0.31) * 0.42 * drift, 3.2, dt);
    this.pointer.y = damp(this.pointer.y, this.pointerTarget.y + Math.sin(this.time * 0.23 + 1) * 0.3 * drift, 3.2, dt);
    frame.time = this.time;
    frame.dt = dt;
    frame.velocity = this.velocity;
    frame.aspect = this.aspect;

    const [from, to, u] = this.locate(s);
    const w = smootherstep(u, 0, 1);

    // enseigne
    const { sign } = this;
    const intro = this.introStart < 0 && this.introStart > -INTRO ? 0 : Stage.introEase(clamp((this.time - this.introStart) / INTRO, 0, 1));
    sign.group.visible = finale || from === 0;
    sign.gild.value = finale ? 1 : intro;
    sign.gildWord.value = finale ? (to === 7 ? (from === 7 ? 1 : smoothstep(u, 0.12, 0.92)) : 0) : intro;
    sign.guests.group.visible = finale;
    if (sign.group.visible) sign.update(frame);

    // décors
    this.sets.forEach((set, i) => {
      if (!set) return;
      set.group.visible = !finale && (from === i + 1 || to === i + 1);
      if (set.group.visible) set.update(this.progress(i, s), frame);
    });

    this.updateOlive(s);
    sign.guests.set(finale && this.landed && !(to === 7 && u > 0.25) && from !== 7 ? this.guests : 1);

    // caméra
    const { camera, shotA: a, shotB: b } = this;
    this.shot(from, s, a);
    if (to !== from) {
      this.shot(to, s, b);
      a.position.lerp(b.position, w);
      a.target.lerp(b.target, w);
      // pendant la chute, le regard accompagne l’olive
      if (!finale) {
        const follow = Math.sin(Math.PI * clamp(u, 0, 1)) * 0.5;
        const shift = (this.olive.position.y - a.target.y) * follow;
        a.target.y += shift;
        a.position.y += shift;
      }
      a.shiftX = lerp(a.shiftX, b.shiftX, w);
      a.shiftY = lerp(a.shiftY, b.shiftY, w);
    }
    const near = clamp(a.position.distanceTo(a.target) / 13, 0.6, 2.2);
    const previousY = camera.position.y;
    camera.position.copy(a.position);
    camera.position.x += this.pointer.x * 0.55 * near + Math.sin(this.time * 0.37) * 0.05;
    camera.position.y += this.pointer.y * 0.3 * near + Math.sin(this.time * 0.29 + 2) * 0.04;
    camera.up.set(Math.sin(Math.PI * clamp(u, 0, 1)) * (from % 2 ? -0.045 : 0.045) * (finale ? 0 : 1), 1, 0);
    camera.lookAt(a.target);
    camera.setViewOffset(this.width, this.height, -a.shiftX * this.width, -a.shiftY * this.height, this.width, this.height);
    camera.updateMatrixWorld();
    this.fall = damp(this.fall, clamp((camera.position.y - previousY) / dt, -60, 60), 10, dt);
    sign.underside(camera.position.y < FLOOR_Y);

    if (s < this.viewport * 1.4) this.options.onGround?.((0.5 - this.vector.set(0, 0, 0.1).project(camera).y / 2) * this.height);
    else if (before < this.viewport * 1.4) this.options.onGround?.(null);

    // lumière
    this.lamp.position.set(a.target.x * 0.3 + this.pointer.x * 5, a.target.y + (sign.group.visible ? 1 : 3) + this.pointer.y * 3, 4.8);
    this.scene.environmentRotation.set(this.pointer.y * 0.25, this.pointer.x * 0.5, 0);

    const ambience = (i: number) => (i >= 1 && i <= 4 ? this.sets[i - 1]?.ambience : undefined) ?? NIGHT;
    const center = { x: a.shiftX * 2, y: -a.shiftY * 2 };
    this.post.exposure = this.backdrop.blend(ambience(from), ambience(to), w, center, this.aspect);

    // voile derrière le texte : en bas sur téléphone ; sur grand écran, derrière la définition et les horaires
    const tall = this.aspect < 1;
    const veil = (i: number) => (tall ? (i >= 1 && i <= 5 ? 0.86 : 0) : i === 1 ? 0.78 : i === 6 ? 0.9 : 0);
    this.post.shadeAmount = lerp(veil(from), veil(to), w);
    if (tall) this.post.shade.set(0.5, 0.12, 1.25, 0.46);
    else if (finale) this.post.shade.set(0.78, 0.22, 0.42, 0.6);
    else this.post.shade.set(0.26, 0.5, 0.36, 0.44);

    const amount = (i: number) => (i >= 1 && i <= 4 ? ACTS[i - 1].dust : 0.45);
    this.dust.update(camera.position, this.time, this.fall, SPAN / (this.height * this.pixelRatio), lerp(amount(from), amount(to), w) * (finale ? 1 : clamp(intro * 1.5, 0, 1)));
    this.flakes.update(this.time);

    this.post.render(this.scene, camera, this.time);
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.sets.forEach((set) => set?.dispose());
    this.sign.dispose();
    this.dust.dispose();
    this.flakes.dispose();
    this.backdrop.dispose();
    this.post.dispose();
    this.gold.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
