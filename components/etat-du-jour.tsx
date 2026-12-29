"use client";

import { restaurant } from "@/content/restaurant";
import { statut } from "@/lib/horaires";
import { useMaintenant } from "@/lib/maintenant";

/** L’adresse et l’essentiel du jour : « Ouvert jusqu’à 22 h 30 », « Ouvre demain à 12 h ». */
export function EtatDuJour({ className }: { className?: string }) {
  const maintenant = useMaintenant();
  const { rue, ville } = restaurant.adresse;
  return (
    <p className={className}>
      {rue && (
        <span>
          {rue}, {ville}
        </span>
      )}
      <span>{maintenant ? statut(maintenant) : "\u00a0"}</span>
    </p>
  );
}
