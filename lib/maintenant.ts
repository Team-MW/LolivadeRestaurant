import { useSyncExternalStore } from "react";

let instant: Date | null = null;

function ecouter(changer: () => void) {
  const minuteur = setInterval(() => {
    instant = new Date();
    changer();
  }, 60_000);
  return () => clearInterval(minuteur);
}

const lire = () => (instant ??= new Date());
const auServeur = () => null;

/** L’heure du visiteur, mise à jour chaque minute. `null` tant que la page n’a que son HTML d’origine. */
export function useMaintenant(): Date | null {
  return useSyncExternalStore(ecouter, lire, auServeur);
}
