/** Une information que seul le restaurant peut donner (à remplir dans content/restaurant.ts). */
export function ACompleter({ children }: { children: string }) {
  return <span className="a-completer">{children} à compléter</span>;
}
