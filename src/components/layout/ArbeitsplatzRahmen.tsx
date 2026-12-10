/**
 * ArbeitsplatzRahmen – die Spalten des Arbeitsplatzes am Laptop und am Tablet quer (@AB-001): links die Phasen, in der Mitte das Spiel,
 * rechts die umschaltbare Spalte. Nur Anordnung: Inhalte kommen als Plätze (Props), der Baustein kennt weder Rolle noch Turnier und
 * importiert nichts aus `features/`. Tailwind-Klassen nur aus Tokens (@GS-016: Ablage in `components/layout`).
 *
 * Seitenleisten einklappen (@AB-010, @AB-012): Der Aufrufer hält den Zustand. Eingeklappt steht statt des Inhalts die schmale Leiste
 * (`linksSchmal`, `rechtsSchmal`); der Inhalt ist dann aus dem Baum genommen (nie `inert`, nie nur versteckt). Der Aufklapper bleibt an
 * derselben Stelle, damit der Fokus beim Einklappen auf dem Knopf bleibt. Es gibt keine Bewegung (kein Übergang), also auch keine bei
 * `prefers-reduced-motion`. Die offene Breite ist das Token der Seitenleiste, links höchstens ein Fünftel des Fensters, rechts (noch leer) ein Zehntel.
 *
 * Die rechte Spalte hat in der ersten Scheibe noch keinen Inhalt (Reiter folgen mit Scheibe 2/3); ohne `rechts` steht dort nichts.
 */
import type { ReactElement, ReactNode } from 'react';
import { Aufklapper } from '../ui/molecules/Aufklapper';

export interface ArbeitsplatzRahmenProps {
  /** Platz links: die Phasenleiste; ohne sie (Hinweis für kleine Fenster) steht dort nichts. */
  links?: ReactNode;
  /** Die eingeklappte linke Leiste (Symbole). */
  linksSchmal?: ReactNode;
  /** Die linke Seitenleiste ist offen (Vorgabe: ja). */
  linksOffen?: boolean;
  /** Ohne diese Funktion gibt es keinen Aufklapper links. */
  onLinksUmklappen?: () => void;
  /** Platz in der Mitte: das Spiel oder ein Zustand. */
  mitte: ReactNode;
  /** Kopfzeile über der Mitte, rechtsbündig (die Taste „Vollbild“); liegt außerhalb der Mitte, damit dort nur Spielinhalt steht. */
  mitteKopf?: ReactNode;
  /** Platz rechts. */
  rechts?: ReactNode;
  rechtsSchmal?: ReactNode;
  rechtsOffen?: boolean;
  onRechtsUmklappen?: () => void;
  /** Name des linken Bereichs für Bildschirmleser. */
  linksName: string;
  /** Name der Mitte für Bildschirmleser. */
  mitteName: string;
  /** Name des rechten Bereichs für Bildschirmleser. */
  rechtsName?: string;
}

const OFFEN_LINKS = 'w-[min(var(--sizing-sidebar-width),20vw)]';
/** Die rechte Spalte ist in der ersten Scheibe noch leer (nur ein Platzhalter) und bleibt schmal, damit die Mitte der Tafel genug Breite behält (gemessen: Teamname bricht sonst am Bindestrich). */
const OFFEN_RECHTS = 'w-[min(var(--sizing-sidebar-width),10vw)]';
const SPALTE = 'flex shrink-0 flex-col gap-sm overflow-y-auto rounded-lg bg-surface p-sm';
const LINKS_ID = 'arbeitsplatz-links-bereich';
const RECHTS_ID = 'arbeitsplatz-rechts-bereich';

export function ArbeitsplatzRahmen({
  links, linksSchmal, linksOffen = true, onLinksUmklappen,
  mitte, mitteKopf,
  rechts, rechtsSchmal, rechtsOffen = true, onRechtsUmklappen,
  linksName, mitteName, rechtsName,
}: ArbeitsplatzRahmenProps): ReactElement {
  return (
    <div data-testid="arbeitsplatz-rahmen" className="min-h-0 flex grow gap-md bg-background p-md text-text-primary">
      {links === undefined ? null : (
        <nav id={LINKS_ID} aria-label={linksName} data-testid="arbeitsplatz-links" data-offen={linksOffen} className={`${SPALTE} ${linksOffen ? OFFEN_LINKS : 'items-center'}`}>
          {onLinksUmklappen === undefined ? null : (
            <div className={linksOffen ? 'flex justify-end' : 'flex'}>
              <Aufklapper offen={linksOffen} seite="links" name={linksName} steuert={LINKS_ID} onUmklappen={onLinksUmklappen} testId="arbeitsplatz-links-aufklapper" />
            </div>
          )}
          {linksOffen ? <div className="p-sm">{links}</div> : linksSchmal}
        </nav>
      )}
      <div className="min-w-0 flex grow flex-col gap-md">
        {mitteKopf === undefined ? null : <div className="flex justify-end">{mitteKopf}</div>}
        <main aria-label={mitteName} data-testid="arbeitsplatz-mitte" className="min-h-0 flex grow flex-col gap-md overflow-y-auto">
          {mitte}
        </main>
      </div>
      {rechts === undefined ? null : (
        <aside id={RECHTS_ID} aria-label={rechtsName} data-testid="arbeitsplatz-rechts" data-offen={rechtsOffen} className={`${SPALTE} ${rechtsOffen ? OFFEN_RECHTS : 'items-center'}`}>
          {onRechtsUmklappen === undefined ? null : (
            <div className={rechtsOffen ? 'flex justify-start' : 'flex'}>
              <Aufklapper offen={rechtsOffen} seite="rechts" name={rechtsName ?? ''} steuert={RECHTS_ID} onUmklappen={onRechtsUmklappen} testId="arbeitsplatz-rechts-aufklapper" />
            </div>
          )}
          {rechtsOffen ? <div className="p-sm">{rechts}</div> : rechtsSchmal}
        </aside>
      )}
    </div>
  );
}
