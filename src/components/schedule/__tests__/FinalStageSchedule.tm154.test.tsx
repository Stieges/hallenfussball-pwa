/**
 * @TM-154 „Ein Spiel mit offener Paarung lässt sich nicht eintragen“ (Befund C-FINAL-UNBESETZT-EINGABE), Ebene Komponente.
 * Gegeben: Halbfinale 2 läuft noch, das Finale steht als „Sieger Halbfinale 1“ gegen „Sieger Halbfinale 2“.
 *  Zeile 1: das Finale zeigt die Platzhalter ohne Tor-Felder, ohne „Ergebnis speichern“, ohne „Nicht angetreten“ (Tabelle und Karte)
 *  Zeile 2: sobald beide Halbfinale entschieden sind, stehen die Teams dort und die Eingabe ist da
 *  Zeile 3: steht erst ein Team fest, bleibt die Eingabe weiter gesperrt
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
await initRealDeI18n();

import type { ScheduledMatch } from '../../../core/generators';
import { pendingSlot, teamSlot } from '../../../core/models/matchSlot';
import { testUuid } from '../../../test/testIds';
import { FinalStageSchedule } from '../FinalStageSchedule';
import { matchOf, viewOf } from './scheduleViewFixture';

vi.mock('../../../hooks/useLiveMatches', () => ({ useLiveMatches: () => ({ liveMatches: new Map() }) }));

const [NORD, MITTE, OST] = [testUuid(1), testUuid(2), testUuid(3)];
const teams = [{ id: NORD, name: 'FC Nord' }, { id: MITTE, name: 'SG Mitte' }, { id: OST, name: 'SC Ost' }];
const HF1 = testUuid(101);
const HF2 = testUuid(102);
const FINALE = testUuid(103);
const start = new Date('2026-11-14T14:20:00');

function spiel(id: string, nr: number, label: string, slotA: ScheduledMatch['slotA'], slotB: ScheduledMatch['slotB']): ScheduledMatch {
  return {
    id, matchNumber: nr, time: '14:20', field: 1, homeTeam: 'ALT', awayTeam: 'ALT', originalTeamA: NORD, originalTeamB: MITTE, slotA, slotB,
    label, phase: id === FINALE ? 'final' : 'semifinal', isFinal: true, startTime: start, endTime: start, duration: 10,
  };
}
const sieger = (matchId: string) => pendingSlot({ kind: 'matchResult', matchId, role: 'winner' });

function zeige(finale: ScheduledMatch, hf2Laeuft = true) {
  const hf1 = spiel(HF1, 11, '1. Halbfinale', teamSlot(NORD), teamSlot(MITTE));
  const hf2 = spiel(HF2, 12, '2. Halbfinale', teamSlot(OST), teamSlot(MITTE));
  const spiele = [hf1, hf2, finale];
  const view = viewOf([
    matchOf(hf1, { matchStatus: 'finished', scoreA: 2, scoreB: 1 }),
    matchOf(hf2, hf2Laeuft ? { matchStatus: 'running', scoreA: 0, scoreB: 0 } : { matchStatus: 'finished', scoreA: 1, scoreB: 0 }),
    matchOf(finale),
  ], teams);
  return render(
    <FinalStageSchedule
      matches={spiele} tournament={{ teams, view }} editable onScoreChange={() => true}
      forfeit={{ mark: vi.fn(), revoke: vi.fn() }}
    />,
  );
}

const tabelle = (c: HTMLElement) => c.querySelector<HTMLElement>('.desktop-view')!;
const karten = (c: HTMLElement) => c.querySelector<HTMLElement>('.mobile-view')!;
const eingabeIn = (bereich: HTMLElement) => bereich.querySelectorAll(`[data-testid^="final-score-input-${FINALE}"], [data-testid^="match-score-input-${FINALE}"], [data-testid="match-score-save-${FINALE}"], [data-testid="final-score-save-${FINALE}"], [data-testid="forfeit-mark-${FINALE}"]`);

describe('@TM-154 offene Paarung: keine Eingabe', () => {
  it('@TM-154 Zeile 1 · Komponente: Finale „Sieger Halbfinale 1“ gegen „Sieger Halbfinale 2“ zeigt Platzhalter ohne Tor-Felder, Speichern und „Nicht angetreten“', () => {
    const { container } = zeige(spiel(FINALE, 13, 'Finale', sieger(HF1), sieger(HF2)));
    expect(tabelle(container).textContent).toContain('Sieger Halbfinale 1');
    expect(tabelle(container).textContent).toContain('Sieger Halbfinale 2');
    expect(karten(container).textContent).toContain('Sieger Halbfinale 2');
    expect(eingabeIn(tabelle(container))).toHaveLength(0);
    expect(eingabeIn(karten(container))).toHaveLength(0);
    expect(screen.queryAllByText('Nicht angetreten')).toHaveLength(0);
    // Gegenbeispiel im selben Bild: das Halbfinale 1 mit festen Teams (beendet) bleibt unberührt
    expect(tabelle(container).textContent).toContain('FC Nord');
  });

  it('@TM-154 Zeile 2 · Komponente: stehen beide Teams fest, ist die Eingabe da (Tabelle und Karte) samt „Nicht angetreten“', () => {
    const { container } = zeige(spiel(FINALE, 13, 'Finale', teamSlot(NORD), teamSlot(OST)), false);
    expect(tabelle(container).querySelector(`[data-testid="match-score-save-${FINALE}"]`)).not.toBeNull();
    expect(karten(container).querySelector(`[data-testid="final-score-save-${FINALE}"]`)).not.toBeNull();
    expect(tabelle(container).querySelector(`[data-testid="forfeit-mark-${FINALE}"]`)).not.toBeNull();
    expect(karten(container).querySelector(`[data-testid="forfeit-mark-${FINALE}"]`)).not.toBeNull();
  });

  it('@TM-154 Zeile 3 · Komponente: steht erst ein Team fest, bleibt die Eingabe gesperrt (Gast offen und Heim offen)', () => {
    for (const [a, b] of [[teamSlot(NORD), sieger(HF2)], [sieger(HF1), teamSlot(OST)]] as const) {
      const { container, unmount } = zeige(spiel(FINALE, 13, 'Finale', a, b));
      expect(eingabeIn(tabelle(container))).toHaveLength(0);
      expect(eingabeIn(karten(container))).toHaveLength(0);
      unmount();
    }
  });
});
