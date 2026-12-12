/**
 * FeldUmschalter – Knöpfe „Feld 1“, „Feld 2“ … mit Stand und Restzeit je Feld (@AB-034, @AB-035). Erscheint nur bei zwei oder mehr Feldern.
 * Je Feld ein natives `<button>` mit `aria-pressed` (genau einer gedrückt); keine `radiogroup`- und keine Tabs-Rolle, also keine Pfeiltasten-Pflicht.
 * Die Beschriftung kommt vom Aufrufer: läuft auf dem Feld ein Spiel, stehen Stand und Restzeit da, sonst `zwischenText` („zwischen den Spielen“),
 * nie „0 : 0“ oder „00:00“ für ein Spiel, das nicht läuft (@AB-045). Fachfrei: nichts aus `features/`, kein Router.
 */
import type { ReactElement } from 'react';

export interface FeldUmschalterEintrag {
  nummer: number;
  /** „Feld 2“ */
  name: string;
  /** „1 : 0“; `null`, wenn auf dem Feld kein Spiel läuft. */
  stand: string | null;
  /** „4:10“; `null`, wenn auf dem Feld kein Spiel läuft. */
  rest: string | null;
  /** Text ohne laufendes Spiel („zwischen den Spielen“). */
  zwischenText: string;
  /** Zugänglicher Name des Knopfs: Feld, Stand und Restzeit („Feld 2, 1 zu 0, noch 4:10“). */
  ansage: string;
}

export interface FeldUmschalterProps {
  eintraege: readonly FeldUmschalterEintrag[];
  /** Nummer des gezeigten Felds. */
  gewaehlt: number;
  onWaehle: (nummer: number) => void;
  /** Name der Gruppe für Bildschirmleser („Feld wählen“). */
  name: string;
  testId: string;
}

const KNOPF = [
  'flex min-h-(--touch-target-minimum) min-w-0 flex-1 cursor-pointer flex-wrap items-center justify-between gap-x-sm rounded-md border-w-medium border-border-control px-md',
  'bg-surface text-text-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary',
].join(' ');

export function FeldUmschalter({ eintraege, gewaehlt, onWaehle, name, testId }: FeldUmschalterProps): ReactElement | null {
  if (eintraege.length < 2) { return null; }
  return (
    <nav aria-label={name} data-testid={testId} className="flex w-full flex-wrap gap-sm">
      {eintraege.map((e) => (
        <button
          key={e.nummer} type="button" aria-pressed={e.nummer === gewaehlt} aria-label={e.ansage}
          data-testid={`${testId}-${String(e.nummer)}`} onClick={() => { onWaehle(e.nummer); }} className={KNOPF}
        >
          <span className="text-body-md font-bold">{e.name}</span>
          <span className="text-label-md">
            {e.stand !== null && e.rest !== null ? `${e.stand} · ${e.rest}` : e.zwischenText}
          </span>
        </button>
      ))}
    </nav>
  );
}
