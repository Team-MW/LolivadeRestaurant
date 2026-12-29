"use client";

import { useEffect, useRef } from "react";
import { restaurant } from "@/content/restaurant";
import { ACompleter } from "../a-completer";
import styles from "./horaires.module.css";

/** Les horaires de la semaine ; le jour même est mis en avant. */
export function Horaires() {
  const { horaires } = restaurant;
  const liste = useRef<HTMLDListElement>(null);

  useEffect(() => {
    // la page est générée d’avance : le jour courant n’est connu que chez le visiteur
    const jour = (new Date().getDay() + 6) % 7;
    liste.current?.children[jour]?.setAttribute("data-jour", "oui");
  }, []);

  if (horaires.every((h) => !h.ferme && h.services.length === 0)) return <ACompleter>jours et heures d’ouverture</ACompleter>;

  return (
    <dl ref={liste} className={styles.horaires}>
      {horaires.map(({ jours, services, ferme }) => (
        <div key={jours}>
          <dt>{jours}</dt>
          <dd>{ferme ? "fermé" : services.length ? services.join(", ") : <ACompleter>heures</ACompleter>}</dd>
        </div>
      ))}
    </dl>
  );
}
