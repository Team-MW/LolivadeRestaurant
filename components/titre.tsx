import styles from "./titre.module.css";

interface TitreProps {
  children: string;
  /** Largeur du texte en em : le titre remplit exactement sa colonne, comme le mot de l’enseigne. */
  em: number;
  as?: "h1" | "h2";
  ton?: "or" | "encre";
  className?: string;
}

/**
 * Grand titre gravé, comme l’enseigne pendant le chargement : un trait d’or, qu’une lumière allume à l’entrée dans
 * l’écran (voir components/dorure.tsx).
 */
export function Titre({ children, em, as: Tag = "h2", ton = "or", className }: TitreProps) {
  return (
    <Tag className={`${styles.titre} ${styles[ton]} ${className ?? ""}`} style={{ "--em": em } as React.CSSProperties} data-dore="">
      <span className={styles.fond} aria-hidden="true">
        {children}
      </span>
      <span className={styles.trace}>{children}</span>
    </Tag>
  );
}
