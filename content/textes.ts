/** Les textes du site. \u00a0 et \u202f sont des espaces insécables (typographie française). */
export const textes = {
  titreSite: "L’Olivade, restaurant et pizzeria à Blagnac",
  description: "Pizzas, grillades et pâtes à Blagnac, 5 avenue Léonard de Vinci. Ouvert midi et soir, du lundi au samedi. Réservation au 05 61 71 40 00.",

  enseigne: {
    invitation: "Suivez l’olive",
  },

  olivade: {
    titre: "Olivade",
    nature: "nom féminin",
    sens: "La cueillette des olives.",
    maison: "Ici, tout ce qui vient après\u00a0: une pizza qui sort du four, une viande sur le gril, un plat de pâtes.",
  },

  actes: [
    {
      id: "pizza",
      titre: "La Pizza",
      em: 3.98,
      texte: "Une pâte, une olive au milieu. Autour, la tomate, la mozzarella, et le four bien chaud.",
      lien: { href: "#pizzas", nom: "Voir les pizzas" },
    },
    {
      id: "grillades",
      titre: "Les Grillades",
      em: 6.58,
      texte: "Une belle pièce, du feu, du sel. Le reste est une question de minutes.",
      lien: { href: "#viandes", nom: "Voir les grillades" },
    },
    {
      id: "pates",
      titre: "Les Pâtes",
      em: 4.3,
      texte: "On les tourne autour de la fourchette, on recommence, et l’assiette est vide.",
      lien: { href: "#pates-carte", nom: "Voir les pâtes" },
    },
  ],

  carte: {
    titre: "La Carte",
    exemple: "Carte d’exemple\u00a0: ces plats sont à remplacer par les vôtres.",
  },

  reserver: {
    titre: "Réserver",
    parTelephone: "Il n’y a plus qu’à le dire au téléphone.",
    parEcrit: "La table est à vous dès que le restaurant vous a répondu.",
  },

  venir: {
    titre: "Venir",
  },
} as const;
