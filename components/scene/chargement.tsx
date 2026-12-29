import { Olive } from "../logo";
import styles from "./chargement.module.css";

/**
 * L’attente : une olive roule le long d’un fil d’or, là où l’enseigne va s’allumer. Elle se balance dès le premier
 * affichage, sans JavaScript ; ensuite la scène la fait avancer (voir olive-roulante.ts) et elle bondit sur sa branche.
 */
export function Chargement() {
  return (
    <div className={styles.chargement} data-chargement="" role="status">
      <span className="hors-champ">Chargement</span>
      <span className={styles.fil} />
      <span className={styles.trace} data-trace="" />
      <span className={styles.olive} data-olive="">
        <Olive />
      </span>
    </div>
  );
}
