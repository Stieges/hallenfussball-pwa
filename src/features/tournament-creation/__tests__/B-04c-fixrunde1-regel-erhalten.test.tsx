/**
 * B-04c Fixrunde 1 – Fix 3 (MiMo 4/7, E3): Regel geht nicht verloren, gleicher Rückfall wie der Server.
 *
 * Pflichttest:
 *   - UI-Weg: Golden Goal einstellen → Gruppensystem roundRobin → groupsAndFinals
 *     → Entwurf behält tiebreaker === 'goldenGoal' (kein Zurücksetzen beim Wechsel)
 *   - Import eines JSON mit tiebreakerByRound.semifinal = 'shootout' → gespeichert
 *   - K.-o.-Spiel ohne Regel → Cockpit-Banner mit Verlängerung (Rückfall wie der Server, ZA-3 E1/@SL-145)
 * Gegenbeispiel:
 *   - Erstwechsel auf groupsAndFinals ohne vorherige Regel → Sport-Vorgabe wird gesetzt
 *   - Gruppenspiel ohne Regel → undefined (keine Entscheidung, kein Banner)
 * Mutation:
 *   - Reset-Zeile in useTournamentWizard (tiebreaker/tiebreakerDuration beim Wechsel
 *     auf groupsAndFinals wieder überschreiben) wieder rein → rot
 *   - Rückfall TIEBREAK_FALLBACK_MODE in tiebreakSource wieder 'shootout' → rot
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { useTournamentWizard } from '../../../hooks/useTournamentWizard';
import { FinalsConfiguration } from '../components/FinalsConfiguration';
import { startEngineSpiel } from '../../../test/engineSpielFixture';
import { TiebreakerBanner } from '../../../components/live-cockpit/components/Tiebreaker';
import { validateAndParseTournamentImport } from '../../../utils/tournamentImporter';
import { getSportConfig, DEFAULT_SPORT_ID } from '../../../config/sports';
import type { Tournament, FinalsPreset } from '../../../types/tournament';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';

vi.mock('../../../hooks/useRepository', () => ({
  useRepository: () => ({
    get: vi.fn(() => Promise.resolve(null)),
    getAll: vi.fn(() => Promise.resolve([])),
    save: vi.fn(() => Promise.resolve()),
    delete: vi.fn(() => Promise.resolve()),
  }),
}));

// Acht Teams in zwei Gruppen: erst damit gibt es „4 Teams“ zu wählen (@TM-175, @TM-176)
const ACHT_TEAMS = TournamentCreationService.draftFrom({ numberOfTeams: 8, numberOfGroups: 2 });

type WizardApi = ReturnType<typeof useTournamentWizard>;

function Harness({ onDraft }: { onDraft: (t: Tournament) => void }) {
  const api: WizardApi = useTournamentWizard(ACHT_TEAMS, () => Promise.resolve(false));
  return (
    <>
      <FinalsConfiguration formData={api.formData} onUpdate={api.updateForm} />
      <button
        type="button"
        data-testid="setz-ohne-regel"
        onClick={() => {
          api.updateForm('finalsConfig', { preset: 'none' });
        }}
      >
        Ohne Regel
      </button>
      <button
        type="button"
        data-testid="setz-roundRobin"
        onClick={() => {
          api.updateForm('groupSystem', 'roundRobin');
        }}
      >
        roundRobin
      </button>
      <button
        type="button"
        data-testid="setz-groupsAndFinals"
        onClick={() => {
          api.updateForm('groupSystem', 'groupsAndFinals');
        }}
      >
        groupsAndFinals
      </button>
      <button
        type="button"
        data-testid="probe-create-draft"
        onClick={() => {
          onDraft(api.createDraftTournament());
        }}
      >
        Entwurf erzeugen
      </button>
    </>
  );
}

function entwurfPerUi(schritte: () => void): Tournament {
  const entwuerfe: Tournament[] = [];
  render(<Harness onDraft={(t) => entwuerfe.push(t)} />);
  schritte();
  fireEvent.click(screen.getByTestId('probe-create-draft'));
  const entwurf = entwuerfe[0];
  if (!entwurf) {
    throw new Error('Entwurf wurde nicht erzeugt');
  }
  return entwurf;
}

/** Cockpit-Seite auf dem Engine-Weg (A-08d1): Regel und Überlaufzeit aus dem Engine-Stand. */
async function cockpitLive(tournament: Tournament, phase: string) {
  const spiel = await startEngineSpiel(tournament, { phase });
  return { tiebreakerMode: spiel.tiebreakerMode, overtimeDurationSeconds: spiel.rules.overtimeSeconds };
}

