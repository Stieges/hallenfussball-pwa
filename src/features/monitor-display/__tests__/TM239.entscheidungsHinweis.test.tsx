/**
 * Monitor: „Turnierleitung hat entschieden“ (hf-pt8f PR 5, T4/T6; @TM-239, @TM-243): Listen „Nächste Spiele“ und
 * „Spielplan eines Felds“, Live-Folie vor dem Anpfiff in beiden Anordnungen; Zeilenhöhe. Nie Grund oder Name.
 */
import { describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Match, Tournament } from '../../../types/tournament';
import type { PerformanceSettings } from '../../../types/monitor';
import { TeamIdSchema } from '../../../core/models/schemas/MatchSlotSchema';
import { looseVs } from '../../../test/matchSlotFixtures';
import { pageIndexOf, rowHeight } from '../listRows';
import { compactRowHeight } from '../listCompact';
import { scheduleFieldLayout } from '../slideContent';
import { NextMatchesSlide } from '../slides/NextMatchesSlide';
import { ScheduleFieldSlide } from '../slides/ScheduleFieldSlide';
import { LiveSlide } from '../slides/LiveSlide';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { buildTournament, slide } from './monitorFixture';
import { withView } from './monitorViewHelper';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

const SATZ = 'Turnierleitung hat entschieden';
const performanceSettings = {} as PerformanceSettings;
const berg = 'team-berg' as ReturnType<typeof TeamIdSchema.parse>;
const sued = 'team-sued' as typeof berg;

function turnier(finale: Partial<Match> = {}): Tournament {
  const halbfinale: Match = {
    id: 'hf', matchNumber: 10, round: 6, field: 1, isFinal: true, label: '1. Halbfinale', ...looseVs('team-nord', 'team-berg'),
    matchStatus: 'finished', scoreA: 0, scoreB: 0, decidedBy: 'forfeit', forfeitAbsent: 'both', advanceTeamId: berg,
    scheduledTime: new Date('2026-10-10T14:00:00'),
  };
  const endspiel: Match = {
    id: 'fin', matchNumber: 13, round: 7, field: 1, isFinal: true, label: 'Finale', finalType: 'final', matchStatus: 'scheduled',
    slotA: { kind: 'team', teamId: berg, resolvedFrom: { kind: 'matchResult', matchId: 'hf', role: 'winner' } },
    slotB: { kind: 'team', teamId: sued }, scheduledTime: new Date('2026-10-10T15:40:00'), ...finale,
  };
  return buildTournament({
    matches: [halbfinale, endspiel],
    decisionLog: [{ id: 1, kind: 'set_advancement', matchId: 'hf', detail: { teamId: berg, shared: false }, reason: 'Los', actorName: 'Olli', at: '2026-10-10T14:05:00' }],
  });
}

const nichtsGeheimes = () => {
  expect(document.body.textContent).not.toContain('Los');
  expect(document.body.textContent).not.toContain('Olli');
};

describe('@TM-239 Hallen-Monitor', () => {
  it('„Nächste Spiele“: die Zeile des Finales nennt Bezeichnung und Satz', () => {
    render(<NextMatchesSlide slide={slide('next-matches', { matchCount: 5 })} {...withView(turnier())} theme="dark" style={{}} />);
    expect(screen.getByTestId('monitor-match-label').textContent).toBe(`Finale · ${SATZ}`);
    nichtsGeheimes();
  });

  it('„Spielplan eines Felds“: ebenso', () => {
    const t = turnier();
    const page = pageIndexOf(scheduleFieldLayout(withView(t).view, 1).pages, 'fin');
    render(<ScheduleFieldSlide slide={slide('schedule-field', { fieldId: 'field-1' })} {...withView(t)} theme="dark" style={{}} page={page} />);
    const zeile = document.querySelector<HTMLElement>('[data-testid="monitor-match-row"][data-match-id="fin"]')!.parentElement!;
    expect(within(zeile).getByTestId('monitor-match-label').textContent).toBe(`Finale · ${SATZ}`);
    nichtsGeheimes();
  });

  it('ohne Bezeichnung steht der Satz allein', () => {
    render(<NextMatchesSlide slide={slide('next-matches', { matchCount: 5 })} {...withView(turnier({ label: undefined }))} theme="dark" style={{}} />);
    expect(screen.getByTestId('monitor-match-label').textContent).toBe(SATZ);
  });

  it.each(['standard', 'hall-very-far'] as const)('Live-Folie vor dem Anpfiff (%s): der Satz steht, ohne Grund und Name', (profile) => {
    render(
      <LiveSlide slide={slide('live', { fieldId: 'field-1' })} {...withView(turnier())} performanceSettings={performanceSettings} theme="dark" style={{}}
        profile={profile === 'standard' ? undefined : profile} />,
    );
    expect(screen.getByTestId('monitor-next-lead').textContent).toBe(SATZ);
    nichtsGeheimes();
  });

  it.each(['standard', 'hall-very-far'] as const)('@TM-243 Live-Folie (%s): läuft das Finale, ist der Satz weg', (profile) => {
    render(
      <LiveSlide slide={slide('live', { fieldId: 'field-1' })} {...withView(turnier({ matchStatus: 'running', scoreA: 0, scoreB: 0 }))} performanceSettings={performanceSettings}
        theme="dark" style={{}} profile={profile === 'standard' ? undefined : profile} />,
    );
    expect(document.body.textContent).not.toContain(SATZ);
    cleanup();
  });
});

describe('Zeilenhöhe der Listen (T6)', () => {
  const columns = { state: false, field: false };
  const finale = (t: Tournament) => withView(t).view.byId.get('fin')!;
  const hoehen = [
    ['bisherige Aufteilung', (m: ReturnType<typeof finale>) => rowHeight(m, columns)],
    ['schmale Aufteilung', (m: ReturnType<typeof finale>) => compactRowHeight(m, columns, { overscan: 5, notice: false }, 1)],
  ] as const;

  it.each(hoehen)('%s: mit Satz ohne Bezeichnung eine Zeile mehr, mit Bezeichnung gleich', (_name, hoehe) => {
    const mitSatz = finale(turnier({ label: undefined }));
    const ohne = { ...mitSatz, leadDecided: undefined };
    const mitBezeichnung = finale(turnier());
    expect(hoehe(mitSatz)).toBeGreaterThan(hoehe(ohne));
    expect(hoehe(mitSatz)).toBeCloseTo(hoehe(mitBezeichnung), 5);
    expect(hoehe(mitBezeichnung)).toBeCloseTo(hoehe({ ...mitBezeichnung, leadDecided: undefined }), 5);
  });
});
