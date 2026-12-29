/**
 * LES INFORMATIONS DU RESTAURANT
 *
 * C’est le seul fichier à remplir pour les coordonnées, les horaires et les liens.
 * Un champ laissé vide ("") s’affiche « à compléter » sur le site : rien n’est inventé.
 */
export interface Horaire {
  jours: string;
  /** Un ou plusieurs services, par exemple ["12 h – 14 h 30", "19 h – 22 h 30"]. Vide = à compléter. */
  services: string[];
  ferme?: boolean;
}

export const restaurant = {
  nom: "L’Olivade",
  /** La ligne sous le nom, telle qu’elle est écrite sur l’enseigne. */
  specialites: ["Restaurant", "Pizzeria", "Grillades", "Pâtes"],

  adresse: {
    rue: "", // ex. "12 place du Marché"
    codePostal: "", // ex. "13100"
    ville: "", // ex. "Aix-en-Provence"
  },

  telephone: "", // ex. "04 42 00 00 00"
  /** Numéro WhatsApp au format international, sans + ni espaces. Ex. "33612345678". Facultatif. */
  whatsapp: "",
  email: "",

  horaires: [
    { jours: "Lundi", services: [] },
    { jours: "Mardi", services: [] },
    { jours: "Mercredi", services: [] },
    { jours: "Jeudi", services: [] },
    { jours: "Vendredi", services: [] },
    { jours: "Samedi", services: [] },
    { jours: "Dimanche", services: [] },
  ] as Horaire[],

  /** Heures proposées dans « Réserver une table ». À caler sur vos services. */
  creneaux: ["12:00", "12:30", "13:00", "13:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30"],
  creneauParDefaut: "20:00",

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
    formeEtCapital: "", // ex. "SARL au capital de 10 000 €"
    siret: "",
    tva: "",
    directeurPublication: "",
    hebergeur: "", // ex. "Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis"
  },
};
