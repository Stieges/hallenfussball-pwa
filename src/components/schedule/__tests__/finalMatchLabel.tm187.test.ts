/** @TM-187: Ein Achtelfinale ohne gespeicherte Bezeichnung heißt „Achtelfinale“, nicht „Finalspiel“. */
import { describe, expect, it } from 'vitest';
import de from '../../../i18n/locales/de/tournament.json';
import en from '../../../i18n/locales/en/tournament.json';
import { finalMatchLabelKey } from '../finalMatchLabel';

describe('@TM-187 Rundenname ohne Bezeichnung', () => {
  it('roundOf16 → eigener Schlüssel mit Text in beiden Sprachen', () => {
    expect(finalMatchLabelKey({ phase: 'roundOf16' })).toBe('finals.labels.roundOf16');
    expect((de.finals.labels as Record<string, string>).roundOf16).toBe('Achtelfinale');
    expect((en.finals.labels as Record<string, string>).roundOf16).toBe('Round of 16');
  });

  it('Gegenbeispiel: ohne bekannte Runde bleibt „Finalspiel“, Viertelfinale unverändert', () => {
    expect(finalMatchLabelKey({ phase: 'final' })).toBe('finals.labels.finalMatch');
    expect(finalMatchLabelKey({ phase: 'quarterfinal' })).toBe('finals.labels.quarterfinal');
  });
});
