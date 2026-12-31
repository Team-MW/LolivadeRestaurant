import { textes } from "@/content/textes";
import { Decor } from "../decor";
import { Titre } from "../titre";
import styles from "./accueil.module.css";

/** Le mot « olivade », comme dans un dictionnaire. */
export function Definition() {
  const { titre, em, nature, sens, maison } = textes.olivade;
  return (
    <section id="olivade" className={styles.acte} data-fond="nuit">
      <div className={styles.panneau} data-panneau="">
        <Decor nom="olivade" />
        <div className={`${styles.texte} ${styles.definition}`}>
          <Titre em={em}>{titre}</Titre>
          <p className={styles.nature}>{nature}</p>
          <p>{sens}</p>
          <p className={styles.maison}>{maison}</p>
        </div>
      </div>
    </section>
  );
}

/** Pizza, grillades, pâtes : le sujet d’un côté, le texte de l’autre. */
export function Actes() {
  return textes.actes.map(({ id, titre, em, texte, lien }, i) => (
    <section key={id} id={id} className={`${styles.acte} ${i % 2 ? styles.droite : ""}`} data-fond="nuit">
      <div className={styles.panneau} data-panneau="">
        <Decor nom={id} />
        <div className={styles.texte}>
          <Titre em={em}>{titre}</Titre>
          <p>{texte}</p>
          <a className={`lien ${styles.lien}`} href={lien.href}>
            {lien.nom}
          </a>
        </div>
      </div>
    </section>
  ));
}
