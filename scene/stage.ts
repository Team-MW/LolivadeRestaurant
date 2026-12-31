import * as THREE from "three";
import { Backdrop } from "./backdrop";
import { Dust } from "./dust";
import { createEnvironment } from "./environment";
import { Flakes, scatter } from "./flakes";
import { bakeFoil } from "./foil";
import { createOlive } from "./geometry";
import { GoldFactory } from "./gold";
import { nextFrame, Pace, TOO_SLOW } from "./pace";
import { Post } from "./post";
import { seeded } from "./random";
import { createGrilladesSet } from "./sets/grillades";
import { createOlivadeSet } from "./sets/olivade";
import { createPatesSet } from "./sets/pates";
import { createPizzaSet } from "./sets/pizza";
import { FLOOR_Y, SignSet } from "./sets/sign";
import type { Ambience, CameraPose, Frame, Kit, OlivePose, StageSet } from "./types";

const { clamp, lerp, smoothstep, smootherstep, damp } = THREE.MathUtils;

const FOV = 28;
/** Hauteur visible à un mètre de distance, pour ce champ. */
const SPAN = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
/** Distance verticale entre deux décors. */
const STEP = 16;
/** Durée de la dorure à l’ouverture, en secondes. */
const INTRO = 2.1;
/** Au-delà de ce nombre de pixels, l’œil ne voit plus la différence, la carte graphique si. */
const MAX_PIXELS = 3.2e6;

export const SECTIONS = ["accueil", "olivade", "pizza", "grillades", "pates", "carte", "reserver", "venir", "fin"] as const;
export type SectionName = (typeof SECTIONS)[number];
/** Où sont les sections dans la page, en pixels ; `text` : où commence le texte dans son panneau, en part de l’écran. */
export type Layout = Record<SectionName, { top: number; height: number; text: number }>;

/**
 * Les décors traversés par l’olive, dans l’ordre de la page. `side` : où se place le sujet, à l’opposé du texte.
 * `text` : jusqu’où le texte peut monter sur un écran en hauteur sans gêner le sujet.
 */
const ACTS = [
  { name: "olivade", side: 0, text: 0.44, dust: 0.7, create: createOlivadeSet },
  { name: "pizza", side: 0.2, text: 0.59, dust: 0.6, create: createPizzaSet },
  { name: "grillades", side: -0.2, text: 0.59, dust: 0.3, create: createGrilladesSet },
  { name: "pates", side: 0.2, text: 0.63, dust: 0.6, create: createPatesSet },
] as const satisfies readonly { name: SectionName; side: number; text: number; dust: number; create: (kit: Kit) => StageSet }[];
/** La même limite, pour la branche au-dessus de « Réserver ». */
const RESERVER_TEXT = 0.5;

