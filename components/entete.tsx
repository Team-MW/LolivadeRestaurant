"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { liens, ouvertureReservation } from "@/content/navigation";
import styles from "./entete.module.css";
import { EtatDuJour } from "./etat-du-jour";
import { LogoGrave } from "./logo";

/** Bandeau du haut. Il change d’encre selon ce qui passe dessous : l’enseigne, la nuit ou la feuille d’or. */
export function Entete({ accueil = false }: { accueil?: boolean }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const entete = ref.current;
    if (!entete) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (isIntersecting) entete.dataset.sur = (target as HTMLElement).dataset.fond;
        }
      },
      // une mince ligne à hauteur du bandeau, quelle que soit la taille de l’écran
      { rootMargin: "-6% 0px -93% 0px" },
    );
    document.querySelectorAll("[data-fond]").forEach((zone) => observer.observe(zone));
    return () => observer.disconnect();
  }, []);

  const reserver = ouvertureReservation(accueil);
  return (
    <header ref={ref} className={`${styles.entete} ${accueil ? "apres-chargement" : ""}`} data-sur={accueil ? "enseigne" : "nuit"}>
      <Link href="/" className={styles.logo} aria-label="L’Olivade, accueil">
        <LogoGrave />
      </Link>
      {accueil && <EtatDuJour className={styles.etat} />}
      <nav className={styles.nav} aria-label="Navigation principale">
        {liens(accueil).map(({ href, nom }) => (
          <Link key={href} href={href}>
            {nom}
          </Link>
        ))}
        <Link className={`bouton ${styles.reserver}`} {...reserver}>
          Réserver
        </Link>
      </nav>
    </header>
  );
}
