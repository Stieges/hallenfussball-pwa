/**
 * ChecklistenListe – gerahmte Liste für Zeilen von „Was fehlt noch“ (@VS-022): Trennlinien zwischen den Zeilen, optional eine Überschrift.
 * Nur Anordnung; die Zeilen (`ChecklistenZeile`) kommen als Kinder. Ein Eintrag je `<li>`.
 */
import type { ReactElement, ReactNode } from 'react';

export interface ChecklistenListeProps {
  /** Je Eintrag Schlüssel und Inhalt. */
  eintraege: readonly { id: string; inhalt: ReactNode }[];
  testId: string;
  /** Id für `aria-controls`/Zuordnung (z. B. beim eingeklappten Block). */
  id?: string;
}

export function ChecklistenListe({ eintraege, testId, id }: ChecklistenListeProps): ReactElement {
  return (
    <ul id={id} data-testid={testId} className="m-0 p-0 flex list-none flex-col overflow-hidden rounded-md border-w-thin border-solid border-border bg-surface">
      {eintraege.map((e, i) => (
        <li key={e.id} className={i === 0 ? '' : 'border-w-thin border-solid border-transparent border-t-border'}>{e.inhalt}</li>
      ))}
    </ul>
  );
}
