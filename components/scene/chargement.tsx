import { TraceLogo } from "../logo";
import styles from "./chargement.module.css";

/**
 * L’attente : le logo gravé en traits d’or, à la place exacte de l’enseigne. Une lumière le parcourt et le révèle.
 * Elle vacille dès le premier affichage, sans JavaScript ; ensuite la scène la fait avancer (voir trace.ts).
 */
export function Chargement() {
  return (
    <div className={styles.chargement} data-chargement="">
      <span className={`hors-champ ${styles.annonce}`} role="status">
        Chargement
      </span>
      <div className={styles.dessin} data-dessin="">
        <div className={styles.cadre} data-cadre="">
          <TraceLogo className={styles.traits} brancheClassName={styles.branche} />
        </div>
        <div className={styles.lumiere} data-lumiere="" />
      </div>
    </div>
  );
}
