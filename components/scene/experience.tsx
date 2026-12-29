"use client";

import { useEffect, useRef } from "react";
import { allerA, utiliserLenis } from "@/lib/defilement";
import type { Layout, SectionName, Stage } from "@/scene/stage";
import styles from "./experience.module.css";

const ETATS = { attente: "attente", prete: "prete", fixe: "fixe" } as const;
/** L’état de la scène est porté par <html data-scene> : la mise en page s’y adapte en CSS. */
const etat = (valeur: keyof typeof ETATS) => (document.documentElement.dataset.scene = ETATS[valeur]);

function webgl2() {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

const INTERACTIF = "a, button, select, input, textarea, label";

/** La scène 3D derrière la page, le défilement fluide et les ancres. */
export function Experience() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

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
        const lien = (event.target as Element).closest?.<HTMLAnchorElement>('a[href^="#"]');
        if (!lien) return;
        event.preventDefault();
        if (allerA(lien.hash)) window.history.pushState(null, "", lien.hash === "#accueil" ? window.location.pathname : lien.hash);
      },
      { signal, capture: true },
    );

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !webgl2()) {
      etat("fixe");
      return () => fin.abort();
    }

    let stage: Stage | null = null;
    let arreterDefilement = () => {};
    etat("attente");

    const demarrer = async () => {
      const [{ Stage, SECTIONS }, { default: Lenis }] = await Promise.all([import("@/scene/stage"), import("lenis")]);
      if (signal.aborted) return;

      const lenis = new Lenis({ autoRaf: true, lerp: 0.095, smoothWheel: true });
      utiliserLenis(lenis);
      arreterDefilement = () => {
        utiliserLenis(null);
        lenis.destroy();
      };

      const telephone = window.matchMedia("(max-width: 760px), (pointer: coarse)").matches;
      const ligne = document.querySelector<HTMLElement>("#accueil [data-ligne]");
      let sol = 0;
      stage = new Stage(canvas, {
        light: telephone,
        onReady: () => etat("prete"),
        onFail: () => etat("fixe"),
        onGround: (y) => {
          if (!ligne) return;
          ligne.style.visibility = y === null ? "hidden" : "";
          if (y !== null) ligne.style.transform = `translate3d(0, ${(y - sol).toFixed(1)}px, 0)`;
        },
      });

      const mesurer = () => {
        if (!stage) return;
        const layout = {} as Layout;
        for (const nom of SECTIONS) {
          const rect = document.getElementById(nom)?.getBoundingClientRect();
          if (!rect) return;
          layout[nom as SectionName] = { top: rect.top + window.scrollY, height: rect.height };
        }
        stage.setLayout(layout);
        stage.resize();
        // la ligne « Restaurant - Pizzeria… » s’aligne sur le mot sculpté
        const { width, ground, groundEnd } = stage.wordOnScreen();
        sol = ground;
        racine.style.setProperty("--mot", `${width}px`);
        racine.style.setProperty("--sol", `${ground}px`);
        racine.style.setProperty("--sol-fin", `${groundEnd}px`);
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

      await stage.start();
    };

    demarrer().catch((erreur) => {
      console.error("La scène 3D n’a pas pu démarrer", erreur);
      if (!signal.aborted) etat("fixe");
    });

    return () => {
      fin.abort();
      arreterDefilement();
      stage?.dispose();
      delete racine.dataset.scene;
      delete racine.dataset.parti;
      racine.style.cursor = "";
      for (const variable of ["--mot", "--sol", "--sol-fin"]) racine.style.removeProperty(variable);
    };
  }, []);

  return <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />;
}