const NIGHT: Ambience = {
  top: new THREE.Color(0, 0, 0),
  bottom: new THREE.Color(0, 0, 0),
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
  onFail?: () => void;
  /** L’olive vient de se poser sur sa branche, à l’ouverture. */
  onLanding?: () => void;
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
  private pixelRatio = 1;
  /** Part des pixels de l’écran réellement dessinés. */
  private finesse = 1;
  private readonly pace: Pace;

  private raf = 0;
  private last = 0;
  private time = 0;
  private scroll = 0;
  private velocity = 0;
  private fall = 0;
  private introStart = -1;
  /** À l’ouverture, l’olive tombe du ciel : instant où elle se pose sur sa branche, et durée de sa chute. */
  private landing = -1;
  private falling = 1;
  /** Position imposée pendant la répétition, à la place du défilement. */
  private played: number | null = null;
  private disposed = false;
  private pointerTarget = new THREE.Vector2();
  private pointer = { x: 0, y: 0 };
  private pointerWeight = 0;
  private guests = 2;
  private landed = false;
  private oliveY = 10;
  private readonly pixel = new Uint8Array(4);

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
    this.scene.environment = createEnvironment(this.renderer);
    this.gold = new GoldFactory(bakeFoil(this.renderer));
    this.kit = { renderer: this.renderer, gold: this.gold, light };
    // sur un écran fin, inutile de lisser autant les bords
    this.pace = new Pace(light || window.devicePixelRatio >= 1.5 ? 1 : 0, (scroll) => this.measure(scroll), () => this.refine());
    this.post = new Post(this.renderer, this.pace.quality.samples, light ? 4 : 5);

    this.sign = new SignSet(this.kit);
    this.sign.guests.onLand = (at) => this.flakes.burst(at, this.time, 7, 0.55);
    this.olive = createOlive(this.gold.make({ roughness: 0.28, relief: 0.4 }), this.gold.matte(0x060606)).group;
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

  /**
   * Prépare tout avant l’ouverture : matières, décors, puis une répétition à blanc de chaque tableau.
   * Rien ne se compile ni ne se charge plus pendant le défilement. `onProgress` va de 0 à 1.
   * Répond `false` si l’appareil est trop lent, de très loin.
   */
  async prepare(onProgress: (part: number) => void): Promise<boolean> {
    const steps = ACTS.length + 3;
    let done = 0;
    this.resize();
    const compiling = [this.compile(this.scene)];
    onProgress(++done / steps);
    for (let i = 0; i < ACTS.length; i++) {
      await nextFrame();
      if (this.disposed) return false;
      const set = ACTS[i].create(this.kit);
      set.group.position.y = -STEP * (i + 1);
      this.scene.add(set.group);
      this.frame.aspect = this.aspect;
      set.update(0.5, this.frame);
      set.group.updateMatrixWorld(true);
      compiling.push(this.compile(set.group));
      set.group.visible = false;
      this.sets[i] = set;
      onProgress(++done / steps);
    }
    await Promise.all(compiling);
    onProgress(++done / steps);
    const able = await this.rehearse();
    onProgress(1);
    return able;
  }

  /** Compile les matières pour la cible où elles seront dessinées : pour l’écran, three.js en ferait d’autres, inutiles. */
  private compile(object: THREE.Object3D) {
    this.renderer.setRenderTarget(this.post.target);
    const compiled = this.renderer.compileAsync(object, this.camera, this.scene);
    this.renderer.setRenderTarget(null);
    return compiled;
  }

  /** Joue une image de chaque tableau et de chaque passage derrière le rideau : textures et volumes partent sur la carte graphique. */
  private async rehearse() {
    const l = this.layout;
    if (!l) return false;
    const v = this.viewport;
    const stops = [0, v * 0.5];
    ACTS.forEach((_, i) => {
      const [start, end] = this.bounds(i);
      stops.push(start, lerp(start, end, 0.5), lerp(start, end, 0.9));
    });
    stops.push(l.reserver.top + l.reserver.height - v, l.venir.top, l.fin.top);
    this.refine(0.4);
    // la première image charge tout, les suivantes disent à qui l’on a affaire
    this.draw(0, 1);
    if (Math.min(this.draw(0, 1), this.draw(0, 1), this.draw(0, 1)) > TOO_SLOW * 4) return false;
    for (const stop of stops) {
      await nextFrame();
      if (this.disposed) return false;
      this.play(stop);
    }
    this.refine();
    return true;
  }

  /** Se règle sur l’appareil, en jouant les tableaux les plus chargés. Répond `false` s’il ne peut pas suivre. */
  async tune() {
    if (!this.layout) return true;
    const able = await this.pace.tune([0, lerp(...this.bounds(1), 0.5), lerp(...this.bounds(2), 0.5)]);
    this.rest();
    return able;
  }

  /** Dessine l’image d’une position donnée, sans attendre que la page y soit. */
  private play(s: number, dt = 1 / 60) {
    this.played = s;
    this.render(dt);
    this.played = null;
  }

  /** Dessine `count` images d’affilée, jusqu’au bout, et renvoie la durée de chacune en millisecondes. */
  private draw(s: number, count: number) {
    if (this.disposed) return 0;
    const gl = this.renderer.getContext();
    const start = performance.now();
    for (let i = 0; i < count; i++) this.play(s, 1e-4);
    // lire un pixel oblige la carte graphique à finir ce qu’elle a en attente
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.pixel);
    return (performance.now() - start) / count;
  }

  /**
   * Durée réelle d’une image. On garde la meilleure de plusieurs séries : une carte graphique au repos tourne
   * au ralenti et met un moment à se réveiller.
   */
  private measure(s: number) {
    const start = performance.now();
    let best = Infinity;
    do best = Math.min(best, this.draw(s, 3));
    while (performance.now() - start < 45);
    return best;
  }

  /** Applique la qualité retenue pour cet appareil, ou juste une finesse donnée. */
  private refine(finesse = this.pace.quality.finesse) {
    this.post.samples = this.pace.quality.samples;
    this.finesse = finesse;
    this.resize();
  }

  /** Efface les traces de la répétition. */
  private rest() {
    this.landed = false;
    this.oliveY = 10;
    this.fall = this.velocity = 0;
    this.flakes.clear();
    this.sign.rest();
    this.scroll = window.scrollY;
  }

  /**
   * Lève le rideau. L’olive tombe sur sa branche en `delay` secondes, et la dorure part de là ;
   * sans `delay`, l’enseigne est déjà dorée.
   */
  open(delay?: number) {
    this.scroll = window.scrollY;
    if (delay === undefined) this.introStart = -INTRO;
    else {
      this.introStart = this.landing = this.time + delay;
      this.falling = delay;
      this.gatherFlakes(delay);
    }
    this.last = performance.now();
    this.loop(this.last);
  }

  /** Les feuilles d’or arrivent sur l’enseigne en même temps que le front de dorure. */
  private gatherFlakes(delay: number) {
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
      return delay + lo * INTRO;
    };
    this.flakes.gather(points, arrival, this.time);
  }

  private static introEase(t: number) {
    return t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
  }

  /** La dorure de l’ouverture : sa durée en secondes, et la part du mot déjà dorée à l’instant `t` (0 à 1). */
  static readonly gilding = {
    duration: INTRO,
    front: (t: number) => clamp((Stage.introEase(t) * 1.67 - 0.45) / 0.92, 0, 1),
  };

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

  /** Place la caméra sur un cadrage au repos. */
  private aim(index: number) {
    const { camera, shotA: shot } = this;
    this.shot(index, 0, shot);
    camera.position.copy(shot.position);
    camera.up.set(0, 1, 0);
    camera.lookAt(shot.target);
    camera.setViewOffset(this.width, this.height, -shot.shiftX * this.width, -shot.shiftY * this.height, this.width, this.height);
    camera.updateMatrixWorld();
    return camera;
  }

  /** Le mot de l’enseigne à l’écran, en pixels : sa largeur, et la hauteur du sol à l’ouverture et au final. `portrait` : de 0 à 1, à quel point la branche est redressée. */
  wordOnScreen() {
    const project = (index: number) => {
      const camera = this.aim(index);
      const left = this.vector.set(-5, 0, 0.1).project(camera).x;
      const right = this.vector.set(5, 0, 0.1).project(camera);
      return { width: ((right.x - left) / 2) * this.width, ground: (0.5 - right.y / 2) * this.height };
    };
    const open = project(0);
    return { ...open, groundEnd: project(7).ground, portrait: this.portrait };
  }

  resize() {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.viewport = window.innerHeight;
    const finest = Math.min(window.devicePixelRatio || 1, this.options.light ? 1.75 : 2, Math.sqrt(MAX_PIXELS / (width * height)));
    const pixelRatio = Math.max(Math.min(finest, 0.6), finest * this.finesse);
    if (width === this.width && height === this.height && pixelRatio === this.pixelRatio) return;
    this.width = width;
    this.height = height;
    this.pixelRatio = pixelRatio;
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

  /** La page est immobile, sur l’un des tableaux les plus chargés : le moment de juger ce que l’appareil sait faire. */
  private resting() {
    if (Math.abs(this.velocity) > 0.02) return false;
    const [from, to] = this.locate(this.scroll);
    return from === to && (from === 0 || from === 2 || from === 3);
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

  /** De combien le texte d’une section est remonté, en hauteurs d’écran : négatif tant qu’il arrive, 0 quand il tient en place. */
  private rise(name: SectionName, s: number) {
    const { [name]: { top, height }, fin } = this.layout!;
    // un panneau de texte a la hauteur de la dernière section : tout l’écran, barres du navigateur déduites
    return (Math.min(0, s - top) + Math.max(0, s - (top + height - fin.height))) / this.viewport;
  }

  /** Écran en hauteur : le sujet est au-dessus du texte, et non à côté. */
  private get tall() {
    return this.aspect <= 1;
  }

  /** Sur un petit écran, le texte monte plus haut que `limit` : de combien prend-il la place du sujet ? */
  private squeeze(name: SectionName, limit: number) {
    return this.layout && this.tall ? Math.max(0, limit - Math.max(this.layout[name].text, 0.2)) : 0;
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
      // on recule quand la largeur manque : le sujet garde sa place à côté (ou au-dessus) du texte
      const { tall } = this;
      const squeeze = this.squeeze(act.name, act.text);
      const back = (Math.max(1, tall ? 1 / (this.aspect * 1.12) : 1.6 / this.aspect) * act.text) / (act.text - squeeze);
      out.position.sub(out.target).multiplyScalar(back).add(out.target);
      out.position.y -= STEP * i;
      out.target.y -= STEP * i;
      out.shiftX = tall ? 0 : act.side;
      out.shiftY = tall ? -0.18 - squeeze / 2 : 0;
      // après le dernier décor, aucune chute : sur téléphone, il part avec la page, sans quoi le texte lui passerait dessus
      if (tall && i === ACTS.length && this.layout) out.shiftY -= Math.max(0, this.rise(act.name, s));
    } else if (i === 5) {
      const squeeze = this.squeeze("reserver", RESERVER_TEXT);
      const back = RESERVER_TEXT / (RESERVER_TEXT - squeeze);
      this.frameSign(out, lerp(0.36, -0.1, k), lerp(2.95, 5.6, k), lerp(10.2, 10.8, k) * back, lerp(5.4, 21.5, k) * back, lerp(-0.34, -0.12, k), lerp(-0.7, 0.6, k), lerp(0.22, 0, k), lerp(0.02, -0.235, k) - squeeze / 2);
    } else if (i === 6) {
      this.frameSign(out, lerp(0.5, -0.4, k), lerp(2.5, 5.2, k), lerp(8.7, 8.2, k), lerp(3.8, 16, k), lerp(0.42, 0.24, k), lerp(-0.5, 0.4, k), lerp(-0.36, 0, k), lerp(0.05, -0.26, k));
    } else {
      this.frameSign(out, 0, lerp(1.72, 2.9, k), lerp(11.7, 10.9, k), 7.3, 0, lerp(0.38, 1.8, k), 0, i === 7 ? lerp(-0.045, -0.03, k) : lerp(0, 0.026, k));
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
    this.oliveFalling(f, out);
    return f;
  }

  /** L’olive au-dessus de sa branche : 0 = hors de l’écran, 1 = posée. */
  private oliveFalling(f: number, out: OlivePose) {
    const rise = lerp(6.5, 17, this.portrait) * (1 - f * f);
    out.position.set(this.socket.x + (1 - f) * 0.5, this.socket.y + rise, this.socket.z + (1 - f) * 0.7);
    out.rotation.set((1 - f) * 5, (1 - f) * 3, (1 - f) * -4);
    out.scale = this.socketScale.x;
  }

  private blendOlive(a: OlivePose, b: OlivePose, t: number) {
    const { olive } = this;
    olive.position.lerpVectors(a.position, b.position, t);
    olive.quaternion.slerpQuaternions(this.quatA.setFromEuler(a.rotation), this.quatB.setFromEuler(b.rotation), t);
    olive.scale.setScalar(lerp(a.scale, b.scale, t));
  }

  /** Place l’olive pour la position de défilement `s`. `aside` : écart du décor `leaving` qu’elle est en train de quitter. */
  private updateOlive(s: number, leaving: number, aside: number) {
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
        if (act === leaving) out.position.x += aside;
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
    if (this.landing >= 0 && this.time >= this.landing) {
      this.landing = -1;
      if (attached) {
        sign.nudge(-4.5);
        this.flakes.burst(this.socket, this.time, 22, 0.9);
      }
      this.options.onLanding?.();
    }
    const opening = attached && this.landing >= 0;
    if (opening) {
      this.oliveFalling(clamp(1 - (this.landing - this.time) / this.falling, 0, 1), this.oliveA);
      this.blendOlive(this.oliveA, this.oliveA, 0);
    }
    sign.olive.visible = attached && !opening;
    olive.visible = !sign.olive.visible;
  }

  /** En hauteur, le mot encore noir passe derrière « Venir », et sur un petit écran derrière « Réserver » : 1 = il doit s’effacer. */
  private behindTitle(from: number, to: number, u: number) {
    if (from > 5) return 1;
    return Math.max(smoothstep(this.squeeze("reserver", RESERVER_TEXT), 0, 0.05), to > 5 ? smoothstep(u, 0.1, 0.6) : 0);
  }

  /** Le voile sombre derrière le texte du cadrage `i` : il le suit quand la page l’emporte. */
  private veil(k: 0 | 1, i: number, s: number, weight: number) {
    const zone = this.post.shades[k];
    let amount = 0;
    if (this.tall) {
      if (i >= 1 && i <= 5) {
        const { name, text } = i === 5 ? ({ name: "reserver", text: RESERVER_TEXT } as const) : ACTS[i - 1];
        const rise = this.rise(name, s);
        // la branche, elle, ne s’en va pas : quand « Réserver » lui passe dessus, l’ombre couvre tout le texte
        const over = i === 5 ? smoothstep(rise, 0, 0.2) : 0;
        amount = 0.86 + 0.08 * over;
        zone.set(0.5, 0.12 + rise + 0.14 * over, 1.25, 0.46 + 0.16 * over + this.squeeze(name, text));
      }
    } else if (i === 1) {
      amount = 0.78;
      zone.set(0.26, 0.5 + this.rise("olivade", s), 0.36, 0.44);
    } else if (i === 4) {
      // les rubans arrivent aussi du côté du texte : ils sortent de la nuit juste après lui
      amount = 0.88 * (1 - smoothstep(this.progress(3, s), 0.36, 0.5));
      zone.set(0.16, 0.5 + this.rise("pates", s), 0.44, 0.42);
    } else if (i === 6) {
      amount = 0.9 * weight;
      zone.set(0.78, 0.22, 0.42, 0.6);
    }
    this.post.shadeAmounts[k] = amount;
  }

  private readonly loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    if (!this.pace.due()) return;
    const raw = (now - this.last) / 1000;
    this.last = now;
    if (document.hidden) return;
    // avant de dessiner : changer de qualité efface la toile
    if (!this.covered(this.scroll)) this.pace.watch(raw, this.scroll, this.resting());
    this.render(clamp(raw, 1 / 240, 1 / 20));
  };

  private render(dt: number) {
    const { frame, layout } = this;
    this.time += dt;
    const target = this.played ?? window.scrollY;
    // reprise directe après un saut (ancre, rechargement), sinon on lisse
    const before = this.scroll;
    this.scroll = this.played !== null || Math.abs(target - before) > this.viewport * 4 ? target : damp(before, target, 16, dt);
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
    const moving = to !== from;
    const { camera, shotA: a, shotB: b } = this;
    this.shot(from, s, a);
    if (moving) this.shot(to, s, b);
    const shiftX = moving ? lerp(a.shiftX, b.shiftX, w) : a.shiftX;
    const shiftY = moving ? lerp(a.shiftY, b.shiftY, w) : a.shiftY;

    // enseigne
    const { sign } = this;
    const intro = this.introStart < 0 && this.introStart > -INTRO ? 0 : Stage.introEase(clamp((this.time - this.introStart) / INTRO, 0, 1));
    sign.group.visible = finale || from === 0;
    sign.gild.value = finale ? 1 : intro;
    sign.gildWord.value = finale ? (to === 7 ? (from === 7 ? 1 : smoothstep(u, 0.12, 0.92)) : 0) : intro;
    sign.sheen = finale && this.tall ? 1 - this.behindTitle(from, to, u) : 1;
    sign.guests.group.visible = finale;
    if (sign.group.visible) sign.update(frame);

    // décors : pendant la chute, le regard passe d’un bord à l’autre ; chaque sujet, lui, reste du sien, loin du texte
    this.sets.forEach((set, i) => {
      if (!set) return;
      set.group.visible = !finale && (from === i + 1 || to === i + 1);
      if (!set.group.visible) return;
      const shot = from === i + 1 ? a : b;
      set.group.position.x = ACTS[i].side ? (shot.shiftX - shiftX) * SPAN * this.aspect * shot.position.distanceTo(shot.target) : 0;
      set.update(this.progress(i, s), frame);
    });

    // l’olive sort du décor qu’elle quitte par son ouverture, puis rejoint le milieu du chemin
    this.updateOlive(s, from - 1, (this.sets[from - 1]?.group.position.x ?? 0) * (1 - smoothstep(u, 0.1, 0.45)));
    sign.guests.set(finale && this.landed && !(to === 7 && u > 0.25) && from !== 7 ? this.guests : 1);

    // caméra
    if (moving) {
      a.position.lerp(b.position, w);
      a.target.lerp(b.target, w);
      // pendant la chute, le regard accompagne l’olive
      if (!finale) {
        const follow = Math.sin(Math.PI * clamp(u, 0, 1)) * 0.5;
        const shift = (this.olive.position.y - a.target.y) * follow;
        a.target.y += shift;
        a.position.y += shift;
      }
    }
    const near = clamp(a.position.distanceTo(a.target) / 13, 0.6, 2.2);
    const previousY = camera.position.y;
    camera.position.copy(a.position);
    camera.position.x += this.pointer.x * 0.55 * near + Math.sin(this.time * 0.37) * 0.05;
    camera.position.y += this.pointer.y * 0.3 * near + Math.sin(this.time * 0.29 + 2) * 0.04;
    camera.up.set(Math.sin(Math.PI * clamp(u, 0, 1)) * (from % 2 ? -0.045 : 0.045) * (finale ? 0 : 1), 1, 0);
    camera.lookAt(a.target);
    camera.setViewOffset(this.width, this.height, -shiftX * this.width, -shiftY * this.height, this.width, this.height);
    camera.updateMatrixWorld();
    this.fall = damp(this.fall, clamp((camera.position.y - previousY) / dt, -60, 60), 10, dt);
    sign.underside(camera.position.y < FLOOR_Y);

    if (s < this.viewport * 1.4) this.options.onGround?.((0.5 - this.vector.set(0, 0, 0.1).project(camera).y / 2) * this.height);
    else if (before < this.viewport * 1.4) this.options.onGround?.(null);

    // lumière
    this.lamp.position.set(a.target.x * 0.3 + this.pointer.x * 5, a.target.y + (sign.group.visible ? 1 : 3) + this.pointer.y * 3, 4.8);
    this.scene.environmentRotation.set(this.pointer.y * 0.25, this.pointer.x * 0.5, 0);

    const ambience = (i: number) => (i >= 1 && i <= 4 ? this.sets[i - 1]?.ambience : undefined) ?? NIGHT;
    const center = { x: shiftX * 2, y: -shiftY * 2 };
    this.post.exposure = this.backdrop.blend(ambience(from), ambience(to), w, center, this.aspect);

    this.veil(0, from, s, 1 - w);
    this.veil(1, moving ? to : 0, s, w);

    const amount = (i: number) => (i >= 1 && i <= 4 ? ACTS[i - 1].dust : 0.45);
    this.dust.update(camera.position, this.time, this.fall, SPAN / (this.height * this.pixelRatio), lerp(amount(from), amount(to), w) * (finale ? 1 : clamp(intro * 1.5, 0, 1)));
    this.flakes.update(this.time);

    this.post.render(this.scene, camera, this.time);
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }

  /** Libère tout. `release` rend aussi sa mémoire à la carte graphique : la toile ne pourra plus resservir. */
  dispose(release = !this.canvas.isConnected) {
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
    if (release && !this.renderer.getContext().isContextLost()) this.renderer.forceContextLoss();
  }
}
