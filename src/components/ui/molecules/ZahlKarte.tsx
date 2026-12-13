/**
 * ZahlKarte – die Zahl offener Zeilen mit Zusatz und der Haupttaste „Jetzt prüfen“ (@VS-029, @W3-019): eine Karte, eine Haupttaste (56 Bildpunkte).
 * Nur Darstellung: Zahl und Wörter kommen übersetzt vom Aufrufer; die Zahl steht groß, der Zusatz klein darunter. `wirdGeprueft` zeigt statt einer
 * Zahl den Hinweis, solange es noch keine Messung gibt (nie eine erfundene Zahl).
 */
import type { ReactElement } from 'react';
import { ArbeitsTaste } from './ArbeitsTaste';

export interface ZahlKarteProps {
  titel: string;
  /** Die große Zeile („4 offen, davon eine Warnung“, „Nichts offen“, „Wird geprüft“). */
  zahl: string;
  /** Kleiner darunter („Zuletzt geprüft 14:02“). */
  zusatz?: string;
  taste: { label: string; onKlick: () => void; laeuft: boolean };
}

export function ZahlKarte({ titel, zahl, zusatz, taste }: ZahlKarteProps): ReactElement {
  return (
    <section aria-label={titel} data-testid="was-fehlt-noch-summe" className="flex flex-col gap-sm rounded-md border-w-thin border-solid border-border bg-surface p-md">
      <h2 className="m-0 text-body-md font-bold text-text-secondary">{titel}</h2>
      <p data-testid="was-fehlt-noch-zahl" aria-live="polite" className="m-0 text-headline-sm font-bold wrap-break-word">{zahl}</p>
      {zusatz === undefined ? null : <p className="m-0 text-body-md text-text-secondary">{zusatz}</p>}
      <ArbeitsTaste variant="primary" data-primary onClick={taste.onKlick} laeuft={taste.laeuft} data-testid="was-fehlt-noch-pruefen">{taste.label}</ArbeitsTaste>
    </section>
  );
}
