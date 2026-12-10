/**
 * ArbeitsplatzRahmen – die Spalten des Arbeitsplatzes am Laptop und am Tablet quer (@AB-001): links die Phasen, in der Mitte das Spiel,
 * rechts (später) die umschaltbare Spalte. Nur Anordnung: Inhalte kommen als Plätze (Props), der Baustein kennt weder Rolle noch Turnier
 * und importiert nichts aus `features/`. Tailwind-Klassen nur aus Tokens (@GS-016: Ablage in `components/layout`).
 *
 * Die rechte Spalte gibt es in der ersten Scheibe noch nicht (Reiter folgen mit Scheibe 2/3); ohne `rechts` steht dort kein leerer Streifen.
 */
import type { ReactElement, ReactNode } from 'react';

export interface ArbeitsplatzRahmenProps {
  /** Platz links: die Phasenleiste; ohne sie (Hinweis für kleine Fenster) steht dort nichts. */
  links?: ReactNode;
  /** Platz in der Mitte: das Spiel oder ein Zustand. */
  mitte: ReactNode;
  /** Platz rechts (noch nicht belegt in der ersten Scheibe). */
  rechts?: ReactNode;
  /** Name des linken Bereichs für Bildschirmleser. */
  linksName: string;
  /** Name der Mitte für Bildschirmleser. */
  mitteName: string;
}

export function ArbeitsplatzRahmen({ links, mitte, rechts, linksName, mitteName }: ArbeitsplatzRahmenProps): ReactElement {
  return (
    <div data-testid="arbeitsplatz-rahmen" className="min-h-0 flex grow gap-md bg-background p-md text-text-primary">
      {links === undefined ? null : (
        <nav aria-label={linksName} data-testid="arbeitsplatz-links" className="w-(--sizing-sidebar-width) shrink-0 overflow-y-auto rounded-lg bg-surface p-md">
          {links}
        </nav>
      )}
      <main aria-label={mitteName} data-testid="arbeitsplatz-mitte" className="min-w-0 flex grow flex-col gap-md overflow-y-auto">
        {mitte}
      </main>
      {rechts === undefined ? null : (
        <aside data-testid="arbeitsplatz-rechts" className="w-(--sizing-sidebar-width) shrink-0 overflow-y-auto rounded-lg bg-surface p-md">
          {rechts}
        </aside>
      )}
    </div>
  );
}
