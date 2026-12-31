/**
 * @W3-046 „… und die Vorschau sagt, wie viele Spiele noch keinen Schiedsrichter haben“: dieselbe Auskunft, wenn
 * „Schiedsrichter verteilen“ im Spielplan Spiele offen lassen muss (REVIEW-PR824 V4), mit demselben Wortlaut.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { generateFullSchedule } from '../../../../core/generators';
import { applyDraftSteps, type DraftStep } from '../../schedule-draft/draftSteps';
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

function verteile(t: Tournament): { erfolg: string[]; hinweis: string[]; danach: Tournament } {
  const showSuccess = vi.fn();
  const showWarning = vi.fn();
  let danach = t;
  const addStep = vi.fn((step: DraftStep) => { danach = applyDraftSteps(t, [step]).tournament; return true; });
  const draft = { isEditing: true, draftTournament: t, addStep } as unknown as ScheduleDraftControls;
  const { result } = renderHook(() => useScheduleEditActions({ tournament: t, draft, onTournamentUpdate: vi.fn(), showSuccess, showWarning }));
  act(() => { result.current.handleRedistributeSR(); });
  const texte = (spion: typeof showSuccess): string[] => spion.mock.calls.map((c) => String(c[0]));
  return { erfolg: texte(showSuccess), hinweis: texte(showWarning), danach };
}

describe('@W3-046 „Schiedsrichter verteilen“ im Spielplan', () => {
  it('es wird verbessert und bleibt trotzdem offen: Hinweis ohne Widerspruch, kein grüner Erfolg', () => {
    const { erfolg, hinweis } = verteile(turnier(1));
    expect(erfolg).toEqual([]);
    expect(hinweis).toEqual(['Schiedsrichter von 3 Spielen neu verteilt. 3 Spiele haben noch keinen Schiedsrichter']);
  });

  it('nichts mehr zu ändern, Spiele offen: „Keine weitere Zuteilung gefunden“ als Hinweis', () => {
    const { erfolg, hinweis } = verteile(verteile(turnier(1)).danach);
    expect(erfolg).toEqual([]);
    expect(hinweis).toEqual(['Keine weitere Zuteilung gefunden: 3 Spiele haben noch keinen Schiedsrichter']);
  });

  it('Einzahl', () => {
    const verteilt = verteile(turnier(1)).danach;
    let offen = 0;
    const eins = { ...verteilt, matches: verteilt.matches.map((m) => (!m.referee && ++offen > 1 ? { ...m, matchStatus: 'skipped' as const } : m)) };
    expect(verteile(eins).hinweis).toEqual(['Keine weitere Zuteilung gefunden: 1 Spiel hat noch keinen Schiedsrichter']);
  });

  it('Gegenbeispiel: genug Schiedsrichter, grüner Erfolg wie bisher', () => {
    const erst = verteile(turnier(2));
    expect(erst.hinweis).toEqual([]);
    expect(erst.erfolg).toEqual(['Schiedsrichter von 6 Spielen neu verteilt']);
    expect(verteile(erst.danach).erfolg).toEqual(['Schiedsrichter bereits optimal verteilt']);
  });
});
