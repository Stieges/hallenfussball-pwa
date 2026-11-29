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

const FOLLOWING = Node.DOCUMENT_POSITION_FOLLOWING;

/**
 * Gibt es eine Zeile mit „Pause“ und der Dauer in Minuten, die im Dokument NACH dem letzten Element der Gruppenspiele
 * und VOR dem ersten Element der Finalrunde steht? Es zählt nur das innerste Element mit dem Text (kein Vorfahre).
 */
function hasPauseRowBetween(root: HTMLElement, groupIds: readonly string[], minutes: number): boolean {
  const lastGroup = groupIds
    .flatMap((id) => [...root.querySelectorAll(`[data-testid*="${id}"]`)])
    .reduce<Element | null>((last, el) => (last === null || (last.compareDocumentPosition(el) & FOLLOWING) !== 0 ? el : last), null);
  const firstFinal = root.querySelector('[data-testid^="final-row-"], [data-testid^="final-card-"]');
  if (!lastGroup || !firstFinal) {
    throw new Error('Gruppenspiele oder Finalrunde fehlen im Spielplan');
  }
  const matches = (el: Element): boolean =>
    (el.textContent ?? '').includes('Pause') && new RegExp(`\\b${minutes}\\s*(Min|Minuten)\\b`).test(el.textContent ?? '');
  return [...root.querySelectorAll('*')].some(
    (el) =>
      matches(el) &&
      ![...el.children].some(matches) &&
      (lastGroup.compareDocumentPosition(el) & FOLLOWING) !== 0 &&
      (el.compareDocumentPosition(firstFinal) & FOLLOWING) !== 0,
  );
}

function renderPlan(phasePause: number): { container: HTMLElement; groupIds: string[] } {
  const tournament = createMockTournament({
    teams, numberOfTeams: 8, numberOfGroups: 2, numberOfFields: 1, groupSystem: 'groupsAndFinals',
    finalsConfig: { preset: 'top-4' }, breakBetweenPhases: phasePause,
  });
  const schedule = generateFullSchedule(tournament);
  const current = schedule.allMatches as unknown as Match[];
  const { container } = render(<ScheduleDisplay schedule={schedule} currentMatches={current} view={viewOf(current, teams)} />);
  return { container, groupIds: schedule.allMatches.filter((m) => m.phase === 'groupStage').map((m) => m.id) };
}

describe('Hilfsprüfung der Pausenzeile', () => {
  it('erkennt eine Pausenzeile zwischen den Gruppenspielen und der Finalrunde, aber nicht innerhalb der Finalrunde', () => {
    const build = (pauseAt: 'between' | 'inside'): HTMLElement => {
      const root = document.createElement('div');
      const pause = '<p>Pause 5 Min</p>';
      root.innerHTML = `<div data-testid="match-g1"></div>${pauseAt === 'between' ? pause : ''}<div data-testid="final-row-f1">${pauseAt === 'inside' ? pause : ''}</div>`;
      return root;
    };
    expect(hasPauseRowBetween(build('between'), ['g1'], 5)).toBe(true);
    expect(hasPauseRowBetween(build('inside'), ['g1'], 5)).toBe(false);
  });
});

describe('Spielplan zeigt die Pause vor der Finalrunde als eigene Zeile', () => {
  it.fails('@W4-026 C-PHASENPAUSE-OHNE-ZEILE bei 5 Minuten Pause steht nach dem letzten Gruppenspiel und vor dem ersten Finalspiel eine eigene Zeile „Pause“ mit 5 Minuten', () => {
    const { container, groupIds } = renderPlan(5);
    expect(hasPauseRowBetween(container, groupIds, 5)).toBe(true);
  });
});
