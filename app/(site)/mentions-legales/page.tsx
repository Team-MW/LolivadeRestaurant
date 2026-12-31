import type { Metadata } from "next";
import { ACompleter } from "@/components/a-completer";
import { Barre } from "@/components/barre";
import { Dorure } from "@/components/dorure";
import { Entete } from "@/components/entete";
import { Titre } from "@/components/titre";
import { adresseComplete } from "@/content/infos";
import { restaurant } from "@/content/restaurant";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Mentions légales",
  alternates: { canonical: "/mentions-legales" },
  robots: { index: false },
};

export default function MentionsLegales() {
  const { nom, telephone, email, legal } = restaurant;
  const editeur = [
    ["Raison sociale", legal.raisonSociale],
    ["Forme et capital", legal.formeEtCapital],
    ["SIRET", legal.siret],
    ["TVA intracommunautaire", legal.tva],
    ["Siège", legal.siege],
    ["Restaurant", adresseComplete],
    ["Téléphone", telephone],
    ...(email ? [["E-mail", email]] : []),
    ["Direction de la publication", legal.directeurPublication],
    ["Hébergement", legal.hebergeur],
  ];
  return (
    <>
      <Entete />
      <main className={styles.page} data-fond="nuit">
        <div className={styles.titre}>
          <Titre as="h1" em={9.12}>
            Mentions légales
          </Titre>
        </div>

        <h2>Éditeur du site</h2>
        <dl>
          {editeur.map(([intitule, valeur]) => (
            <div key={intitule}>
              <dt>{intitule}</dt>
              <dd>{valeur || <ACompleter>information</ACompleter>}</dd>
            </div>
          ))}
        </dl>

        <h2>Contenus</h2>
        <p>Le nom {nom}, le logo, les textes et les images de ce site ne peuvent pas être reproduits sans l’accord du restaurant.</p>

        <h2>Données personnelles</h2>
        <p>
          Ce site ne dépose aucun cookie et n’enregistre aucune donnée. Quand vous composez une demande de réservation, elle reste sur votre appareil jusqu’à ce que vous appeliez
          ou écriviez au restaurant.
        </p>
      </main>
      <Barre />
      <Dorure />
    </>
  );
}
