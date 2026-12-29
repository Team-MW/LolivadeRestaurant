import styles from "./decor.module.css";

/**
 * Image fixe d’un décor, tirée de la scène 3D. Elle ne s’affiche (et ne se télécharge) que si l’animation
 * ne peut pas tourner : mouvement réduit demandé, pas de WebGL, ou pas de JavaScript.
 */
export function Decor({ nom, urgent = false }: { nom: string; urgent?: boolean }) {
  return (
    <picture className={styles.decor}>
      <source media="(max-aspect-ratio: 1/1)" srcSet={`/decors/${nom}-portrait.webp`} />
      {/* eslint-disable-next-line @next/next/no-img-element -- image de secours : le cadrage change avec le format, sans passer par l’optimiseur */}
      <img src={`/decors/${nom}.webp`} alt="" loading={urgent ? "eager" : "lazy"} decoding="async" />
    </picture>
  );
}
