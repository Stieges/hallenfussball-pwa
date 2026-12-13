/**
 * RueckwegLeiste – Leiste mit der Rückweg-Taste („Zurück zur Liste“) in Bestandsseiten: hält den Seitenrand ein (Abstand nach Token),
 * damit die Taste nicht am Bildschirmrand klebt. Nur Anordnung.
 */
import type { ReactElement, ReactNode } from 'react';

export function RueckwegLeiste({ children, testId }: { children: ReactNode; testId: string }): ReactElement {
  return <div data-testid={testId} className="px-md py-sm">{children}</div>;
}
