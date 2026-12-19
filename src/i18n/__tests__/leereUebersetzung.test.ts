/**
 * Leere Übersetzung bleibt leer (i18next 27 setzt `returnEmptyString` sonst auf false).
 *
 * `en/tournament.json` hat `scheduleCurrent.clockUnit: ""`, weil englische Uhrzeiten ohne „Uhr“-Zusatz stehen
 * (ScheduleCurrentBlock hängt die Einheit nur an, wenn sie nicht leer ist). Fällt die leere Übersetzung auf die
 * deutsche zurück, zeigt die englische Oberfläche „10:30 Uhr“.
 *
 * Läuft gegen die echte App-Konfiguration aus src/i18n/index.ts (Mocks aufgehoben, jsdom).
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

vi.unmock('i18next');
vi.unmock('react-i18next');

import i18n from '../index';
import { toLooseTranslate, type LooseTranslate } from '../looseTranslate';

/** Dieselbe Zusammensetzung wie in ScheduleCurrentBlock.tsx */
function kickoffText(time: string, t: LooseTranslate): string {
  const unit = t('scheduleCurrent.clockUnit');
  return `${time}${unit === '' ? '' : ` ${unit}`}`;
}

describe('leere Übersetzung (clockUnit)', () => {
  const previous = i18n.language;
  beforeAll(async () => { await i18n.changeLanguage('en'); });
  afterAll(async () => { await i18n.changeLanguage(previous); });

  it('Englisch: Anstoßzeit ohne „Uhr“', () => {
    const t = toLooseTranslate(i18n.getFixedT('en', 'tournament'));
    expect(t('scheduleCurrent.clockUnit')).toBe('');
    expect(kickoffText('10:30', t)).toBe('10:30');
  });

  it('Deutsch: Anstoßzeit mit „Uhr“', () => {
    const t = toLooseTranslate(i18n.getFixedT('de', 'tournament'));
    expect(kickoffText('10:30', t)).toBe('10:30 Uhr');
  });
});
