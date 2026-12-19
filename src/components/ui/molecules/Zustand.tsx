/**
 * Zustand – leer, lädt, Fehler (@AB-045, @AB-046, @AB-062, Baustein „Zustand“ der Etappe 0, hier in Tailwind): nie eine leere weiße Fläche,
 * nie eine erfundene Zahl. Titel, Text, eine Taste und optional eine kleinere Liste weiterer Einträge kommen vom Aufrufer.
 * `laden` zeigt Platzhalter-Balken statt Zahlen (`aria-busy`); `fehler` ist eine Warnung (`role="alert"`), sonst `role="status"`.
 */
import type { ReactElement, ReactNode } from 'react';

export type ZustandVariante = 'laden' | 'leer' | 'fehler';

export interface ZustandAktion {
  label: string;
  onAktion: () => void;
  testId: string;
  /** Der Versuch läuft: die Taste reagiert nicht erneut und meldet `aria-busy` (@AB-062, Rückmeldung bei „Nochmal versuchen“). */
  beschaeftigt?: boolean;
}

export interface ZustandWeitere {
  titel: string;
  eintraege: readonly { id: string; label: string }[];
}

export interface ZustandProps {
  variante: ZustandVariante;
  titel: string;
  text?: string;
  aktion?: ZustandAktion;
  /** Zweiter Weg neben der ersten Taste, ruhiger gestaltet (z. B. „Zur Startseite“ neben „Nochmal versuchen“, @AB-062). */
  zweiteAktion?: ZustandAktion;
  /** Kleiner darunter: weitere Einträge (z. B. die übrigen Felder mit laufendem Spiel, @AB-072). */
  weitere?: ZustandWeitere;
  testId: string;
  /** Nur bei `laden`: statt der beiden Balken ein Aufbau mit Platzhaltern (z. B. die Tafel, @AB-046 Zeile 2). */
  platzhalter?: ReactNode;
}

export function Zustand({ variante, titel, text, aktion, zweiteAktion, weitere, testId, platzhalter }: ZustandProps): ReactElement {
  return (
    <section
      role={variante === 'fehler' ? 'alert' : 'status'}
      aria-busy={variante === 'laden' ? 'true' : undefined}
      data-testid={testId}
      data-variante={variante}
      className="flex flex-col items-start gap-md rounded-lg bg-surface p-lg"
    >
      <h2 className="text-title-lg font-bold text-text-primary">{titel}</h2>
      {text === undefined ? null : <p className="text-body-md text-text-secondary">{text}</p>}
      {variante === 'laden' && platzhalter !== undefined ? platzhalter : null}
      {variante === 'laden' && platzhalter === undefined ? (
        <div aria-hidden="true" className="flex w-full flex-col gap-sm">
          <div className="h-xl w-full rounded-md bg-surface-variant" />
          <div className="h-xl w-full rounded-md bg-surface-variant" />
        </div>
      ) : null}
      {aktion === undefined && zweiteAktion === undefined ? null : (
        <div className="flex flex-wrap items-center gap-sm">
          {aktion === undefined ? null : (
            <button
              type="button"
              data-testid={aktion.testId}
              aria-busy={aktion.beschaeftigt === true ? 'true' : undefined}
              aria-disabled={aktion.beschaeftigt === true ? 'true' : undefined}
              onClick={() => { if (aktion.beschaeftigt !== true) { aktion.onAktion(); } }}
              className="min-h-(--touch-target-primary) rounded-md bg-primary px-lg text-body-md font-semibold text-on-primary"
            >
              {aktion.label}
            </button>
          )}
          {zweiteAktion === undefined ? null : (
            <button
              type="button"
              data-testid={zweiteAktion.testId}
              onClick={zweiteAktion.onAktion}
              className="min-h-(--touch-target-primary) rounded-md border-w-medium border-border-control bg-surface px-lg text-body-md font-semibold text-text-primary"
            >
              {zweiteAktion.label}
            </button>
          )}
        </div>
      )}
      {weitere === undefined || weitere.eintraege.length === 0 ? null : (
        <div className="flex flex-col gap-xs" data-testid={`${testId}-weitere`}>
          <p className="text-label-md text-text-secondary">{weitere.titel}</p>
          <ul className="flex flex-col gap-xs">
            {weitere.eintraege.map((e) => (
              <li key={e.id} className="text-label-md text-text-secondary">{e.label}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
