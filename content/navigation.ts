import { restaurant } from "./restaurant";

/** Sur l’accueil, les liens font défiler la page ; ailleurs, ils y ramènent. */
const ancre = (id: string, accueil: boolean) => (accueil ? `#${id}` : `/#${id}`);

export const liens = (accueil: boolean) => [
  { href: ancre("carte", accueil), nom: "La carte" },
  { href: ancre("venir", accueil), nom: "Venir" },
];

/** « Réserver » mène à la réservation en ligne si elle existe, sinon à la section du site. */
export const ouvertureReservation = (accueil: boolean) =>
  restaurant.liens.reservation
    ? { href: restaurant.liens.reservation, target: "_blank", rel: "noopener" }
    : { href: ancre("reserver", accueil) };
