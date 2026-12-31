"use client";

import Lenis from "lenis";
import { useEffect, useRef, useState } from "react";
import { allerA, figer, utiliserLenis } from "@/lib/defilement";
import { type Layout, SECTIONS, type SectionName, Stage } from "@/scene/stage";
import styles from "./experience.module.css";
import { Trace } from "./trace";

const ETATS = { attente: "attente", prete: "prete", fixe: "fixe" } as const;
/** L’état de la scène est porté par <html data-scene> : la mise en page s’y adapte en CSS. */
const etat = (valeur: keyof typeof ETATS) => (document.documentElement.dataset.scene = ETATS[valeur]);

/** Une vraie carte graphique ? Sans elle, le navigateur calculerait chaque image au processeur, au ralenti. */
function carteGraphique() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    // rendu tout de suite : un téléphone n’en accorde que quelques-uns à la fois
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

const INTERACTIF = "a, button, select, input, textarea, label";

/** La chute de l’olive jusqu’à sa branche, en millisecondes. */
const CHUTE = 950;
/** Au-delà, la page se laisse parcourir même si la scène n’est pas prête… */
const RETENUE = 4000;
/** …et au-delà, des images fixes la remplacent en attendant. */
const PATIENCE = 9000;
/** Appareil trop lent, ou simplement débordé à cet instant ? On lui redonne sa chance après ces délais. */
const REPRISES = [6000, 20000];

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Attend `ms` de temps à l’écran : un onglet ouvert en arrière-plan ne perd pas patience. */
async function patienter(ms: number) {
  let avant = performance.now();
  for (let reste = ms; reste > 0; ) {
    await pause(200);
    const ici = performance.now();
    if (!document.hidden) reste -= ici - avant;
    avant = ici;
  }
}

/** Attend que l’onglet soit au premier plan. */
const aLEcran = () =>
  new Promise<void>((resolve) => {
    if (!document.hidden) return resolve();
    const voir = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", voir);
      resolve();
    };
    document.addEventListener("visibilitychange", voir);
  });

