/**
 * PhasenListe – die drei Phasen mit ihren Punkten (@AB-001, @AB-004, @AB-065). Nur Darstellung: Beschriftungen, Ziele und Zusätze kommen
 * vom Aufrufer; der Baustein importiert keinen Router (`onOeffnen` meldet den Punkt). Ein Punkt ist ein Link (`href`), „diese Ansicht“
 * (`aktuell`, kein Link) oder „folgt“ (`href` ist `null`: nicht antippbar, kein Link, mit Zusatz). Tippflächen mindestens 44 Bildpunkte.
 */
import type { ReactElement } from 'react';

export interface PhasenListePunkt {
  id: string;
  label: string;
  /** Ziel des Links; `null` = nicht antippbar („folgt“). */
  href: string | null;
  /** Zusatz unter der Beschriftung („in der heutigen Ansicht“, „folgt“). */
  zusatz?: string;
  /** Der Punkt ist die Ansicht, in der man gerade steht. */
  aktuell?: boolean;
  testId: string;
}

export interface PhasenListePhase {
  id: string;
  titel: string;
  punkte: readonly PhasenListePunkt[];
}

export interface PhasenListeProps {
  phasen: readonly PhasenListePhase[];
  /** Ein Link wurde getippt (Router-Wechsel macht der Aufrufer; der Browser-Sprung auf `href` ist unterdrückt). */
  onOeffnen: (punktId: string, phasenId: string) => void;
}

const ZEILE = 'flex min-h-(--touch-target-minimum) flex-col justify-center rounded-md px-sm';

export function PhasenListe({ phasen, onOeffnen }: PhasenListeProps): ReactElement {
  return (
    <ul className="flex list-none flex-col gap-lg" data-testid="phasenleiste">
      {phasen.map((phase) => (
        <li key={phase.id} data-testid={`phase-${phase.id}`}>
          <h2 className="mb-xs px-sm text-label-lg font-bold text-text-secondary">{phase.titel}</h2>
          <ul className="flex list-none flex-col gap-xs">
            {phase.punkte.map((punkt) => (
              <li key={punkt.id}>
                {punkt.href === null ? (
                  <span className={`${ZEILE} text-text-muted`} data-testid={punkt.testId} aria-disabled="true">
                    <span className="text-body-md">{punkt.label}</span>
                    {punkt.zusatz === undefined ? null : <span className="text-body-sm">{punkt.zusatz}</span>}
                  </span>
                ) : punkt.aktuell === true ? (
                  <span className={`${ZEILE} bg-primary-selected font-semibold text-text-primary`} data-testid={punkt.testId} aria-current="page">
                    <span className="text-body-md">{punkt.label}</span>
                    {punkt.zusatz === undefined ? null : <span className="text-body-sm text-text-secondary">{punkt.zusatz}</span>}
                  </span>
                ) : (
                  <a
                    href={punkt.href}
                    data-testid={punkt.testId}
                    className={`${ZEILE} text-text-primary no-underline`}
                    onClick={(e) => { e.preventDefault(); onOeffnen(punkt.id, phase.id); }}
                  >
                    <span className="text-body-md">{punkt.label}</span>
                    {punkt.zusatz === undefined ? null : <span className="text-body-sm text-text-secondary">{punkt.zusatz}</span>}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
