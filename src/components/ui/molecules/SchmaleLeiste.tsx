/**
 * SchmaleLeiste – die eingeklappte Phasenleiste: je ein Symbol mit Namen für Bildschirmleser (@AB-010). Nur Darstellung: Symbole,
 * Beschriftungen und Ziele kommen vom Aufrufer, der Baustein importiert keinen Router (`onOeffnen` meldet den Eintrag). Ein Eintrag ist
 * ein Link (`href`), „diese Ansicht“ (`aktuell`) oder „folgt“ (`href` ist `null`, nicht antippbar). Tippflächen mindestens 44 Bildpunkte.
 */
import type { ReactElement, ReactNode } from 'react';

export interface SchmaleLeisteEintrag {
  id: string;
  /** Name für Bildschirmleser und Tooltip. */
  label: string;
  symbol: ReactNode;
  /** Ziel des Links; `null` = nicht antippbar („folgt“). */
  href: string | null;
  aktuell?: boolean;
  testId: string;
}

export interface SchmaleLeisteProps {
  eintraege: readonly SchmaleLeisteEintrag[];
  onOeffnen: (id: string) => void;
  testId?: string;
}

const FLAECHE = 'flex min-h-(--touch-target-minimum) min-w-(--touch-target-minimum) items-center justify-center rounded-md';

export function SchmaleLeiste({ eintraege, onOeffnen, testId = 'schmale-leiste' }: SchmaleLeisteProps): ReactElement {
  return (
    <ul className="p-0 flex list-none flex-col items-center gap-xs" data-testid={testId}>
      {eintraege.map((e) => (
        <li key={e.id}>
          {e.href === null ? (
            <span className={`${FLAECHE} text-text-muted`} data-testid={e.testId} aria-disabled="true" title={e.label}>
              <span aria-hidden="true" className="flex">{e.symbol}</span>
              <span className="sr-only">{e.label}</span>
            </span>
          ) : e.aktuell === true ? (
            <span className={`${FLAECHE} bg-primary-selected text-text-primary`} data-testid={e.testId} aria-current="page" title={e.label}>
              <span aria-hidden="true" className="flex">{e.symbol}</span>
              <span className="sr-only">{e.label}</span>
            </span>
          ) : (
            <a
              href={e.href}
              data-testid={e.testId}
              title={e.label}
              className={`${FLAECHE} text-text-primary no-underline`}
              onClick={(ev) => { ev.preventDefault(); onOeffnen(e.id); }}
            >
              <span aria-hidden="true" className="flex">{e.symbol}</span>
              <span className="sr-only">{e.label}</span>
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