/** La scène 3D derrière la page, le défilement fluide et les ancres. */
export function Experience() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** Un téléphone peut reprendre sa carte graphique à un onglet qui dort : on remonte alors la scène, deux fois au plus. */
  const [reprise, setReprise] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const racine = document.documentElement;
    const fin = new AbortController();
    const { signal } = fin;

    // ancres internes : une chute douce plutôt qu’un saut
    document.addEventListener(
      "click",
      (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
        const lien = (event.target as Element).closest?.("a");
        if (!lien) return;
        if (!lien.getAttribute("href")?.startsWith("#")) return figer();
        event.preventDefault();
        if (allerA(lien.hash)) window.history.pushState(null, "", lien.hash === "#accueil" ? window.location.pathname : lien.hash);
      },
      { signal, capture: true },
    );

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !carteGraphique()) {
      etat("fixe");
      racine.toggleAttribute("data-courte", true);
      return () => {
        fin.abort();
        racine.removeAttribute("data-courte");
      };
    }

    let stage: Stage | null = null;
    let trace: Trace | null = null;
    let arreterDefilement = () => {};
    // à la reprise, les images fixes gardent la place jusqu’à ce que la scène revienne
    etat(reprise ? "fixe" : "attente");

    const demarrer = async () => {
      const lenis = new Lenis({ autoRaf: true, lerp: 0.095, smoothWheel: true });
      utiliserLenis(lenis);
      arreterDefilement = () => {
        utiliserLenis(null);
        lenis.destroy();
      };

      // en haut de page, le rideau : la lumière parcourt le logo et la page attend ; ailleurs (ancre, rechargement), le texte se lit déjà
      const attente = document.querySelector<HTMLElement>("[data-chargement]");
      const enHaut = () => window.scrollY < window.innerHeight * 0.3;
      const liberer = () => {
        racine.removeAttribute("data-attente");
        lenis.start();
      };
      if (attente && !reprise && enHaut()) {
        trace = new Trace(attente);
        racine.toggleAttribute("data-attente", true);
        lenis.stop();
        patienter(RETENUE).then(() => signal.aborted || liberer());
      }
      // laisse le navigateur peindre le tracé avant de commencer le travail
      await pause(0);
      if (signal.aborted) return;

      const telephone = window.matchMedia("(max-width: 760px), (pointer: coarse)").matches;
      const ligne = document.querySelector<HTMLElement>("#accueil [data-ligne]");
      let sol = 0;
      stage = new Stage(canvas, {
        light: telephone,
        onFail: () => {
          etat("fixe");
          if (reprise < 2) aLEcran().then(() => signal.aborted || setReprise(reprise + 1));
        },
        onLanding: () => {
          racine.toggleAttribute("data-posee", true);
          // la dorure part de l’olive : elle efface le tracé en avançant
          trace?.effacer(Stage.gilding.front, Stage.gilding.duration * 1000);
        },
        onGround: (y) => {
          if (!ligne) return;
          // l’entrée en scène est jouée : ensuite, elle s’en va et revient sans délai
          if (y === null && "posee" in racine.dataset) ligne.style.transition = "none";
          ligne.style.visibility = y === null ? "hidden" : "";
          if (y !== null) ligne.style.transform = `translate3d(0, ${(y - sol).toFixed(1)}px, 0)`;
        },
      });

      const mesurer = () => {
        if (!stage) return;
        const layout = {} as Layout;
        for (const nom of SECTIONS) {
          const section = document.getElementById(nom);
          if (!section) return;
          const { top, height } = section.getBoundingClientRect();
          const panneau = section.querySelector("[data-panneau]");
          const titre = panneau?.querySelector("[data-dore]");
          const text = panneau && titre ? (titre.getBoundingClientRect().top - panneau.getBoundingClientRect().top) / window.innerHeight : 1;
          layout[nom as SectionName] = { top: top + window.scrollY, height, text };
        }
        stage.setLayout(layout);
        stage.resize();
        // la ligne « Restaurant - Pizzeria… » s’aligne sur le mot sculpté
        const { width, ground, groundEnd, portrait } = stage.wordOnScreen();
        sol = ground;
        racine.style.setProperty("--mot", `${width}px`);
        racine.style.setProperty("--sol", `${ground}px`);
        racine.style.setProperty("--sol-fin", `${groundEnd}px`);
        racine.style.setProperty("--portrait", `${portrait}`);
      };
      mesurer();
      const taille = new ResizeObserver(mesurer);
      taille.observe(document.body);
      taille.observe(canvas);
      signal.addEventListener("abort", () => taille.disconnect());

      window.addEventListener(
        "pointermove",
        (event) => {
          if (event.pointerType !== "mouse" || !stage) return;
          stage.setPointer((event.clientX / window.innerWidth) * 2 - 1, 1 - (event.clientY / window.innerHeight) * 2);
          const libre = !(event.target as Element).closest?.(INTERACTIF);
          racine.style.cursor = libre && stage.hits(event.clientX, event.clientY) ? "pointer" : "";
        },
        { signal, passive: true },
      );
      window.addEventListener(
        "click",
        (event) => {
          if (!stage || (event.target as Element).closest?.(INTERACTIF)) return;
          if (window.scrollY < window.innerHeight * 0.4 && stage.hits(event.clientX, event.clientY)) allerA("#olivade");
          else stage.ripple(event.clientX, event.clientY);
        },
        { signal },
      );
      const partir = () => racine.toggleAttribute("data-parti", window.scrollY > window.innerHeight * 0.04);
      partir();
      window.addEventListener("scroll", partir, { signal, passive: true });
      window.addEventListener("convives", (event) => stage?.setGuests((event as CustomEvent<number>).detail), { signal });

      const avancer = (part: number) => trace?.avancer(0.14 + part * 0.66, 900);
      const ceder = () => {
        etat("fixe");
        liberer();
      };
      let pret = false;
      patienter(PATIENCE).then(() => pret || signal.aborted || ceder());
      const possible = await stage.prepare(avancer);
      await aLEcran();
      if (signal.aborted) return;
      // la lumière finit sa course pendant que la scène se règle sur l’appareil
      let [fluide] = await Promise.all([possible && stage.tune(), trace?.avancer(1.12, 600)]);
      for (const delai of possible ? REPRISES : []) {
        if (fluide || signal.aborted) break;
        ceder();
        await patienter(delai);
        fluide = await stage.tune();
      }
      pret = true;
      if (signal.aborted) return;
      if (!fluide) throw new Error("appareil trop lent pour l’animation");

      if (trace && racine.dataset.scene === "attente" && enHaut()) {
        stage.open(CHUTE / 1000);
        etat("prete");
        await pause(CHUTE);
        if (!signal.aborted) liberer();
      } else {
        // en milieu de page, ou après les images fixes : tout est déjà en place
        racine.toggleAttribute("data-posee", true);
        stage.open();
        etat("prete");
        liberer();
      }
    };

    demarrer().catch((erreur) => {
      if (signal.aborted) return;
      console.warn("Images fixes à la place de la scène 3D :", erreur);
      stage?.dispose(true);
      stage = null;
      racine.removeAttribute("data-attente");
      utiliserLenis(null);
      arreterDefilement();
      etat("fixe");
    });

    return () => {
      fin.abort();
      arreterDefilement();
      trace?.arreter();
      stage?.dispose();
      for (const nom of ["scene", "parti", "attente", "posee"]) delete racine.dataset[nom];
      racine.style.cursor = "";
      for (const variable of ["--mot", "--sol", "--sol-fin", "--portrait"]) racine.style.removeProperty(variable);
    };
  }, [reprise]);

  return <canvas key={reprise} ref={canvasRef} className={styles.canvas} aria-hidden="true" />;
}
