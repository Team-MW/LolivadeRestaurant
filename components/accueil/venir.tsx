import { adresseComplete, itineraire, telephoneLien } from "@/content/infos";
import { restaurant } from "@/content/restaurant";
import { textes } from "@/content/textes";
import { ACompleter } from "../a-completer";
import { Decor } from "../decor";
import { Titre } from "../titre";
import styles from "./accueil.module.css";
import { Horaires, JoursParticuliers } from "./horaires";

export function Venir() {
  const { adresse, telephone, email } = restaurant;
  return (
    <section id="venir" className={styles.venir} data-fond="nuit">
      <Decor nom="venir" />
      <div className={styles.texte}>
        <Titre em={textes.venir.em}>{textes.venir.titre}</Titre>
        <div className={styles.infos}>
          <div className={styles.coordonnees}>
            <div>
              <h3>Adresse</h3>
              <address>
                {adresseComplete ? (
                  <>
                    {adresse.rue}
                    <br />
                    {adresse.codePostal} {adresse.ville}
                  </>
                ) : (
                  <ACompleter>adresse</ACompleter>
                )}
              </address>
              {itineraire && (
                <a className="lien" href={itineraire} target="_blank" rel="noopener">
                  Itinéraire
                </a>
              )}
            </div>
            <div>
              <h3>Téléphone</h3>
              {telephone ? (
                <a className={styles.texteLien} href={`tel:${telephoneLien}`}>
                  {telephone}
                </a>
              ) : (
                <ACompleter>numéro</ACompleter>
              )}
              {email && (
                <a className={styles.texteLien} href={`mailto:${email}`}>
                  {email}
                </a>
              )}
            </div>
          </div>
          <div>
            <h3>Horaires</h3>
            <Horaires />
          </div>
          <JoursParticuliers />
        </div>
      </div>
    </section>
  );
}
