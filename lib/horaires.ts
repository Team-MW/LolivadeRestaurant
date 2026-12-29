import { restaurant, type JourParticulier, type Service } from "@/content/restaurant";

/** Tout ce qui dépend de l’heure : ouvert ou fermé, jours et créneaux que l’on peut demander. */

const minutes = (heure: string) => {
  const [h, m] = heure.split(":").map(Number);
  return h * 60 + m;
};
const enHeure = (total: number) => `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
const cle = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const plusTard = (date: Date, jours: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + jours);

/** 19:00 → « 19 h », 22:30 → « 22 h 30 » (espaces insécables). */
export function lireHeure(heure: string) {
  const [h, m] = heure.split(":");
  return `${Number(h)}\u00a0h${m === "00" ? "" : `\u00a0${m}`}`;
}

export const lireService = ([debut, fin]: Service) => `${lireHeure(debut)}\u00a0–\u00a0${lireHeure(fin)}`;

/** 0 = lundi, comme dans la liste des horaires. */
export const rangDuJour = (date: Date) => (date.getDay() + 6) % 7;

const particulier = (date: Date): JourParticulier | undefined => restaurant.joursParticuliers.find((j) => j.date === cle(date));

function servicesDu(date: Date): Service[] {
  return (particulier(date) ?? restaurant.horaires[rangDuJour(date)]).services;
}

const nomComplet = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const nomCourt = new Intl.DateTimeFormat("fr-FR", { weekday: "long" });
export const lireDate = (date: Date) => nomComplet.format(date).replace(/ 1 /, " 1er ");

/** « Ouvert jusqu’à 22 h 30 », « Ouvre à 19 h », « Ouvre lundi à 12 h ». */
export function statut(maintenant: Date): string {
  const m = maintenant.getHours() * 60 + maintenant.getMinutes();
  for (let i = 0; i < 14; i++) {
    const date = plusTard(maintenant, i);
    if (particulier(date)?.aConfirmer) return i === 0 ? "Horaires à confirmer par téléphone aujourd’hui" : "";
    for (const [debut, fin] of servicesDu(date)) {
      if (i === 0 && m >= minutes(debut) && m < minutes(fin)) return `Ouvert jusqu’à ${lireHeure(fin)}`;
      if (i > 0 || m < minutes(debut)) {
        const quand = i === 0 ? "" : i === 1 ? "demain " : `${nomCourt.format(date)} `;
        return `Ouvre ${quand}à ${lireHeure(debut)}`;
      }
    }
  }
  return "";
}

export interface JourOuvert {
  valeur: string;
  /** Dans la phrase : « ce soir », « demain », « samedi 2 janvier ». */
  nom: string;
  creneaux: string[];
}

/** Les prochains jours d’ouverture et leurs créneaux, toutes les demi-heures. */
export function joursOuverts(maintenant: Date, nombre = 21): JourOuvert[] {
  const seuil = maintenant.getHours() * 60 + maintenant.getMinutes() + 30;
  const jours: JourOuvert[] = [];
  for (let i = 0; jours.length < nombre && i < 60; i++) {
    const date = plusTard(maintenant, i);
    const creneaux: string[] = [];
    for (const [debut, fin] of servicesDu(date)) {
      for (let t = minutes(debut); t <= minutes(fin) - restaurant.derniereArrivee; t += 30) if (i > 0 || t >= seuil) creneaux.push(enHeure(t));
    }
    if (creneaux.length === 0) continue;
    const nom = i === 0 ? (minutes(creneaux[0]) >= 17 * 60 ? "ce soir" : "aujourd’hui") : i === 1 ? "demain" : lireDate(date);
    jours.push({ valeur: cle(date), nom, creneaux });
  }
  return jours;
}

/** Les jours particuliers des dix prochains jours. */
export function joursParticuliersProches(maintenant: Date) {
  const debut = cle(maintenant);
  const limite = cle(plusTard(maintenant, 10));
  return restaurant.joursParticuliers
    .filter((j) => j.date >= debut && j.date <= limite)
    .map((j) => {
      const [annee, mois, jour] = j.date.split("-").map(Number);
      return { ...j, lisible: lireDate(new Date(annee, mois - 1, jour)) };
    });
}
