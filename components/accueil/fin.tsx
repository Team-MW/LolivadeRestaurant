import Link from "next/link";
import { restaurant } from "@/content/restaurant";
import { Decor } from "../decor";
import { Logo } from "../logo";
import styles from "./accueil.module.css";
import { Specialites } from "./enseigne";

/** Pied de page : l’olive est revenue, l’enseigne est entière. */
export function Fin() {
  const { instagram, facebook } = restaurant.liens;
  return (
    <footer id="fin" className={styles.fin} data-fond="enseigne">
      <Decor nom="fin" />
      <div className={styles.enseigne}>
        <Logo />
      </div>
      <Specialites />
      <nav className={styles.pied} aria-label="Pied de page">
        <a href="#accueil">Haut de page</a>
        <Link href="/carte">La carte seule</Link>
        {instagram && (
          <a href={instagram} target="_blank" rel="noopener">
            Instagram
          </a>
        )}
        {facebook && (
          <a href={facebook} target="_blank" rel="noopener">
            Facebook
          </a>
        )}
        <Link href="/mentions-legales">Mentions légales</Link>
      </nav>
    </footer>
  );
}
