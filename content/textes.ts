/**
 * LES TEXTES DU SITE
 *
 * \u00a0 est une espace insécable (typographie française).
 * `em` : largeur du titre dessiné, pour qu’il remplisse sa colonne dès le premier affichage. Si vous changez un titre,
 * laissez-la telle quelle : le site la remesure tout seul.
 */
export const textes = {
  titreSite: "L’Olivade, restaurant et pizzeria à Blagnac",
  /** Pour Google et les partages ; l’adresse et le téléphone de restaurant.ts s’y ajoutent. */
  description: "Pizzas, grillades et pâtes à Blagnac",

  enseigne: {
    invitation: "Suivez l’olive",
  },

  olivade: {
    titre: "Olivade",
    em: 4.03,
    nature: "nom féminin",
    sens: "La cueillette des olives.",
    maison: "Ici, tout ce qui vient après\u00a0: une pizza qui sort du four, une viande sur le gril, un plat de pâtes.",
  },

  actes: [
    {
      id: "pizza",
      titre: "La Pizza",
      em: 4.19,
      texte: "Une pâte, une olive au milieu. Autour, la tomate, la mozzarella, et le four bien chaud.",
      lien: { href: "#pizzas", nom: "Voir les pizzas" },
    },
    {
      id: "grillades",
      titre: "Les Grillades",
      em: 7.14,
      texte: "Une belle pièce, du feu, du sel. Le reste est une question de minutes.",
      lien: { href: "#viandes", nom: "Voir les grillades" },
    },
    {
      id: "pates",
      titre: "Les Pâtes",
      em: 4.62,
      texte: "On les tourne autour de la fourchette, on recommence, et l’assiette est vide.",
      lien: { href: "#pates-carte", nom: "Voir les pâtes" },
    },
  ],

  carte: {
    titre: "La Carte",
    em: 4.57,
    exemple: "Carte d’exemple\u00a0: ces plats sont à remplacer par les vôtres.",
  },

  reserver: {
    titre: "Réserver",
    em: 4.74,
    parTelephone: "Il n’y a plus qu’à le dire au téléphone.",
    parEcrit: "La table est à vous dès que le restaurant vous a répondu.",
  },

  venir: {
    titre: "Venir",
    em: 2.96,
  },
} as const;
