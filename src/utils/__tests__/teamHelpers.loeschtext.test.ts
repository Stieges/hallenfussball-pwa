/**
 * Text der Rückfrage „Team entfernen?“ (@ET-076, Fassung nach Review): ein Absatz, je Lage nur die zutreffenden Sätze,
 * mit den echten Übersetzungen DE und EN.
 */
import { createInstance } from 'i18next';
import { describe, expect, it, vi } from 'vitest';
import de from '../../i18n/locales/de/tournament.json';
import en from '../../i18n/locales/en/tournament.json';
import { toLooseTranslate } from '../../i18n/looseTranslate';
import { getTeamDeletionWarning, type TeamMatchAnalysis } from '../teamHelpers';

// Echtes i18next statt des Passthrough-Mocks aus src/test/setup.ts.
vi.unmock('i18next');

const i18n = createInstance();
void i18n.init({ lng: 'de', initAsync: false, resources: { de: { tournament: de }, en: { tournament: en } } });

const text = (lng: 'de' | 'en', kept: number, open: number): string => {
  const t = i18n.getFixedT(lng, 'tournament');
  const analysis = { teamName: 'SV Süd', matchesProtected: kept, matchesUnprotected: open } as TeamMatchAnalysis;
  return getTeamDeletionWarning(analysis, toLooseTranslate(t));
};

describe('@ET-076 Text vor dem Entfernen', () => {
  it.each<[number, number, string, string]>([
    [1, 2,
      '1 gespieltes Spiel bleibt erhalten. 2 offene Spiele werden gelöscht. Sie kommen nicht zurück, auch wenn du SV Süd wiederherstellst.',
      '1 played match is kept. 2 open matches will be deleted. They will not come back, even if you restore SV Süd.'],
    [2, 1,
      '2 gespielte Spiele bleiben erhalten. 1 offenes Spiel wird gelöscht. Es kommt nicht zurück, auch wenn du SV Süd wiederherstellst.',
      '2 played matches are kept. 1 open match will be deleted. It will not come back, even if you restore SV Süd.'],
    [1, 0, '1 gespieltes Spiel bleibt erhalten.', '1 played match is kept.'],
    [2, 0, '2 gespielte Spiele bleiben erhalten.', '2 played matches are kept.'],
    [0, 1,
      '1 offenes Spiel wird gelöscht. SV Süd wird ganz gelöscht und lässt sich nicht wiederherstellen.',
      '1 open match will be deleted. SV Süd will be deleted completely and cannot be restored.'],
    [0, 3,
      '3 offene Spiele werden gelöscht. SV Süd wird ganz gelöscht und lässt sich nicht wiederherstellen.',
      '3 open matches will be deleted. SV Süd will be deleted completely and cannot be restored.'],
    [0, 0,
      'SV Süd wird ganz gelöscht und lässt sich nicht wiederherstellen.',
      'SV Süd will be deleted completely and cannot be restored.'],
  ])('%i gespielt, %i offen', (kept, open, deText, enText) => {
    expect(text('de', kept, open)).toBe(deText);
    expect(text('en', kept, open)).toBe(enText);
  });
});