describe('B-04c Fixrunde 1 – Regel geht nicht verloren, Rückfall wie der Server', () => {
  it('Pflichttest: Golden Goal überlebt roundRobin → groupsAndFinals im Entwurf', () => {
    const entwurf = entwurfPerUi(() => {
      fireEvent.click(screen.getByTestId('finals-preset-top-4'));
      fireEvent.change(screen.getByTestId('tiebreaker-all'), { target: { value: 'goldenGoal' } });
      fireEvent.click(screen.getByTestId('setz-roundRobin'));
      fireEvent.click(screen.getByTestId('setz-groupsAndFinals'));
    });

    expect(entwurf.finalsConfig?.tiebreaker).toBe('goldenGoal');
  });

  it('Pflichttest: Import übernimmt tiebreaker/tiebreakerDuration/tiebreakerByRound', () => {
    const ergebnis = validateAndParseTournamentImport(
      JSON.stringify({
        title: 'Import-Test',
        date: '2026-11-28',
        startTime: '09:00',
        teams: [{ id: 'a', name: 'Alpha' }],
        finalsConfig: {
          preset: 'top-4',
          tiebreaker: 'goldenGoal',
          tiebreakerDuration: 5,
          tiebreakerByRound: { semifinal: 'shootout' },
        },
      }),
      'json',
    );

    expect(ergebnis.isValid).toBe(true);
    expect(ergebnis.tournament?.finalsConfig?.tiebreaker).toBe('goldenGoal');
    expect(ergebnis.tournament?.finalsConfig?.tiebreakerDuration).toBe(5);
    expect(ergebnis.tournament?.finalsConfig?.tiebreakerByRound?.semifinal).toBe('shootout');
  });

  it('@SL-145 Pflichttest: K.-o.-Spiel ohne Regel zeigt im Cockpit den Banner mit Verlängerung, dann Strafstoßschießen', async () => {
    const entwurf = entwurfPerUi(() => {
      fireEvent.click(screen.getByTestId('finals-preset-top-4'));
    });
    const turnier: Tournament = {
      ...entwurf,
      finalsConfig: { preset: 'top-4' as FinalsPreset },
    };

    const live = await cockpitLive(turnier, 'final');
    expect(live.tiebreakerMode).toBe('overtime-then-shootout');

    const onStartOvertime = vi.fn();
    const onStartGoldenGoal = vi.fn();
    const onStartPenaltyShootout = vi.fn();
    const onEndAsDraw = vi.fn();
    render(
      <TiebreakerBanner
        homeTeamName="Alpha"
        awayTeamName="Beta"
        score={2}
        tiebreakerMode={live.tiebreakerMode}
        overtimeMinutes={Math.round((live.overtimeDurationSeconds ?? 300) / 60)}
        onStartOvertime={onStartOvertime}
        onStartGoldenGoal={onStartGoldenGoal}
        onStartPenaltyShootout={onStartPenaltyShootout}
        onEndAsDraw={onEndAsDraw}
      />,
    );

    const knoepfe = within(screen.getByTestId('tiebreaker-banner')).getAllByRole('button');
    expect(knoepfe).toHaveLength(3);
    fireEvent.click(knoepfe[0]);
    expect(onStartOvertime).toHaveBeenCalledTimes(1);
    expect(onStartPenaltyShootout).not.toHaveBeenCalled();
    expect(onEndAsDraw).not.toHaveBeenCalled();
    expect(onStartGoldenGoal).not.toHaveBeenCalled();
  });

  it('Gegenbeispiel: Erstwechsel auf groupsAndFinals ohne Regel setzt die Sport-Vorgabe', () => {
    const sportConfig = getSportConfig(DEFAULT_SPORT_ID);
    const entwurf = entwurfPerUi(() => {
      fireEvent.click(screen.getByTestId('setz-ohne-regel'));
      fireEvent.click(screen.getByTestId('setz-groupsAndFinals'));
    });

    expect(entwurf.finalsConfig?.tiebreaker).toBeDefined();
    expect(entwurf.finalsConfig?.tiebreaker).toBe(sportConfig.rules.defaultTiebreaker);
    expect(entwurf.finalsConfig?.tiebreakerDuration).toBe(
      sportConfig.rules.defaultTiebreakerDuration,
    );
  });

  it('Gegenbeispiel: Gruppenspiel ohne Regel → keine Entscheidung', async () => {
    const entwurf = entwurfPerUi(() => {
      fireEvent.click(screen.getByTestId('setz-ohne-regel'));
    });
    const turnier: Tournament = {
      ...entwurf,
      finalsConfig: { preset: 'top-4' as FinalsPreset },
    };

    const live = await cockpitLive(turnier, 'groupStage');
    expect(live.tiebreakerMode).toBeUndefined();
  });
});
