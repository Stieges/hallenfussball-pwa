// @vitest-environment jsdom
/**
 * @W4-057 (V2, V3): Der Hinweis „mit diesen Einschränkungen“ nennt jeden festen Wert, auch Pause 0, und in der Sprache
 * der Oberfläche.
 */
import { describe, it, expect, vi, afterAll } from 'vitest';
import i18next from 'i18next';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../test/realDeI18n';
import { buildConstraintsList } from '../utils/smartConfigCalculator';
import enSport from '../../../i18n/locales/en/sport.json';
import enWizard from '../../../i18n/locales/en/wizard.json';

await initRealDeI18n();
i18next.addResourceBundle('en', 'sport', enSport);
i18next.addResourceBundle('en', 'wizard', enWizard);
afterAll(async () => { await i18next.changeLanguage('de'); });

describe('@W4-057 Einschränkungen im Hinweis', () => {
  it('nur „Pause 0“ fest → keine leere Klammer', () => {
    expect(buildConstraintsList({ breakDuration: 0 })).toEqual(['0 Minuten Pause']);
  });

  it('Gegenbeispiel: ohne feste Werte bleibt die Liste leer', () => {
    expect(buildConstraintsList({})).toEqual([]);
  });

  it('Englisch: alle Werte englisch', async () => {
    await i18next.changeLanguage('en');
    expect(buildConstraintsList({ teams: 8, fields: 2, gameDuration: 10, breakDuration: 0 }))
      .toEqual(['8 teams', '2 fields', '10 minutes game duration', '0 minutes break']);
    expect(buildConstraintsList({ fields: 1, gameDuration: 1 })).toEqual(['1 field', '1 minute game duration']);
  });
});
