/**
 * @W2A-007 / @W2A-008: Alle Wege, die eine Finalrunden-Einstellung anlegen oder ändern. Ein Turnier, das seine erste
 * Finalrunde bekommt, trägt die Regel seiner Sportart; bei einem Turnier, das schon eine hatte, ändert sich die
 * gespielte Regel nie still.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FinalsConfig, Tournament } from '../../../types/tournament';

const save = vi.fn<(t: Tournament) => Promise<void>>();
vi.mock('../../../hooks/useRepository', () => ({
  useRepository: () => ({ save: (t: Tournament) => save(t), get: () => Promise.resolve(null) }),
}));

import { useTournamentWizard, type UseTournamentWizardReturn } from '../../../hooks/useTournamentWizard';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { buildCopiedTournament } from '../../../core/models/tournamentCopy';
import { withGroupCount } from '../../../core/models/groupAssignment';
import { resolveTiebreakMode } from '../../../core/match/tiebreakDecision';
import { parseCSVTeamsToTournament, validateAndParseTournamentImport } from '../../../utils/tournamentImporter';
import { JSON_TEMPLATE } from '../../../components/dialogs/ImportTemplates';
import { FinalsSizeQuestion } from '../components/FinalsSizeQuestion';
import { FinalsPlacementOptions } from '../components/FinalsPlacementOptions';
import { PreviewFinalsBox } from '../components/PreviewFinalsBox';

const VORGABE = { tiebreaker: 'shootout', tiebreakerDuration: 5 };
const CSV = `Team,Gruppe\n${['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B'].map((g, i) => `Team ${String(i + 1)},${g}`).join('\n')}`;

const turnier = (finalsConfig?: FinalsConfig, extra: Partial<Tournament> = {}): Tournament => ({
  ...TournamentCreationService.draftFrom(),
  title: 'Hallencup Nord',
  groupSystem: 'groupsAndFinals',
  finalsConfig,
  ...extra,
});
const ausCsv = (): Tournament => parseCSVTeamsToTournament(CSV).tournament!;
const ausJson = (finalsConfig: unknown): Tournament => validateAndParseTournamentImport(JSON.stringify({
  title: 'Hallencup Nord', date: '2030-01-05', startTime: '09:00', groupSystem: 'groupsAndFinals',
  teams: [1, 2, 3, 4].map((n) => ({ id: `t${String(n)}`, name: `Team ${String(n)}`, group: n < 3 ? 'A' : 'B' })),
  finalsConfig,
}), 'json').tournament!;
const gespielt = (config: FinalsConfig | undefined) => resolveTiebreakMode(config, 'final');

/** Assistent mit der Frage nach der Größe der Finalrunde. */
function assistentMitFrage(start: Tournament) {
  const api = {} as { current: UseTournamentWizardReturn };
  function Harness() {
    const wizard = useTournamentWizard(start, () => Promise.resolve(false));
    api.current = wizard;
    return <FinalsSizeQuestion formData={wizard.formData} onUpdate={wizard.updateForm} />;
  }
  render(<Harness />);
  const waehle = (preset: string) => {
    if (!screen.queryByTestId(`finals-preset-${preset}`)) {
      fireEvent.click(screen.getByTestId('finals-advanced-options-toggle'));
    }
    fireEvent.click(screen.getByTestId(`finals-preset-${preset}`));
  };
  return { api, waehle, config: () => api.current.formData.finalsConfig };
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  save.mockResolvedValue(undefined);
});

describe('erste Finalrunde: die Regel der Sportart steht drin', () => {
  it('Teamliste (CSV) ohne Einstellung → Top 4, auch nach dem Speichern', async () => {
    const { api, waehle, config } = assistentMitFrage(ausCsv());
    waehle('top-4');

    expect(config()).toMatchObject({ preset: 'top-4', ...VORGABE });
    await act(async () => { await api.current.saveDraft(); });
    expect(save.mock.calls[0][0].finalsConfig).toMatchObject({ preset: 'top-4', ...VORGABE });
  });

  it('„keine Finalrunde“ ohne Regel → Top 4', () => {
    const { waehle, config } = assistentMitFrage(turnier({ preset: 'none' }));
    waehle('top-4');
    expect(config()).toMatchObject({ preset: 'top-4', ...VORGABE });
  });

  it('eine vorhandene Regel bleibt beim Wechsel der Größe (@W2A-008)', () => {
    const { waehle, config } = assistentMitFrage(turnier({ preset: 'none', tiebreaker: 'goldenGoal', tiebreakerDuration: 7 }));
    waehle('top-4');
    expect(config()).toMatchObject({ tiebreaker: 'goldenGoal', tiebreakerDuration: 7 });
  });
});

