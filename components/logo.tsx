import { BRANCH_VIEWBOX, LEAF_PATHS, LOGO_VIEWBOX, OLIVE_PATH, STALK_PATH, STEM_PATH, WORD_PATHS } from "./logo-paths";

const boite = (v: { x: number; y: number; width: number; height: number }) => `${v.x} ${v.y} ${v.width} ${v.height}`;

interface LogoProps {
  className?: string;
  /** Nom lu par les lecteurs d’écran ; sans titre, le dessin est décoratif. */
  titre?: string;
}

const accessible = (titre?: string) => (titre ? { role: "img", "aria-label": titre } : { "aria-hidden": true });

function Rameau({ olive = true }: { olive?: boolean }) {
  return (
    <>
      <path d={STEM_PATH} />
      <path d={STALK_PATH} />
      <path fillRule="evenodd" d={LEAF_PATHS.join("")} />
      {olive && <path fillRule="evenodd" d={OLIVE_PATH} />}
    </>
  );
}

/** Le logo complet : la branche et le mot. */
export function Logo({ className, titre }: LogoProps) {
  return (
    <svg className={className} viewBox={boite(LOGO_VIEWBOX)} fill="currentColor" {...accessible(titre)}>
      <Rameau />
      <path fillRule="evenodd" d={WORD_PATHS.join("")} />
    </svg>
  );
}

export function Branche({ className, titre, olive }: LogoProps & { olive?: boolean }) {
  return (
    <svg className={className} viewBox={boite(BRANCH_VIEWBOX)} fill="currentColor" {...accessible(titre)}>
      <Rameau olive={olive} />
    </svg>
  );
}

/** L’olive seule : le fil conducteur du site. */
export function Olive({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="504 -254 86 80" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d={OLIVE_PATH} />
    </svg>
  );
}
