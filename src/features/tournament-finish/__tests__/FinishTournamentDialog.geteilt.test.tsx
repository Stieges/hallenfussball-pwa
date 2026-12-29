/**
 * Abschluss-Dialog bei geteiltem Platz 1 (A5-1, Record Endstand, @ET-080): beide Teams stehen da, nicht nur eines als
 * Sieger. Endstand „Hallencup West“ mit zwei völlig gleichen Gruppenersten (@ET-067); echte deutsche Texte.
 */
import { describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { render, screen, within } from '@testing-library/react';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { buildFinalStandingsSnapshot, type FinishReady } from '../../../core/services/finishPreparation';
import { expectedTournamentState } from '../../../core/services/lifecycle';
import { abgeschlossen, DREIER, freieGruppen, geteilterErster, west } from '../../../core/standings/finalStandings/__tests__/gruppenOhneFinalrundeKit';
import type { Tournament } from '../../../types/tournament';

await initRealDeI18n();
const { FinishReadyBody } = await import('../components/FinishReadyBody');

function zeige(t: Tournament) {
  const built = buildFinalStandingsSnapshot(t, { engineEventsById: new Map(), appVersion: 'test', computedAt: '2026-11-28T12:00:00.000+00:00' });
  if (!built.ok) { throw new Error(`Testlage: ${JSON.stringify(built.blocker)}`); }
  const ready: FinishReady = { expectedState: expectedTournamentState(t), snapshot: built.snapshot, warnings: [] };
  render(<FinishReadyBody ready={ready} tournament={t} />);
}

describe('@ET-080 Vor dem Abschließen stehen beide Teams auf dem geteilten Platz 1', () => {
  it('@ET-080 „Platz 1, geteilt“ mit beiden Namen, keine Aufforderung', () => {
    zeige(geteilterErster());
    const box = screen.getByTestId('finish-winner');
    expect(within(box).getByText('Platz 1, geteilt')).toBeInTheDocument();
    expect(box).toHaveTextContent('FC Nord');
    expect(box).toHaveTextContent('SG Mitte');
    expect(box.textContent).not.toMatch(/Sieger|Strafstoß|entscheid/i);
  });

  it('@ET-080 vier geteilte Erste: alle Namen im Kopf und in der Liste', () => {
    zeige(abgeschlossen(freieGruppen(['A', 'B', 'C', 'D'].map((group) => ({ group, size: 3, results: DREIER })))));
    for (const name of ['A1', 'B1', 'C1', 'D1']) {
      expect(screen.getByTestId('finish-winner')).toHaveTextContent(name);
      expect(screen.getByTestId('finish-places')).toHaveTextContent(name);
    }
  });

  it('@ET-080 Gegenbeispiel: ein einzelner Erster bleibt „Sieger“', () => {
    zeige(abgeschlossen(west()));
    const box = screen.getByTestId('finish-winner');
    expect(within(box).getByText('Sieger')).toBeInTheDocument();
    expect(box).toHaveTextContent('SG Mitte');
    expect(box).not.toHaveTextContent('FC Nord');
  });
});
