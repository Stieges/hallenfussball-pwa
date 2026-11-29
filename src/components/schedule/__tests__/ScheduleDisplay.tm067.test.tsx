/**
 * Bündel B11 (Beads hf-xos.11): @TM-067 „Nicht mehr spielbare Spiele werden als ‚nicht ausgetragen‘ beendet“ –
 * Teil „Finale und Spiel um Platz 3 sind in allen Ansichten als ‚nicht ausgetragen‘ gekennzeichnet, ohne Ergebnis“,
 * hier die Ansicht Spielplan der Verwaltung (Record `2026-10-01_turniermodi`). Aus dem Gherkin abgeleitet.
 *
 * Heute steht an einem so beendeten Spiel „ausgefallen“, nicht „nicht ausgetragen“ (Befund C-NICHT-AUSGETRAGEN-BEGRIFF).
 * Die Ansichten Zuschauer, Monitor und PDF sind in diesem Bündel nicht geprüft (@TM-067:teil).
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
const tournament = createMockTournament({
  teams, numberOfTeams: 8, numberOfGroups: 2, numberOfFields: 1, groupSystem: 'groupsAndFinals',
  finalsConfig: { preset: 'top-4' },
});

/** Finale und Spiel um Platz 3 mit Grund „Hallenzeit abgelaufen“ beendet, Halbfinals offen gelassen (nur die Karten zählen). */
function cardsAfterSkip(): Record<string, string> {
  const schedule = generateFullSchedule(tournament);
  const current = schedule.allMatches.map((m) =>
    m.finalType === 'final' || m.finalType === 'thirdPlace'
      ? { ...m, matchStatus: 'skipped', skippedReason: 'Hallenzeit abgelaufen' }
      : m,
  ) as unknown as Match[];
  const { container } = render(<ScheduleDisplay schedule={schedule} currentMatches={current} view={viewOf(current, teams)} />);
  const byLabel: Record<string, string> = {};
  for (const card of container.querySelectorAll('[data-testid^="final-card-"]')) {
    const id = (card.getAttribute('data-testid') ?? '').replace('final-card-', '');
    const label = current.find((m) => m.id === id)?.label ?? id;
    byLabel[label] = card.textContent ?? '';
  }
  return byLabel;
}

describe('@TM-067 Spielplan der Verwaltung: Finale und Spiel um Platz 3 „nicht ausgetragen“', () => {
  it('@TM-067:teil Finale und Spiel um Platz 3 sind als beendet ohne Ergebnis gekennzeichnet, die Halbfinals nicht', () => {
    const cards = cardsAfterSkip();
    expect(cards['Finale']).toMatch(/ausgefallen/);
    expect(cards['Spiel um Platz 3']).toMatch(/ausgefallen/);
    expect(cards['1. Halbfinale']).not.toMatch(/ausgefallen/);
  });

  it.fails('@TM-067 C-NICHT-AUSGETRAGEN-BEGRIFF Finale und Spiel um Platz 3 tragen die Kennzeichnung „nicht ausgetragen“', () => {
    const cards = cardsAfterSkip();
    expect(cards['Finale']).toMatch(/nicht ausgetragen/);
    expect(cards['Spiel um Platz 3']).toMatch(/nicht ausgetragen/);
  });
});
