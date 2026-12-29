"use client";

import dynamic from "next/dynamic";

/**
 * La 3D, servie à part du reste de la page : le texte s’affiche sans l’attendre, et le navigateur la télécharge
 * en parallèle dès la lecture du HTML.
 */
export const Scene = dynamic(() => import("./experience").then((module) => module.Experience));
