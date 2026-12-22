/**
 * @TM-070/@TM-071 Zeile 3 und @TM-165 (Record Turniermodi): die Marke „neu besetzt“ im Spielplan – Tabelle und Karte der Finalrunde.
 *  Sichtbar beim neu besetzten, nicht angepfiffenen Finale (Leitung/Helfer: Anbieter vorhanden); weg nach dem Anpfiff;
 *  nie ohne Anbieter (Zuschauer-Seite, Monitor); @EK-017 Gegenbeispiel: ohne reassigned_at keine Marke.
 */
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
await initRealDeI18n();

import type { ScheduledMatch } from '../../../core/generators';
import { teamSlot } from '../../../core/models/matchSlot';
import { testUuid } from '../../../test/testIds';
import { NeuBesetztProvider } from '../../../hooks/NeuBesetztProvider';
import type { Match } from '../../../types/tournament';
import { FinalStageSchedule } from '../FinalStageSchedule';
import { matchOf, viewOf } from './scheduleViewFixture';

vi.mock('../../../hooks/useLiveMatches', () => ({ useLiveMatches: () => ({ liveMatches: new Map() }) }));

const [NORD, OST] = [testUuid(1), testUuid(3)];
const teams = [{ id: NORD, name: 'FC Nord' }, { id: OST, name: 'SC Ost' }];
const FINALE = testUuid(103);
const SPIEL3 = testUuid(104);
const start = new Date('2026-11-14T14:20:00');
const GESETZT = '2026-11-14T14:19:00.000Z';

function spiel(id: string, nr: number, label: string): ScheduledMatch {
  return {
    id, matchNumber: nr, time: '14:20', field: 1, homeTeam: 'ALT', awayTeam: 'ALT', originalTeamA: NORD, originalTeamB: OST,
    slotA: teamSlot(NORD), slotB: teamSlot(OST), label, phase: 'final', isFinal: true, startTime: start, endTime: start, duration: 10,
  };
}

function zeige(daten: Array<Pick<Match, 'id' | 'reassignedAt' | 'matchStatus'>> | null, finaleStatus: 'scheduled' | 'running' = 'scheduled', bearbeiten = false) {
  const finale = spiel(FINALE, 13, 'Finale');
  const dritter = spiel(SPIEL3, 12, 'Spiel um Platz 3');
  const view = viewOf([matchOf(finale, finaleStatus === 'running' ? { matchStatus: 'running', scoreA: 0, scoreB: 0 } : {}), matchOf(dritter)], teams);
  const schedule = <FinalStageSchedule matches={[finale, dritter]} tournament={{ teams, view }} editable editingSchedule={bearbeiten} onScoreChange={() => true} />;
  return render(daten === null ? schedule : <NeuBesetztProvider matches={daten}>{schedule}</NeuBesetztProvider>);
}

const tabelle = (c: HTMLElement) => c.querySelector<HTMLElement>('.desktop-view')!;
const karten = (c: HTMLElement) => c.querySelector<HTMLElement>('.mobile-view')!;
const marke = (bereich: HTMLElement, id = FINALE) => bereich.querySelector(`[data-testid="match-neu-besetzt-${id}"]`);

describe('@TM-165 Marke „neu besetzt“ im Spielplan der Leitung', () => {
  it('@TM-070 Zeile 3 / @TM-165: das neu besetzte, nicht angepfiffene Finale trägt in Tabelle und Karte das Wort „neu besetzt“; Spiel um Platz 3 ohne Marke bleibt ohne', () => {
    const { container } = zeige([{ id: FINALE, reassignedAt: GESETZT, matchStatus: 'scheduled' }, { id: SPIEL3, matchStatus: 'scheduled' }]);
    expect(marke(tabelle(container))).toHaveTextContent('neu besetzt');
    expect(marke(karten(container))).toHaveTextContent('neu besetzt');
    expect(marke(tabelle(container), SPIEL3)).toBeNull();
    expect(marke(karten(container), SPIEL3)).toBeNull();
  });

  it('@TM-165: auch im Bearbeiten-Modus des Spielplans (sortierbare Zeilen, Karten) bleibt die Marke stehen', () => {
    const { container } = zeige([{ id: FINALE, reassignedAt: GESETZT, matchStatus: 'scheduled' }], 'scheduled', true);
    expect(marke(tabelle(container))).toHaveTextContent('neu besetzt');
    expect(marke(karten(container))).toHaveTextContent('neu besetzt');
  });

  it('@TM-165: wird das Finale angepfiffen, zeigt kein Bereich mehr „neu besetzt“', () => {
    const { container } = zeige([{ id: FINALE, reassignedAt: GESETZT, matchStatus: 'running' }], 'running');
    expect(marke(tabelle(container))).toBeNull();
    expect(marke(karten(container))).toBeNull();
  });

  it('@TM-165: ohne Anbieter (Zuschauer-Seite, Monitor, Vorschau) steht die Marke nie, auch wenn das Spiel reassignedAt trägt', () => {
    const { container } = zeige(null);
    expect(marke(tabelle(container))).toBeNull();
    expect(marke(karten(container))).toBeNull();
    expect(container.textContent).not.toContain('neu besetzt');
  });

  it('@EK-017 Gegenbeispiel: ohne reassigned_at des Servers keine Marke', () => {
    const { container } = zeige([{ id: FINALE, matchStatus: 'scheduled' }]);
    expect(marke(tabelle(container))).toBeNull();
    expect(marke(karten(container))).toBeNull();
  });
});
