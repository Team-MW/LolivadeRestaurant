import { carte, exemple } from "@/content/carte";
import { formatPrix } from "@/content/infos";
import { textes } from "@/content/textes";
import { Olive } from "../logo";
import { Titre } from "../titre";
import styles from "./carte.module.css";
import { Curseur } from "./curseur";

/** La carte, imprimée en noir sur une feuille d’or. Sert à l’accueil et sur la page /carte. */
export function Carte({ seule = false }: { seule?: boolean }) {
  return (
    <section id="carte" className={`${styles.carte} ${seule ? styles.seule : ""}`} data-fond="or" aria-labelledby="titre-carte">
      <div className={styles.feuille} aria-hidden="true">
        <div className={styles.lueur} />
      </div>
      <div className={styles.tete} id="titre-carte">
        <Titre as={seule ? "h1" : "h2"} em={textes.carte.em} ton="encre">
          {textes.carte.titre}
        </Titre>
        {exemple && <p className={styles.exemple}>{textes.carte.exemple}</p>}
      </div>

      <div className={styles.corps} data-carte="">
        <nav className={styles.familles} aria-label="Les familles de la carte">
          <ul>
            {carte.map(({ id, titre }, i) => (
              <li key={id}>
                <a href={`#${id}`} data-famille={id} aria-current={i === 0 ? "true" : undefined}>
                  <Olive className={styles.repere} />
                  {titre}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className={styles.liste}>
          {carte.map(({ id, titre, plats }) => (
            <section key={id} id={id} className={styles.famille} aria-labelledby={`${id}-titre`}>
              <h3 id={`${id}-titre`}>{titre}</h3>
              <ul>
                {plats.map(({ nom, detail, prix }) => (
                  <li key={nom} className={styles.plat} data-plat="">
                    <span className={styles.nom}>{nom}</span>
                    <span className={styles.detail}>{detail}</span>
                    {prix !== undefined && <span className={styles.prix}>{formatPrix(prix)}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <Olive className={styles.curseur} />
        </div>
      </div>
      <Curseur />
    </section>
  );
}
