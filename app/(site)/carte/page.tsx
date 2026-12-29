import type { Metadata } from "next";
import { Barre } from "@/components/barre";
import { Carte } from "@/components/carte/carte";
import { Dorure } from "@/components/dorure";
import { Entete } from "@/components/entete";

export const metadata: Metadata = {
  title: "La carte",
  description: "La carte de L’Olivade : les pizzas, les grillades et les pâtes.",
  alternates: { canonical: "/carte" },
};

/** La carte seule, sans animation : pour le QR code des tables. */
export default function PageCarte() {
  return (
    <>
      <Entete />
      <main>
        <Carte seule />
      </main>
      <Barre />
      <Dorure />
    </>
  );
}
