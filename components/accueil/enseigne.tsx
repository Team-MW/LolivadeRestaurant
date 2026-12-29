import { restaurant } from "@/content/restaurant";
import { textes } from "@/content/textes";
import { Decor } from "../decor";
import { Logo, Olive } from "../logo";
import styles from "./accueil.module.css";

export function Specialites() {
  return (
    <p className={styles.specialites} data-ligne="">
      {restaurant.specialites.join(" - ")}
    </p>
  );
}

/** Ouverture : l’enseigne en 3D, et la ligne « Restaurant - Pizzeria - Grillades - Pâtes » telle qu’elle est peinte. */
export function Enseigne() {
  return (
    <section id="accueil" className={styles.accueil} data-fond="enseigne">
      <div className={styles.devanture}>
        <Decor nom="enseigne" urgent />
        <h1 className={styles.enseigne}>
          <Logo titre={restaurant.nom} />
        </h1>
        <span className={styles.fil} aria-hidden="true" />
        <Specialites />
        <a className={styles.suivre} href="#olivade">
          {textes.enseigne.invitation}
          <Olive />
        </a>
      </div>
    </section>
  );
}
