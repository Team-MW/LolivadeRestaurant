"use client";

import { Fragment } from "react";
import { restaurant } from "@/content/restaurant";
import { joursParticuliersProches, lireService, rangDuJour, statut } from "@/lib/horaires";
import { useMaintenant } from "@/lib/maintenant";
import styles from "./horaires.module.css";

/** Les horaires de la semaine ; le jour même est mis en avant. */
export function Horaires() {
  const maintenant = useMaintenant();
  const aujourdhui = maintenant ? rangDuJour(maintenant) : -1;
  return (
    <div className={styles.horaires}>
      <p className={styles.statut}>{maintenant ? statut(maintenant) : "\u00a0"}</p>
      <dl>
        {restaurant.horaires.map(({ jour, services }, i) => (
          <div key={jour} data-jour={i === aujourdhui ? "" : undefined}>
            <dt>{jour}</dt>
            <dd>{services.length === 0 ? <span className={styles.ferme}>fermé</span> : services.map((service) => <span key={service[0]}>{lireService(service)}</span>)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Jours fériés et fermetures exceptionnelles des dix prochains jours. */
export function JoursParticuliers() {
  const maintenant = useMaintenant();
  const jours = maintenant ? joursParticuliersProches(maintenant) : [];
  if (jours.length === 0) return null;
  return (
    <ul className={styles.particuliers}>
      {jours.map(({ date, nom, lisible, services, aConfirmer }) => (
        <li key={date}>
          <strong>{nom}</strong>, {lisible}&nbsp;:{" "}
          {services.length === 0
            ? "fermé"
            : services.map((service, i) => (
                <Fragment key={service[0]}>
                  {i > 0 && ", "}
                  <span className={styles.plage}>{lireService(service)}</span>
                </Fragment>
              ))}
          {aConfirmer && ", à confirmer par téléphone"}.
        </li>
      ))}
    </ul>
  );
}
