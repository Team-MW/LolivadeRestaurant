/**
 * LES INFORMATIONS DU RESTAURANT
 *
 * C’est le seul fichier à modifier pour les coordonnées, les horaires et les liens.
 * Un champ laissé vide ("") s’affiche « à compléter » ou disparaît du site : rien n’est inventé.
 */

/** Un service : heure d’ouverture, heure de fermeture. Minuit s’écrit "00:00", une heure du matin "01:00". */
export type Service = [debut: string, fin: string];

export interface Horaire {
  jour: string;
  /** Liste vide = fermé. */
  services: Service[];
}

/** Un jour férié, une fermeture ou des congés. Il s’affiche quelques jours avant, puis disparaît tout seul. */
export interface JourParticulier {
  /** Année-mois-jour. */
  date: string;
  /** Dernier jour, pour des congés de plusieurs jours. Facultatif. */
  jusquAu?: string;
  nom: string;
  /** Liste vide = fermé. */
  services: Service[];
  /** Horaires pas encore sûrs : le site invite à téléphoner. */
  aConfirmer?: boolean;
}

const MIDI: Service = ["12:00", "14:00"];

export const restaurant = {
  nom: "L’Olivade",
  /** La ligne sous le nom, telle qu’elle est écrite sur l’enseigne. */
  specialites: ["Restaurant", "Pizzeria", "Grillades", "Pâtes"],

  adresse: {
    rue: "5 avenue Léonard de Vinci",
    codePostal: "31700",
    ville: "Blagnac",
  },

  telephone: "05 61 71 40 00",
  /** Numéro WhatsApp au format international, sans + ni espaces. Ex. "33612345678". Facultatif. */
  whatsapp: "",
  email: "",

  horaires: [
    { jour: "Lundi", services: [MIDI, ["19:00", "22:30"]] },
    { jour: "Mardi", services: [MIDI, ["19:00", "22:30"]] },
    { jour: "Mercredi", services: [MIDI, ["19:00", "22:30"]] },
    { jour: "Jeudi", services: [MIDI, ["19:00", "23:30"]] },
    { jour: "Vendredi", services: [MIDI, ["19:00", "23:30"]] },
    { jour: "Samedi", services: [MIDI, ["19:00", "23:30"]] },
    { jour: "Dimanche", services: [] },
  ] as Horaire[],

  // Congés : { date: "2027-08-02", jusquAu: "2027-08-15", nom: "Congés d’été", services: [] },
  joursParticuliers: [
    { date: "2026-12-31", nom: "Réveillon de la Saint-Sylvestre", services: [MIDI, ["19:00", "23:30"]] },
    { date: "2027-01-01", nom: "Jour de l’An", services: [MIDI, ["19:00", "23:30"]], aConfirmer: true },
  ] as JourParticulier[],

  /** Dernière arrivée proposée à la réservation, en minutes avant la fermeture. */
  derniereArrivee: 60,

  liens: {
    /** Lien de réservation en ligne (Zenchef, TheFork…). S’il est rempli, le bouton « Réserver » y mène directement. */
    reservation: "",
    /** Lien Google Maps. S’il est vide, l’itinéraire est construit à partir de l’adresse. */
    googleMaps: "",
    instagram: "",
    facebook: "",
  },

  /** Adresse définitive du site, ex. "https://www.lolivade.fr". Sert au référencement et aux partages. */
  site: "",

  /** Mentions légales (obligatoires en France pour un site professionnel). */
  legal: {
    raisonSociale: "",
    siege: "", // adresse du siège de la société : ce n’est pas toujours celle du restaurant
    formeEtCapital: "", // ex. "SARL au capital de 10 000 €"
    siret: "",
    tva: "",
    directeurPublication: "",
    hebergeur: "", // ex. "Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis"
  },
};
