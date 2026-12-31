import { restaurant, type JourParticulier, type Service } from "@/content/restaurant";

/** Tout ce qui dépend de l’heure : ouvert ou fermé, jours et créneaux que l’on peut demander. */

const JOUR = 24 * 60;
/** Jusqu’où l’on cherche la prochaine ouverture, en jours. */
const HORIZON = 120;

const minutes = (heure: string) => {
  const [h, m] = heure.split(":").map(Number);
  return h * 60 + m;
};
const enHeure = (total: number) => `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
const cle = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const deCle = (jour: string) => {
  const [annee, mois, numero] = jour.split("-").map(Number);
  return new Date(annee, mois - 1, numero);
};
const plusTard = (date: Date, jours: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + jours);
const minuteDuJour = (date: Date) => date.getHours() * 60 + date.getMinutes();

/** Début et fin d’un service, en minutes. Une fermeture à minuit ou après dépasse 24 h. */
function bornes([debut, fin]: Service): [debut: number, fin: number] {
  const [a, b] = [minutes(debut), minutes(fin)];
  return [a, b <= a ? b + JOUR : b];
}

/** 19:00 → « 19 h », 22:30 → « 22 h 30 », 00:00 → « minuit » (espaces insécables). */
export function lireHeure(heure: string) {
  const [h, m] = heure.split(":");
  if (Number(h) % 24 === 0 && m === "00") return "minuit";
  return `${Number(h) % 24}\u00a0h${m === "00" ? "" : `\u00a0${m}`}`;
}

export const lireService = ([debut, fin]: Service) => `${lireHeure(debut)}\u00a0–\u00a0${lireHeure(fin)}`;

/** 0 = lundi, comme dans la liste des horaires. */
export const rangDuJour = (date: Date) => (date.getDay() + 6) % 7;

const dernierJour = ({ date, jusquAu }: JourParticulier) => jusquAu || date;

function particulier(date: Date): JourParticulier | undefined {
  const jour = cle(date);
  return restaurant.joursParticuliers.find((j) => jour >= j.date && jour <= dernierJour(j));
}

function servicesDu(date: Date): Service[] {
  return (particulier(date) ?? restaurant.horaires[rangDuJour(date)]).services;
}

const nomComplet = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const nomCourt = new Intl.DateTimeFormat("fr-FR", { weekday: "long" });
const lireDate = (date: Date) => nomComplet.format(date).replace(/ 1 /, " 1er ");

/** « Ouvert jusqu’à 22 h 30 », « Ouvre à 19 h », « Ouvre lundi à 12 h », « Ouvre lundi 16 août à 12 h ». */
export function statut(maintenant: Date): string {
  const m = minuteDuJour(maintenant);
  // hier compte aussi : un service peut finir après minuit
  for (let i = -1; i < HORIZON; i++) {
    const date = plusTard(maintenant, i);
    // dans une semaine ou plus, « lundi » ne dit plus lequel
    const quand = i === 1 ? "demain" : i < 7 ? nomCourt.format(date) : lireDate(date);
    if (i >= 0 && particulier(date)?.aConfirmer) {
      return i === 0 ? "Horaires à confirmer par téléphone aujourd’hui" : `Horaires ${i < 7 ? "de" : "du"} ${quand} à confirmer par téléphone`;
    }
    for (const service of servicesDu(date)) {
      const [debut, fin] = bornes(service).map((borne) => borne + i * JOUR);
      if (m >= debut && m < fin) return `Ouvert jusqu’à ${lireHeure(service[1])}`;
      if (m < debut) return `Ouvre ${i === 0 ? "" : `${quand} `}à ${lireHeure(service[0])}`;
    }
  }
  return "Fermé";
}

export interface JourOuvert {
  valeur: string;
  /** Dans la phrase : « ce soir », « demain », « samedi 2 janvier ». */
  nom: string;
  creneaux: string[];
}

/** Les prochains jours d’ouverture et leurs créneaux, toutes les demi-heures. */
export function joursOuverts(maintenant: Date, nombre = 21): JourOuvert[] {
  const seuil = minuteDuJour(maintenant) + 30;
  const jours: JourOuvert[] = [];
  for (let i = 0; jours.length < nombre && i < HORIZON; i++) {
    const date = plusTard(maintenant, i);
    const creneaux: string[] = [];
    for (const service of servicesDu(date)) {
      const [debut, fin] = bornes(service);
      for (let t = debut; t <= fin - restaurant.derniereArrivee; t += 30) if (i > 0 || t >= seuil) creneaux.push(enHeure(t));
    }
    if (creneaux.length === 0) continue;
    const premier = minutes(creneaux[0]);
    const nom = i === 0 ? (premier >= 17 * 60 || premier < 6 * 60 ? "ce soir" : "aujourd’hui") : i === 1 ? "demain" : lireDate(date);
    jours.push({ valeur: cle(date), nom, creneaux });
  }
  return jours;
}

/** Les jours particuliers et les congés des dix prochains jours. */
export function joursParticuliersProches(maintenant: Date) {
  const debut = cle(maintenant);
  const limite = cle(plusTard(maintenant, 10));
  return restaurant.joursParticuliers
    .filter((j) => dernierJour(j) >= debut && j.date <= limite)
    .map((j) => {
      const premier = lireDate(deCle(j.date));
      return { ...j, lisible: dernierJour(j) > j.date ? `du ${premier} au ${lireDate(deCle(dernierJour(j)))}` : premier };
    });
}
