import { restaurant } from "@/content/restaurant";
import { textes } from "@/content/textes";
import { Decor } from "../decor";
import { Logo, Olive } from "../logo";
import { Chargement } from "../scene/chargement";
import styles from "./accueil.module.css";

export function Specialites() {
  return (
    <p className={`${styles.specialites} apres-chargement`} data-ligne="">
      {restaurant.specialites.join(" - ")}
    </p>
  );
}

/** Ouverture : l’enseigne en 3D, et la ligne « Restaurant - Pizzeria - Grillades - Pâtes » telle qu’elle est peinte. */
export function Enseigne() {
  return (
    <section id="accueil" className={styles.accueil} data-fond="enseigne">
      <div className={styles.devanture}>
        <Decor nom="enseigne" />
        <h1 className={styles.enseigne}>
          <Logo titre={restaurant.nom} />
        </h1>
        <Chargement />
        <Specialites />
        <a className={`${styles.suivre} apres-chargement`} href="#olivade">
          {textes.enseigne.invitation}
          <Olive />
        </a>
      </div>
    </section>
  );
}
