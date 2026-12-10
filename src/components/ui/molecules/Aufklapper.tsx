/**
 * Aufklapper – Knopf, der eine Seitenleiste ein- oder ausklappt (@AB-010, @AB-012). Ein natives `<button>` mit `aria-expanded` und
 * `aria-controls`; der Name bleibt in beiden Zuständen gleich, den Zustand sagt `aria-expanded`. Mindestens 44 Bildpunkte, Enter und
 * Leertaste trägt der Browser. Der Baustein klappt nichts selbst: der Aufrufer hält den Zustand (je Gerät gemerkt) und hängt den Knopf
 * an derselben Stelle ein, damit der Fokus beim Einklappen auf dem Knopf bleibt (kein `inert`, kein Fokus-Sprung).
 */
import type { ReactElement } from 'react';
import { Icons } from '../Icons';
import { iconSizeValues } from '../../../design-tokens';

export interface AufklapperProps {
  offen: boolean;
  /** Der Knopf liegt links oder rechts; bestimmt die Richtung des Pfeils. */
  seite: 'links' | 'rechts';
  /** Name des Knopfs für Bildschirmleser (bleibt gleich, z. B. „Phasenleiste“). */
  name: string;
  /** Kennung des geregelten Bereichs (`aria-controls`). */
  steuert: string;
  onUmklappen: () => void;
  testId: string;
}

export function Aufklapper({ offen, seite, name, steuert, onUmklappen, testId }: AufklapperProps): ReactElement {
  // offen: der Pfeil zeigt zum Rand (einklappen); zu: der Pfeil zeigt in die Mitte (aufklappen)
  const nachLinks = (seite === 'links') === offen;
  const Pfeil = nachLinks ? Icons.ChevronLeft : Icons.ChevronRight;
  return (
    <button
      type="button"
      aria-expanded={offen}
      aria-controls={steuert}
      aria-label={name}
      title={name}
      data-testid={testId}
      onClick={onUmklappen}
      className="p-0 flex min-h-(--touch-target-minimum) min-w-(--touch-target-minimum) cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-text-primary"
    >
      <Pfeil size={iconSizeValues.md} />
    </button>
  );
}
