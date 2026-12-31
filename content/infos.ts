import { restaurant } from "./restaurant";
import { textes } from "./textes";

/** Petites aides autour des informations du restaurant. */

const { adresse, telephone, liens } = restaurant;

export const adresseComplete = adresse.rue && adresse.ville ? `${adresse.rue}, ${adresse.codePostal} ${adresse.ville}`.replace(/\s+/g, " ") : "";

export const description = [`${textes.description}${adresse.rue && `, ${adresse.rue}`}.`, telephone && `Réservation au ${telephone}.`].filter(Boolean).join(" ");

/** Numéro au format international pour les liens d’appel et de SMS (numéros français). */
export const telephoneLien = telephone ? telephone.replace(/[^\d+]/g, "").replace(/^0/, "+33") : "";

/** Un téléphone fixe ne reçoit pas de SMS. */
export const telephoneMobile = /^\+33[67]/.test(telephoneLien);

export const itineraire =
  liens.googleMaps || (adresseComplete ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${restaurant.nom}, ${adresseComplete}`)}` : "");

export const urlSite =
  restaurant.site || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const formatPrix = (prix: number) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: Number.isInteger(prix) ? 0 : 2 }).format(prix);
