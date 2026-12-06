/**
 * Ablehnungstext, Nachspielzeit (PR-01, F-1, @AE-022): „Tor Team A, 10(+1)“ ohne Punkt und ohne das Wort „Minute“ (DE) bzw. „minute“ (EN);
 * reguläre Minuten bleiben „…, 13. Minute“ / „…, minute 13“. Braucht eine echte i18next-Instanz (das globale Test-Setup gibt nur Schlüssel zurück).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { EngineEvent, MatchContext } from '../../../../core/match/types';
import type { RejectedEntry } from '../../../../core/match/client/matchCopy';
import deCommon from '../../../../i18n/locales/de/common.json';
import enCommon from '../../../../i18n/locales/en/common.json';
import { describeEvent } from '../rejectionText';

vi.unmock('i18next');

const REGELN = { abschnitte: 2, regulaerEndeMs: 20 * 60_000 };
const TEAMS: MatchContext = { matchId: 'm1', teamAId: 'team-a', teamBId: 'team-b' };
const MATCH = { number: 7, home: 'FC Nord', away: 'SV Süd', teamAId: 'team-a', teamBId: 'team-b', minutenRegeln: REGELN };

function entry(clockMs: number, section: number, teamId: string | null = 'team-a'): RejectedEntry {
  const event: EngineEvent = { id: 'e1', type: 'GOAL', actor: 'helper', at: 1, section, clockMs, teamId, payload: {} };
  return { event, code: 'STALE_BASE', rejectedAt: 2 };
}

let i18n: typeof import('i18next').default;
beforeAll(async () => {
  const mod = await vi.importActual<typeof import('i18next')>('i18next');
  i18n = (mod as unknown as { default: typeof import('i18next').default }).default;
  await i18n.init({ lng: 'de', resources: { de: { common: deCommon }, en: { common: enCommon } } });
});

function zeile(lng: 'de' | 'en', e: RejectedEntry, mitTeam = true): string {
  const d = describeEvent(e, mitTeam ? TEAMS : undefined, MATCH);
  const t = i18n.t.bind(i18n) as unknown as (key: string, options: Record<string, unknown>) => string;
  return t(`common:${d.key}`, { lng, what: d.values.typeKey, team: d.values.team, minute: d.values.minute });
}

describe('@AE-023 @AE-022 Ablehnungstext bei Nachspielzeit (F-1)', () => {
  it('@AE-023 @AE-022 Team und 10:30 im Abschnitt 1 → DE „Team A, 10(+1)“ ohne Punkt und ohne „Minute“', () => {
    const text = zeile('de', entry(630_000, 1));
    expect(text).toMatch(/Team A, 10\(\+1\)$/);
    expect(text).not.toMatch(/Minute/);
  });

  it('@AE-023 @AE-022 Team und 10:30 im Abschnitt 1 → EN „team A, 10(+1)“ ohne „minute“', () => {
    const text = zeile('en', entry(630_000, 1));
    expect(text).toMatch(/team A, 10\(\+1\)$/);
    expect(text).not.toMatch(/minute/i);
  });

  it('@AE-023 @AE-022 20:30 im Abschnitt 2 → „20(+1)“ in DE und EN ohne Wort „Minute“', () => {
    expect(zeile('de', entry(1_230_000, 2))).toMatch(/20\(\+1\)$/);
    expect(zeile('en', entry(1_230_000, 2))).toMatch(/20\(\+1\)$/);
  });

  it('@AE-023 @AE-022 ohne Team (nur Minute) → „…, 10(+1)“ ohne Punkt und ohne „Minute“', () => {
    expect(zeile('de', entry(630_000, 1, null), false)).toMatch(/, 10\(\+1\)$/);
    expect(zeile('en', entry(630_000, 1, null), false)).toMatch(/, 10\(\+1\)$/);
  });

  it('@AE-023 Gegenbeispiel: reguläre Minute 13 bleibt „13. Minute“ (DE) bzw. „minute 13“ (EN)', () => {
    expect(zeile('de', entry(740_000, 2))).toMatch(/Team A, 13\. Minute$/);
    expect(zeile('en', entry(740_000, 2))).toMatch(/team A, minute 13$/);
  });
});
