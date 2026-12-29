/**
 * LA CARTE
 *
 * ⚠️ Ces plats sont des EXEMPLES, à remplacer par votre vraie carte.
 * Tant que `exemple` vaut true, une ligne discrète le signale sur le site.
 *
 * Pour chaque plat : un nom, sa composition, et un prix en euros (facultatif, ex. 14.5).
 * Pour ajouter une famille (entrées, desserts…), copiez un bloc entier.
 */
export interface Plat {
  nom: string;
  detail: string;
  prix?: number;
}

export interface Famille {
  /** Ancre du lien « Voir les… » de la page d’accueil. */
  id: string;
  titre: string;
  plats: Plat[];
}

export const exemple: boolean = true;

export const carte: Famille[] = [
  {
    id: "pizzas",
    titre: "Les pizzas",
    plats: [
      { nom: "Margherita", detail: "tomate, mozzarella, basilic" },
      { nom: "L’Olivade", detail: "tomate, mozzarella, tapenade, olives noires" },
      { nom: "Napolitaine", detail: "tomate, anchois, câpres, olives" },
      { nom: "Quatre fromages", detail: "mozzarella, chèvre, bleu, parmesan" },
      { nom: "Du potager", detail: "tomate, courgette, aubergine, poivron grillé" },
      { nom: "Calzone", detail: "tomate, mozzarella, œuf, champignons" },
    ],
  },
  {
    id: "viandes",
    titre: "Les grillades",
    plats: [
      { nom: "Côte de bœuf", detail: "à partager, fleur de sel" },
      { nom: "Entrecôte", detail: "sauce au poivre ou beurre persillé" },
      { nom: "Côtelettes d’agneau", detail: "ail et romarin" },
      { nom: "Brochette de bœuf", detail: "poivron, oignon rouge" },
      { nom: "Poulet mariné", detail: "citron et thym" },
    ],
  },
  {
    id: "pates-carte",
    titre: "Les pâtes",
    plats: [
      { nom: "Tagliatelles à la bolognaise", detail: "bœuf mijoté, parmesan" },
      { nom: "Linguine aux palourdes", detail: "ail, persil, huile d’olive" },
      { nom: "Penne all’arrabbiata", detail: "tomate, piment, ail" },
      { nom: "Lasagnes de la maison", detail: "bœuf, béchamel, mozzarella" },
      { nom: "Spaghetti au pesto", detail: "basilic, pignons, parmesan" },
    ],
  },
];
