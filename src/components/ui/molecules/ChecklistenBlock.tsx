/**
 * ChecklistenBlock – Anordnung auf der Seite „Was fehlt noch“ (@VS-022, @VS-036): `ChecklistenStapel` stellt Blöcke in einer Spalte untereinander,
 * `ChecklistenBlock` ist ein Abschnitt mit Überschrift und Erklärsatz (z. B. „Nur dieses Gerät“). Nur Anordnung, keine Logik.
 */
import type { ReactElement, ReactNode } from 'react';

export function ChecklistenStapel({ children }: { children: ReactNode }): ReactElement {
  return <div className="flex flex-col gap-md">{children}</div>;
}

export interface ChecklistenBlockProps {
  titel: string;
  text: string;
  testId: string;
  children: ReactNode;
}

export function ChecklistenBlock({ titel, text, testId, children }: ChecklistenBlockProps): ReactElement {
  return (
    <section data-testid={testId} className="flex flex-col gap-sm">
      <h2 className="m-0 text-body-md font-bold text-text-secondary">{titel}</h2>
      <p className="m-0 text-body-md text-text-secondary">{text}</p>
      {children}
    </section>
  );
}
