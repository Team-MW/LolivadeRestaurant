import Link from "next/link";
import { liens, ouvertureReservation } from "@/content/navigation";
import styles from "./barre.module.css";

/** Sur téléphone, l’essentiel reste sous le pouce. */
export function Barre({ accueil = false }: { accueil?: boolean }) {
  const reserver = ouvertureReservation(accueil);
  return (
    <nav className={`${styles.barre} ${accueil ? "apres-chargement" : ""}`} aria-label="Raccourcis">
      {liens(accueil).map(({ href, nom }) => (
        <Link key={href} href={href}>
          {nom}
        </Link>
      ))}
      <Link className={`bouton ${styles.reserver}`} {...reserver}>
        Réserver
      </Link>
    </nav>
  );
}
