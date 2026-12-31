/** Gruppen mit Überschrift für eine Frage: Auswahlkarten (eins aus vielen) oder Häkchen, dazu Zeilen und Abstand darunter. */
import { useId, type ReactNode } from 'react';

export function ChoiceGroup({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <>
      <h3 id={titleId} className="m-0 mb-md text-body-md font-semibold text-text-primary">{title}</h3>
      <div role="radiogroup" aria-labelledby={titleId} className="flex flex-col gap-sm">{children}</div>
    </>
  );
}

export function CheckboxGroup({ title, children, 'data-testid': testId }: { title: string; children: ReactNode; 'data-testid'?: string }) {
  return (
    <fieldset className="m-0 p-0 mt-md border-0" data-testid={testId}>
      <legend className="m-0 p-0 text-body-md font-semibold text-text-primary">{title}</legend>
      {children}
    </fieldset>
  );
}

export function SecondaryLines({ lines, 'data-testid': testId }: { lines: readonly string[]; 'data-testid'?: string }) {
  return (
    <ul className="m-0 p-0 mt-sm flex list-none flex-col gap-sm text-body-sm text-text-secondary" data-testid={testId}>
      {lines.map((line) => <li key={line}>{line}</li>)}
    </ul>
  );
}

export function SpacedAbove({ space, children }: { space: 'sm' | 'md'; children: ReactNode }) {
  return <div className={space === 'sm' ? 'mt-sm' : 'mt-md'}>{children}</div>;
}
