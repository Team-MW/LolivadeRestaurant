"use client";

import { useState } from "react";
import { telephoneLien, telephoneMobile } from "@/content/infos";
import { restaurant } from "@/content/restaurant";
import { textes } from "@/content/textes";
import { joursOuverts, lireHeure, statut, type JourOuvert } from "@/lib/horaires";
import { useMaintenant } from "@/lib/maintenant";
import { ACompleter } from "../a-completer";
import styles from "./reservation.module.css";

const CONVIVES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12];
const HEURE_HABITUELLE = "20:00";

/** Avant que l’heure du visiteur soit connue (page générée d’avance). */
const EN_ATTENTE: JourOuvert[] = [{ valeur: "", nom: "ce soir", creneaux: [HEURE_HABITUELLE] }];

const personnes = (n: number) => `${n}\u00a0${n > 1 ? "personnes" : "personne"}`;

interface ChoixProps {
  nom: string;
  /** Ponctuation collée au mot. */
  suite: string;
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

/**
 * « Une table pour 2 personnes, ce soir, à 20 h. » La phrase devient le message envoyé (WhatsApp, SMS, e-mail)
 * ou, avec un simple téléphone fixe, celle qu’il ne reste qu’à dire.
 */
export function Reservation() {
  const { email, telephone, whatsapp, liens, nom } = restaurant;
  const maintenant = useMaintenant();
  const prochains = maintenant ? joursOuverts(maintenant) : [];
  const jours = prochains.length > 0 ? prochains : EN_ATTENTE;

  const [convives, setConvives] = useState(2);
  const [jourChoisi, setJour] = useState("");
  const [heureChoisie, setHeure] = useState(HEURE_HABITUELLE);

  // un jour ou une heure qui n’existe plus (il se fait tard, on change de jour) laisse place au plus proche
  const jour = jours.find((j) => j.valeur === jourChoisi) ?? jours[0];
  const heure = [heureChoisie, HEURE_HABITUELLE].find((h) => jour.creneaux.includes(h)) ?? jour.creneaux[0];

  const changerConvives = (valeur: string) => {
    setConvives(Number(valeur));
    // la scène 3D suspend une olive par convive
    window.dispatchEvent(new CustomEvent("convives", { detail: Number(valeur) }));
  };

  const phrase = `une table pour ${personnes(convives)}, ${jour.nom}, à ${lireHeure(heure)}`;
  const message = encodeURIComponent(`Bonjour, je souhaite réserver ${phrase}. Merci !`.replace(/\u00a0/g, " "));
  const sujet = encodeURIComponent(`Réservation, ${nom}`);
  const parEcrit = whatsapp || email || telephoneMobile;
  // avec la réservation en ligne, le bouton dit tout
  const suite = liens.reservation ? "" : parEcrit ? textes.reserver.parEcrit : telephone ? textes.reserver.parTelephone : "";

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
        <Choix nom="Jour" suite="," valeur={jour.valeur} options={jours} onChange={setJour} /> à{" "}
        <Choix nom="Heure" suite="." valeur={heure} options={jour.creneaux.map((c) => ({ valeur: c, nom: lireHeure(c) }))} onChange={setHeure} />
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
          <a className="bouton" href={`tel:${telephoneLien}`}>
            Appeler le {telephone.replace(/ /g, "\u00a0")}
          </a>
        )}
        {telephoneMobile && (
          <a className={`lien ${styles.sms}`} href={`sms:${telephoneLien}?&body=${message}`}>
            Envoyer par SMS
          </a>
        )}
        {email && (
          <a className="lien" href={`mailto:${email}?subject=${sujet}&body=${message}`}>
            Envoyer par e-mail
          </a>
        )}
        {!telephone && !parEcrit && !liens.reservation && <ACompleter>numéro de réservation</ACompleter>}
      </div>

      <p className={styles.suite}>
        {suite} {maintenant && <strong>{statut(maintenant)}.</strong>}
      </p>
    </div>
  );
}
