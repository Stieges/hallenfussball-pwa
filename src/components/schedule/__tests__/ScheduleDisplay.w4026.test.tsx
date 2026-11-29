/**
 * Bündel B11 (Beads hf-xos.11): @W4-026 „Vor der Finalrunde liegt eine einstellbare Pause“ – Teil „Spielplan und PDF
 * zeigen die Pause als eigene Zeile“, hier der Spielplan der Verwaltung (Record `2026-09-27_wizard-zeitrahmen-fairness`).
 * Aus dem Gherkin abgeleitet. Die Zeit-Rechnung (5 Minuten, 0 Minuten) steht in `pauseVorFinalrunde.w4026.test.ts`.
 *
 * Heute zeigt der Spielplan keine Zeile für die Pause (Befund C-PHASENPAUSE-OHNE-ZEILE; das PDF ist über
 * C-PDF-INHALT „Pausen und Termine“ erfasst und in diesem Bündel nicht geprüft).
 */
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
await initRealDeI18n();

import { generateFullSchedule } from '../../../core/generators';
import type { Match, Team } from '../../../types/tournament';
import { createMockTournament } from '../../../test/factories';
import { testUuid } from '../../../test/testIds';
import { ScheduleDisplay } from '../../ScheduleDisplay';
import { viewOf } from './scheduleViewFixture';

vi.mock('../../../hooks/useLiveMatches', () => ({ useLiveMatches: () => ({ liveMatches: new Map() }) }));

const teams: Team[] = ['A', 'B'].flatMap((group, g) =>
  [1, 2, 3, 4].map((n) => ({ id: testUuid(g * 10 + n), name: `Team ${group}${n}`, group })),
);

/** Text der Zeile unmittelbar vor der ersten Karte der Finalrunde (leer, wenn dort nur ein Spiel steht). */
function rowBeforeFinals(phasePause: number): string {
  const tournament = createMockTournament({
    teams, numberOfTeams: 8, numberOfGroups: 2, numberOfFields: 1, groupSystem: 'groupsAndFinals',
    finalsConfig: { preset: 'top-4' }, breakBetweenPhases: phasePause,
  });
  const schedule = generateFullSchedule(tournament);
  const current = schedule.allMatches as unknown as Match[];
  const { container } = render(<ScheduleDisplay schedule={schedule} currentMatches={current} view={viewOf(current, teams)} />);
  const first = container.querySelector('[data-testid^="final-card-"]');
  const before = first?.previousElementSibling ?? first?.parentElement?.previousElementSibling ?? null;
  return before?.textContent ?? '';
}

describe('Spielplan zeigt die Pause vor der Finalrunde als eigene Zeile', () => {
  it.fails('@W4-026 C-PHASENPAUSE-OHNE-ZEILE bei 5 Minuten Pause steht zwischen letztem Gruppenspiel und erstem Finalspiel eine eigene Zeile „Pause“', () => {
    expect(rowBeforeFinals(5)).toMatch(/Pause/);
  });
});
