/**
 * protokollZeit (PR-01, @AE-021, @AE-023, @SL-184): die Zeit einer Zeile im Spielverlauf.
 * Reguläre Zeit zeigt die Spielminute („13'“, durchlaufend über das ganze Spiel, aus `clockMs` und Abschnitt);
 * die Verlängerung bleibt bis PR-25 bei mm:ss, weil „20(+n)“ dort zusammen mit Zuschauer-Seite und Export eingeschaltet wird.
 * Rein, ohne React.
 */
import { inVerlaengerung, spielminute, type MinutenRegeln } from '../../../core/match/spielminute';
import type { RuntimeMatchEvent } from '../../../types/tournament';
import { formatTime } from './protocolEntries';

type ProtokollEreignis = Pick<RuntimeMatchEvent, 'timestampSeconds' | 'clockMs' | 'section'>;

export function protokollZeit(event: ProtokollEreignis, regeln?: MinutenRegeln | null): string {
  if (inVerlaengerung(event.section, regeln)) {
    return formatTime(event.timestampSeconds);
  }
  const minute = spielminute({
    clockMs: event.clockMs ?? event.timestampSeconds * 1000,
    abschnitt: event.section,
    phase: 'regular',
    regulaerEndeMs: regeln?.regulaerEndeMs ?? null,
    verlaengerungAbMs: null,
    abschnitte: regeln?.abschnitte ?? null,
  });
  return minute === null ? formatTime(event.timestampSeconds) : minute.text;
}
