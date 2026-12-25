/**
 * @TM-183: die unbekannte Seite zeigt „noch offen“ – Spielplan/Seiten-Ansicht (Zuschauer, Monitor, Verwaltung) und PDF, DE und EN.
 */
import { describe, expect, it, vi } from 'vitest';
import { awaitingLabel, slotLabel } from '../originText';
import { sideView, type SideContext } from '../sides';
import { sideLabel } from '../../../lib/pdf/matchSides';
import { buildPdfTexts } from '../../../lib/pdf/translations';
import { translatorFor } from '../../../lib/pdf/__tests__/pdfText';
import type { ScheduledMatch } from '../../generators';
import type { Match } from '../../../types/tournament';
import { pendingSlot, teamSlot } from '../../models/matchSlot';
import { zukunftsQuelle } from '../../../test/unbekannteHerkunftFixtures';
import { testUuid } from '../../../test/testIds';

vi.mock('i18next', async () => (await import('./realI18n')).realI18nModule());

const NORD = testUuid(1);
const teams = [{ id: NORD, name: 'FC Nord' }];
const WOERTER = [['de', 'noch offen'], ['en', 'to be decided']] as const;

const ctx = (locale: 'de' | 'en', audience: SideContext['audience'], groupOrigin = true): SideContext => ({
  audience, locale, rules: { groupOrigin }, edition: 'plan', labels: { teams, matches: [], locale },
});

describe.each(WOERTER)('@TM-183 Anzeige (%s)', (locale, offen) => {
  it('@TM-183 Spielplan und Cockpit: „noch offen“', () => {
    const slot = pendingSlot(zukunftsQuelle());
    expect(slotLabel(slot, { teams, matches: [], locale })).toBe(offen);
    expect(slotLabel(slot, { teams, matches: [], locale, hidePendingOrigin: true })).toBe(offen);
  });

  it.each(['organizer', 'viewer', 'screen'] as const)('@TM-183 Seiten-Ansicht (%s): „noch offen“, auch in der Vorlage', (audience) => {
    const match = { slotA: teamSlot(NORD), slotB: pendingSlot(zukunftsQuelle()), originB: zukunftsQuelle(), isFinal: true } as Match;
    expect(sideView(match, 'B', ctx(locale, audience)).label).toBe(offen);
    expect(sideView(match, 'B', ctx(locale, audience, false)).label).toBe(offen);
    expect(sideView(match, 'B', { ...ctx(locale, audience), edition: 'blank' }).label).toBe(offen);
  });

  it('@TM-183 besetzter Platz mit unbekannter Herkunft: Teamname, keine Zeile „noch offen“ darunter', () => {
    const match = { slotA: teamSlot(NORD, zukunftsQuelle()), slotB: teamSlot(NORD), originA: zukunftsQuelle() } as Match;
    const view = sideView(match, 'A', ctx(locale, 'viewer'));
    expect(view.label).toBe('FC Nord');
    expect(view.subLabel).toBeUndefined();
  });

  it('@TM-183 PDF: offene Seite „noch offen“, mit und ohne ausgeblendete Tabellen', () => {
    const t = buildPdfTexts(translatorFor(locale), locale);
    const match = {
      id: testUuid(10), phase: 'final', homeTeam: 'FC Nord', awayTeam: offen,
      slotA: teamSlot(NORD), slotB: pendingSlot(zukunftsQuelle()), originB: zukunftsQuelle(),
    } as unknown as ScheduledMatch;
    const isTeam = (name: string): boolean => name === 'FC Nord';
    expect(sideLabel(match, 'B', { t, isTeam })).toBe(t.origin.undecided);
    expect(sideLabel(match, 'B', { t, isTeam, hidePendingOrigin: true })).toBe(t.origin.undecided);
    expect(sideLabel(match, 'B', { t, isTeam, originOnly: true })).toBe(t.origin.undecided);
    expect(t.origin.undecided).toBe(offen);
  });
});

describe('@TM-183 Wartegrund', () => {
  it('@TM-183 die unbekannte Herkunft nennt keinen erfundenen Wartegrund', () => {
    expect(awaitingLabel(pendingSlot(zukunftsQuelle()), { teams, matches: [], locale: 'de' })).toBeUndefined();
  });
});
