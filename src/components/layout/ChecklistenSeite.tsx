/**
 * ChecklistenSeite – Aufbau der Seite „Was fehlt noch“ (@VS-028): Kopf mit Rückweg, darunter Hinweis, Zahl, Liste und der Block „Nur dieses Gerät“.
 * Nur Anordnung (Plätze als Props): am Handy eine Spalte, ab Laptop links die Liste und rechts die Zahl. Der Baustein kennt weder Turnier noch Rolle.
 */
import type { ReactElement, ReactNode } from 'react';
import { Icons } from '../ui/Icons';
import { iconSizeValues } from '../../design-tokens';
import stile from './ChecklistenSeite.module.css';

export interface ChecklistenSeiteProps {
  titel: string;
  unter: string;
  /** Rückweg oben links (z. B. „Verwaltung“); `name` ist der Name für Bildschirmleser. */
  zurueck: { label: string; name: string; onZurueck: () => void };
  hinweis?: ReactNode;
  summe: ReactNode;
  liste: ReactNode;
  geraet?: ReactNode;
}

export function ChecklistenSeite({ titel, unter, zurueck, hinweis, summe, liste, geraet }: ChecklistenSeiteProps): ReactElement {
  return (
    <div data-testid="was-fehlt-noch" className="flex min-h-screen flex-col bg-background text-text-primary">
      <header className="flex items-center gap-sm border-w-thin border-solid border-transparent border-b-border bg-surface px-md py-sm">
        <button
          type="button"
          data-testid="was-fehlt-noch-zurueck"
          aria-label={zurueck.name}
          onClick={zurueck.onZurueck}
          className="flex min-h-(--touch-target-minimum) shrink-0 cursor-pointer items-center gap-xs rounded-md border-0 bg-transparent pr-sm pl-xs text-label-lg font-semibold text-text-primary"
        >
          <Icons.ChevronLeft size={iconSizeValues.md} />
          <span>{zurueck.label}</span>
        </button>
        <div className="min-w-0">
          <h1 className="m-0 text-title-lg font-bold wrap-break-word">{titel}</h1>
          <p className="m-0 text-body-md wrap-break-word text-text-secondary">{unter}</p>
        </div>
      </header>
      <main className={stile.seite}>
        {hinweis === undefined ? null : <div className={stile.hinweis}>{hinweis}</div>}
        <div className={stile.summe}>{summe}</div>
        <div className={stile.liste}>{liste}</div>
        {geraet === undefined ? null : <div className={stile.geraet}>{geraet}</div>}
      </main>
    </div>
  );
}
