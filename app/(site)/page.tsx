import { Actes, Definition } from "@/components/accueil/actes";
import { Enseigne } from "@/components/accueil/enseigne";
import { Fin } from "@/components/accueil/fin";
import { Reserver } from "@/components/accueil/reserver";
import { Venir } from "@/components/accueil/venir";
import styles from "@/components/accueil/accueil.module.css";
import { Barre } from "@/components/barre";
import { Carte } from "@/components/carte/carte";
import { DonneesStructurees } from "@/components/donnees-structurees";
import { Dorure } from "@/components/dorure";
import { Entete } from "@/components/entete";
import { Experience } from "@/components/scene/experience";

export default function Accueil() {
  return (
    <>
      <a className="evitement" href="#carte">
        Aller à la carte
      </a>
      <Entete accueil />
      <Experience />
      <main className={styles.page}>
        <Enseigne />
        <Definition />
        <Actes />
        <Carte />
        <Reserver />
        <Venir />
      </main>
      <Fin />
      <Barre accueil />
      <Dorure />
      <DonneesStructurees />
    </>
  );
}
