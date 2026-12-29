import { carte, exemple } from "@/content/carte";
import { adresseComplete, urlSite } from "@/content/infos";
import { restaurant } from "@/content/restaurant";

/** Fiche du restaurant pour les moteurs de recherche. Seules les informations renseignées y figurent. */
export function DonneesStructurees() {
  const { nom, specialites, adresse, telephone, email, liens } = restaurant;
  const reseaux = [liens.instagram, liens.facebook].filter(Boolean);
  const fiche = {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: nom,
    url: urlSite,
    image: `${urlSite}/opengraph-image.jpg`,
    servesCuisine: specialites.slice(1),
    ...(!exemple && { hasMenu: { "@type": "Menu", url: `${urlSite}/carte`, hasMenuSection: carte.map((f) => ({ "@type": "MenuSection", name: f.titre, hasMenuItem: f.plats.map((p) => ({ "@type": "MenuItem", name: p.nom, description: p.detail, ...(p.prix !== undefined && { offers: { "@type": "Offer", price: p.prix, priceCurrency: "EUR" } }) })) })) } }),
    ...(adresseComplete && { address: { "@type": "PostalAddress", streetAddress: adresse.rue, postalCode: adresse.codePostal, addressLocality: adresse.ville, addressCountry: "FR" } }),
    ...(telephone && { telephone }),
    ...(email && { email }),
    ...(liens.reservation && { acceptsReservations: liens.reservation }),
    ...(reseaux.length > 0 && { sameAs: reseaux }),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(fiche).replace(/</g, "\\u003c") }} />;
}
