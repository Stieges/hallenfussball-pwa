/**
 * @W3-046 „… und die Vorschau sagt, wie viele Spiele noch keinen Schiedsrichter haben“: dieselbe Auskunft, wenn
 * „Schiedsrichter verteilen“ im Spielplan Spiele offen lassen muss (REVIEW-PR824 V4), mit demselben Wortlaut.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { generateFullSchedule } from '../../../../core/generators';
import { createMockTournament } from '../../../../test/factories';
import { testUuid } from '../../../../test/testIds';
import type { Match, Team, Tournament } from '../../../../types/tournament';
import type { ScheduleDraftControls } from '../useScheduleDraft';
import { useScheduleEditActions } from '../useScheduleEditActions';

vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../../test/realDeI18n';
await initRealDeI18n();

const teams: Team[] = [1, 2, 3, 4].map((n) => ({ id: testUuid(n), name: `Team ${String(n)}`, group: 'A' }));

function turnier(sr: number): Tournament {
  const base = createMockTournament({ id: 'T', teams, numberOfTeams: 4, numberOfGroups: 1, numberOfFields: 2, refereeConfig: { mode: 'organizer', numberOfReferees: sr } });
  const matches = (generateFullSchedule(base).allMatches as unknown as Match[]).map((m, i) => ({
    ...m, referee: undefined, scheduledTime: (m as unknown as { startTime: Date }).startTime, round: i + 1,
  }));
  return { ...base, matches };
}

function verteile(t: Tournament): string[] {
  const showSuccess = vi.fn();
  const draft = { isEditing: true, draftTournament: t, addStep: vi.fn(() => true) } as unknown as ScheduleDraftControls;
  const { result } = renderHook(() => useScheduleEditActions({ tournament: t, draft, onTournamentUpdate: vi.fn(), showSuccess, showWarning: vi.fn() }));
  act(() => { result.current.handleRedistributeSR(); });
  return showSuccess.mock.calls.map((c) => String(c[0]));
}

describe('@W3-046 „Schiedsrichter verteilen“ im Spielplan', () => {
  it('1 Schiedsrichter, 2 Felder: die Meldung nennt die offenen Spiele', () => {
    expect(verteile(turnier(1)).join(' ')).toContain('3 Spiele haben noch keinen Schiedsrichter');
  });

  it('auch wenn nichts mehr zu ändern ist', () => {
    const t = turnier(1);
    const verteilt = { ...t, matches: t.matches.map((m, i) => ({ ...m, referee: i % 2 === 0 ? 1 : undefined })) };
    expect(verteile(verteilt).join(' ')).toContain('Spiele haben noch keinen Schiedsrichter');
  });

  it('Gegenbeispiel: genug Schiedsrichter, keine solche Zeile', () => {
    expect(verteile(turnier(2)).join(' ')).not.toContain('keinen Schiedsrichter');
  });
});
