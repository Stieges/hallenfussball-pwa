/**
 * Einstieg „Offene Punkte“ (@TM-110, @FU-131, @FU-132; Daniel 18.12., Variante A): der EINE Knopf im Kopf der Verwaltung und im Cockpit-Kopf
 * ersetzt die zwei früheren (Klärungsliste mit Fragezeichen, Folgen-Hinweise mit Doppelpfeil). Nur für die Turnierleitung; die Ansicht öffnet
 * über `?offen=1` (URL-ROUTING: Zustand in der Adresse, Zurück schließt sie, Neuladen behält sie), `&abschnitt=` und `&hinweis=` setzen das Sprungziel.
 * - `variant="kopf"` (Verwaltung): zeigt `gesamt` (offene Einträge + offene Folgen + ungesehene Hinweise der Klärungsliste, je Gerät); ohne
 *   offene Punkte ein ruhiger Knopf mit Haken, ohne Zahl.
 * - `variant="cockpit"` (@FU-132): unauffällig, zeigt nur `sperrend` (ohne Hinweise) und verschwindet ohne offene Punkte.
 * - `compact` (Handy, nur Kopf): der Knopf bekommt eine eigene Zeile über die ganze Breite.
 * Ob der Cockpit-Kopf den Knopf zeigt, steuert `OFFENE_PUNKTE_IM_COCKPIT_KOPF` (Q8, Daniel 23.10.).
 */
import { useEffect, type ReactElement } from 'react';
import { useSearchParams } from 'react-router-dom';
import { cssVars } from '../../design-tokens';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import type { Tournament } from '../../types/tournament';
import { OffenePunkteAnsicht } from './OffenePunkteAnsicht';
import { OffenePunkteKnopf } from './OffenePunkteKnopf';
import {
  OFFENE_PUNKTE_PARAM, leseAbschnitt, leseHinweis, migriereAlteParameter, mitAbschnitt, mitOffenePunkte, ohneOffenePunkte,
} from './offenePunkteRoute';
import { useOffenePunkte, type OffenePunkteState } from './useOffenePunkte';

/** Q8 (Daniel 23.10.): Einstieg auch im Cockpit-Kopf – hier ab- oder anschalten. */
export const OFFENE_PUNKTE_IM_COCKPIT_KOPF = true;

export interface OffenePunkteEinstiegProps {
  tournament: Tournament;
  compact?: boolean;
  variant?: 'kopf' | 'cockpit';
}

export function OffenePunkteEinstieg(props: OffenePunkteEinstiegProps): ReactElement | null {
  const [params] = useSearchParams();
  const state = useOffenePunkte(props.tournament.id, params.get(OFFENE_PUNKTE_PARAM) === '1');
  return <OffenePunkteEinstiegAnzeige {...props} state={state} />;
}

/** Die Anzeige zu einem Zustand (Hook-frei bis auf Adresse und Breite): der Prüfstand und die Tests nutzen sie direkt. */
export function OffenePunkteEinstiegAnzeige({ tournament, compact = false, variant = 'kopf', state }: OffenePunkteEinstiegProps & { state: OffenePunkteState }): ReactElement | null {
  const [params, setParams] = useSearchParams();
  const { isMobile } = useBreakpoint();
  const istOffen = state.enabled && params.get(OFFENE_PUNKTE_PARAM) === '1';
  const cockpit = variant === 'cockpit';

  // alte Adressen (?klaerung=1, ?folgen=1[&hinweis=]) kommen aus Lesezeichen und alten Abschluss-Links: einmal umschreiben
  useEffect(() => {
    const neu = migriereAlteParameter(params);
    if (neu !== null) {
      setParams(neu, { replace: true });
    }
  }, [params, setParams]);

  const zahl = cockpit ? state.zahlen.sperrend : state.zahlen.gesamt;
  const zeigeKnopf = state.enabled && (!cockpit || zahl > 0);
  if (!zeigeKnopf && !istOffen) {
    return null;
  }
  const knopf = (
    <OffenePunkteKnopf variant={variant} zahl={zahl} schmal={isMobile} onOeffnen={() => setParams(mitOffenePunkte(params))} />
  );
  return (
    <>
      {zeigeKnopf && (cockpit ? knopf : <span style={compact ? { flex: '1 1 100%', display: 'flex' } : { display: 'flex', marginRight: cssVars.spacing.sm }}>{knopf}</span>)}
      {istOffen && (
        <OffenePunkteAnsicht
          tournament={tournament}
          state={state}
          onClose={() => setParams(ohneOffenePunkte(params), { replace: true })}
          onSpringe={(abschnitt) => setParams(mitAbschnitt(params, abschnitt), { replace: true })}
          {...(leseAbschnitt(params) === undefined ? {} : { abschnitt: leseAbschnitt(params) })}
          {...(leseHinweis(params) === undefined ? {} : { hervorgehoben: leseHinweis(params) })}
        />
      )}
    </>
  );
}
