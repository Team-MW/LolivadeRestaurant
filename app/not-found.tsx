import type { Metadata } from "next";
import Link from "next/link";
import { Branche, Olive } from "@/components/logo";

export const metadata: Metadata = { title: "Page introuvable" };

export default function PageIntrouvable() {
  return (
    <main className="introuvable">
      <Branche className="branche" olive={false} />
      <div>
        <h1>Cette page est tombée de la branche.</h1>
        <Link className="bouton" href="/">
          Revenir à l’accueil
        </Link>
      </div>
      <Olive className="olive" />
    </main>
  );
}
