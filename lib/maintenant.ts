import { useSyncExternalStore } from "react";

/** L’heure qu’il est au restaurant, où que se trouve le visiteur. */
const auRestaurant = () => new Date(new Date().toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).replace(" ", "T"));

let instant: Date | null = null;

function ecouter(changer: () => void) {
  // au retour sur l’accueil, l’heure gardée en mémoire date de la dernière visite
  instant = auRestaurant();
  const minuteur = setInterval(() => {
    instant = auRestaurant();
    changer();
  }, 60_000);
  return () => clearInterval(minuteur);
}

const lire = () => (instant ??= auRestaurant());
const auServeur = () => null;

/** L’heure du restaurant, mise à jour chaque minute. `null` tant que la page n’a que son HTML d’origine. */
export function useMaintenant(): Date | null {
  return useSyncExternalStore(ecouter, lire, auServeur);
}