describe('bestehende Finalrunde: nichts ändert sich still', () => {
  it('Top 4 ohne Regel → andere Größe bleibt ohne Regel', () => {
    const { waehle, config } = assistentMitFrage(turnier({ preset: 'top-4' }));
    waehle('all-places');

    expect(config()?.preset).toBe('all-places');
    expect(config()?.tiebreaker).toBeUndefined();
    expect(config()?.tiebreakerDuration).toBeUndefined();
  });

  it('Top 4 ohne Regel → „keine Finalrunde“ → Top 4: gespielt wird weiter dasselbe', () => {
    const { waehle, config } = assistentMitFrage(turnier({ preset: 'top-4' }));
    const vorher = gespielt({ preset: 'top-4' });
    waehle('none');
    waehle('top-4');

    expect(gespielt(config())).toBe(vorher);
  });

  it('K.-o.-Spiele ohne gespeicherte Einstellung: Speichern trägt keine Regel ein', () => {
    const spiele = [{ id: 'm1', isFinal: true, phase: 'final' }] as unknown as Tournament['matches'];
    const entwurf = TournamentCreationService.draftFrom(turnier(undefined, { matches: spiele }));

    expect(entwurf.finalsConfig?.tiebreaker).toBeUndefined();
    expect(entwurf.finalsConfig?.tiebreakerDuration).toBeUndefined();
  });

  it('fremde JSON-Datei mit Finalrunde ohne Regel: auch nach dem Speichern ohne Regel', () => {
    const entwurf = TournamentCreationService.draftFrom(ausJson({ preset: 'top-4' }));

    expect(entwurf.finalsConfig?.tiebreaker).toBeUndefined();
    expect(entwurf.finalsConfig?.tiebreakerDuration).toBeUndefined();
  });

  it('die JSON-Vorlage der App nennt Regel und Dauer selbst', () => {
    const importiert = validateAndParseTournamentImport(JSON.stringify(JSON_TEMPLATE), 'json').tournament!;
    expect(importiert.finalsConfig).toMatchObject({ preset: 'top-4', ...VORGABE });
  });

  it.each([{ preset: 'top-4' }, { preset: 'top-4', tiebreaker: 'goldenGoal' }] as FinalsConfig[])(
    'Kopie übernimmt %j unverändert',
    (config) => {
      const kopie = buildCopiedTournament(turnier(config), { newId: 'k', title: 'Probe', now: '2030-01-01T00:00:00.000Z', makeId: () => 'x' });
      expect(kopie.finalsConfig).toEqual(config);
    },
  );

  it('Gruppenzahl wechseln lässt die Einstellung unverändert', () => {
    const vorher = turnier({ preset: 'top-4' }, { numberOfGroups: 2 });
    expect(withGroupCount(vorher, 4).finalsConfig).toBe(vorher.finalsConfig);
  });

  it('Haken „gleichzeitig“ im Assistenten und in der Vorschau tragen keine Regel nach', () => {
    const onUpdate = vi.fn();
    const onChange = vi.fn();
    const config: FinalsConfig = { preset: 'top-4' };
    render(<FinalsPlacementOptions formData={{ finalsConfig: config, numberOfFields: 2, numberOfGroups: 2 }} onUpdate={onUpdate} />);
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    cleanup();
    render(<PreviewFinalsBox config={config} numberOfGroups={2} numberOfFields={2} hasQuarterfinals={false} onChange={onChange} />);
    fireEvent.click(screen.getAllByRole('checkbox')[0]);

    for (const neu of [onUpdate.mock.calls[0][1] as FinalsConfig, onChange.mock.calls[0][0] as FinalsConfig]) {
      expect(neu).not.toHaveProperty('tiebreaker');
      expect(neu).not.toHaveProperty('tiebreakerDuration');
    }
  });
});
