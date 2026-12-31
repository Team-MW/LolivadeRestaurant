import { textes } from "@/content/textes";
import { Decor } from "../decor";
import { Titre } from "../titre";
import styles from "./accueil.module.css";
import { Reservation } from "./reservation";

export function Reserver() {
  return (
    <section id="reserver" className={styles.reserver} data-fond="nuit">
      <div className={styles.panneau} data-panneau="">
        <Decor nom="reserver" />
        <div className={styles.texte}>
          <Titre em={textes.reserver.em}>{textes.reserver.titre}</Titre>
          <Reservation />
        </div>
      </div>
    </section>
  );
}
