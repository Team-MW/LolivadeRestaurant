import styles from "./decor.module.css";

/**
 * Image fixe d’un décor, tirée de la scène 3D. Elle ne s’affiche (et ne se télécharge) que si l’animation
 * ne peut pas tourner : mouvement réduit demandé, pas de WebGL, ou pas de JavaScript.
 */
export function Decor({ nom }: { nom: string }) {
  return (
    <picture className={styles.decor}>
      <source media="(max-aspect-ratio: 1/1)" srcSet={`/decors/${nom}-portrait.webp`} />
      <img src={`/decors/${nom}.webp`} alt="" loading="lazy" decoding="async" />
    </picture>
  );
}
