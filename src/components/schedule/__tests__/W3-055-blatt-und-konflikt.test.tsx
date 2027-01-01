/**
 * @W3-055: Aktionsblatt und Konfliktdialoge nennen das pfeifende Team, nie eine Nummer – auch nicht, wenn die Nummer zu
 * keinem Team mehr passt.
 */
import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, renderHook } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
import i18next from 'i18next';
import { initRealDeI18n } from '../../../test/realDeI18n';
await initRealDeI18n();

import { MatchActionSummary } from '../actionMenu/MatchActionSummary';
import { buildSideContext } from '../matchSides';
import { useMatchConflicts } from '../../../features/schedule-editor/hooks/useMatchConflicts';
import { conflictsOf } from '../../../features/tournament-management/hooks/useScheduleDraft';
import type { ScheduledMatch } from '../../../core/generators';
import type { Match, Team, Tournament } from '../../../types/tournament';
import { createMockTournament } from '../../../test/factories';
import { testUuid } from '../../../test/testIds';
import { teamSlot } from '../../../core/models/matchSlot';

const teams: Team[] = ['FC Nord', 'SV Süd', 'TSV West', 'SG Ost', 'VfB Tal'].map((name, i) => ({ id: testUuid(i + 1), name, group: 'A' }));

const spiel = { id: 'm1', matchNumber: 1, time: '09:00', field: 1, referee: 3, slotA: teamSlot(testUuid(1)), slotB: teamSlot(testUuid(2)) } as ScheduledMatch;
const blatt = (refereeTeam: string | undefined): string => {
  const { getByTestId } = render(<MatchActionSummary match={spiel} view={undefined} sides={buildSideContext(undefined, [spiel])} refereeTeam={refereeTeam} />);
  const meta = (getByTestId('match-action-meta').textContent ?? '').replace(/\s+/g, ' ');
  cleanup();
  return meta;
};

describe('@W3-055 Aktionsblatt', () => {
  it('Teams pfeifen: der Teamname, keine Nummer', () => {
    const meta = blatt('TSV West');
    expect(meta).toContain('Schiedsrichter: TSV West');
    expect(meta).not.toMatch(/Schiedsrichter:? ?3/);
  });
  it('unbekanntes Team: gar keine Schiedsrichter-Angabe', () => { expect(blatt('')).not.toContain('Schiedsrichter'); });
});

/** Zwei Spiele zur selben Zeit mit demselben Schiedsrichter auf zwei Feldern. */
const doppelt = (referee: number): Match[] => [0, 1].map((i) => ({
  id: `d${String(i)}`, round: 1, field: i + 1, referee, matchStatus: 'scheduled', scheduledTime: new Date('2030-01-05T09:00:00'),
  slotA: teamSlot(testUuid(i * 2 + 1)), slotB: teamSlot(testUuid(i * 2 + 2)),
}));

const ZEITEN = { groupPhaseGameDuration: 10 };
const REGEL = { mode: 'teams' } as const;

const texte = (referee: number): string[][] => {
  const matches = doppelt(referee);
  const turnier: Tournament = createMockTournament({ teams, numberOfFields: 2, refereeConfig: REGEL });
  const { result } = renderHook(() => useMatchConflicts({ matches, teams, timing: ZEITEN, refereeConfig: REGEL }));
  return [result.current.conflicts, conflictsOf(turnier, matches)]
    .map((liste) => liste.filter((c) => c.type === 'referee_double_booking').map((c) => c.message));
};

describe('@W3-055 Konflikttext in Planeditor und Speichern-Rückfrage', () => {
  it('nennt das Team', () => {
    const name = i18next.t('tournament:scheduleEditor.refereeTeamDoubleBooked', { team: 'VfB Tal' });
    expect(name).toContain('VfB Tal');
    expect(texte(5)).toEqual([[name], [name]]);
  });
  it('Nummer ohne Team: Satz ohne Nummer', () => {
    for (const [meldung] of texte(99)) {
      expect(meldung).toBe('Ein unbekanntes Team ist zwei Spielen gleichzeitig als Schiedsrichter zugewiesen.');
    }
    expect(texte(99).flat()).toHaveLength(2);
  });
});
