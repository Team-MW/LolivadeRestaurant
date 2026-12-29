"use client";

import { useState, useSyncExternalStore } from "react";
import { telephoneLien } from "@/content/infos";
import { restaurant } from "@/content/restaurant";
import { textes } from "@/content/textes";
import { ACompleter } from "../a-completer";
import styles from "./reservation.module.css";

const JOURS_PROPOSES = 21;
const CONVIVES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12];

interface Jour {
  valeur: string;
  /** Dans la phrase : « demain », « vendredi 2 janvier ». */
  nom: string;
}

/** Les prochains jours, calculés chez le visiteur : la page, elle, est générée d’avance. */
function prochainsJours(aujourdhui: Date): Jour[] {
  const format = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  return Array.from({ length: JOURS_PROPOSES }, (_, i) => {
    const date = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate() + i);
    const nom = i === 0 ? "aujourd’hui" : i === 1 ? "demain" : format.format(date).replace(" 1 ", " 1er ");
    return { valeur: String(i), nom };
  });
}

let jours: Jour[] = [];
const AVANT: Jour[] = [{ valeur: "0", nom: "aujourd’hui" }];
const lireJours = () => (jours.length ? jours : (jours = prochainsJours(new Date())));

const heure = (creneau: string) => {
  const [h, m] = creneau.split(":");
  return `${Number(h)}\u00a0h${m === "00" ? "" : `\u00a0${m}`}`;
};
const personnes = (n: number) => `${n}\u00a0${n > 1 ? "personnes" : "personne"}`;

interface ChoixProps {
  nom: string;
  /** Ponctuation collée au mot. */
  suite?: string;
  valeur: string;
  options: { valeur: string; nom: string }[];
  onChange: (valeur: string) => void;
}

/** Un mot de la phrase que l’on peut changer : liste native, habillée comme le texte. */
function Choix({ nom, suite, valeur, options, onChange }: ChoixProps) {
  const courant = options.find((o) => o.valeur === valeur) ?? options[0];
  return (
    <span className={styles.mot}>
      <span className={styles.choix}>
        <span aria-hidden="true">{courant.nom}</span>
        <select aria-label={nom} value={courant.valeur} onChange={(event) => onChange(event.target.value)}>
          {options.map((o) => (
            <option key={o.valeur} value={o.valeur}>
              {o.nom}
            </option>
          ))}
        </select>
      </span>
      {suite}
    </span>
  );
}

/** « Une table pour 2 personnes, demain, à 20 h » : la phrase devient l’appel, le message ou la réservation en ligne. */
export function Reservation() {
  const { creneaux, creneauParDefaut, email, telephone, whatsapp, liens, nom } = restaurant;
  const liste = useSyncExternalStore(
    () => () => {},
    lireJours,
    () => AVANT,
  );
  const [convives, setConvives] = useState(2);
  const [jour, setJour] = useState("0");
  const [creneau, setCreneau] = useState(creneauParDefaut);

  const changerConvives = (valeur: string) => {
    setConvives(Number(valeur));
    // la scène 3D suspend une olive par convive
    window.dispatchEvent(new CustomEvent("convives", { detail: Number(valeur) }));
  };

  const date = (liste.find((j) => j.valeur === jour) ?? liste[0]).nom;
  const message = encodeURIComponent(
    `Bonjour, je souhaite réserver une table pour ${personnes(convives)}, ${date}, à ${heure(creneau)}. Merci\u00a0!`.replace(/\u00a0/g, " "),
  );
  const sujet = encodeURIComponent(`Réservation, ${nom}`);
  const contact = telephone || whatsapp || email || liens.reservation;

  return (
    <div className={styles.reservation}>
      <p className={styles.phrase}>
        Une table pour{" "}
        <Choix
          nom="Nombre de personnes"
          suite=","
          valeur={String(convives)}
          options={CONVIVES.map((n) => ({ valeur: String(n), nom: personnes(n) }))}
          onChange={changerConvives}
        />{" "}
        <Choix nom="Jour" suite="," valeur={jour} options={liste} onChange={setJour} /> à{" "}
        <Choix nom="Heure" suite="." valeur={creneau} options={creneaux.map((c) => ({ valeur: c, nom: heure(c) }))} onChange={setCreneau} />
      </p>

      <div className={styles.actions}>
        {liens.reservation && (
          <a className="bouton" href={liens.reservation} target="_blank" rel="noopener">
            Réserver en ligne
          </a>
        )}
        {whatsapp && (
          <a className="bouton" href={`https://wa.me/${whatsapp}?text=${message}`} target="_blank" rel="noopener">
            Envoyer par WhatsApp
          </a>
        )}
        {telephone && (
          <>
            <a className="bouton" href={`tel:${telephoneLien}`}>
              Appeler le {telephone.replace(/ /g, "\u00a0")}
            </a>
            <a className={`lien ${styles.sms}`} href={`sms:${telephoneLien}?&body=${message}`}>
              Envoyer par SMS
            </a>
          </>
        )}
        {email && (
          <a className="lien" href={`mailto:${email}?subject=${sujet}&body=${message}`}>
            Envoyer par e-mail
          </a>
        )}
        {!contact && <ACompleter>numéro de réservation</ACompleter>}
      </div>
      {contact && !liens.reservation && <p className={styles.confirmation}>{textes.reserver.confirmation}</p>}
    </div>
  );
}
