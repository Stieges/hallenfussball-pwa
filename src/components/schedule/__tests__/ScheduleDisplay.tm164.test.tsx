/**
 * @TM-164 Im Spielplan der Turnierleitung stehen alle Spiele der Finalrunde unter „Finalrunde“, keines unter „Gruppenphase“
 * (Befund C-FINALRUNDE-TABELLE-NUR-LETZTES). Ebene dieser Datei: Oberfläche (ScheduleDisplay mit gespeicherten Spielen,
 * die nicht „Gruppenspiele zuerst“ geliefert werden – so liefert die Cloud ohne Reihenfolge-Garantie).
 */
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
await initRealDeI18n();

import { generateFullSchedule } from '../../../core/generators';
import type { FinalsConfig } from '../../../types/tournament';
import { geladenesTurnier } from '../../../core/generators/__tests__/spielplanPhasenFixture';
import { ScheduleDisplay } from '../../ScheduleDisplay';
import { viewOf } from './scheduleViewFixture';

vi.mock('../../../hooks/useLiveMatches', () => ({ useLiveMatches: () => ({ liveMatches: new Map() }) }));

function oeffne(teamsCount: number, groups: number, finalsConfig: FinalsConfig, viertelfinale = false) {
  const { tournament, finalIds } = geladenesTurnier(teamsCount, groups, finalsConfig, viertelfinale);
  const gemischt = tournament.matches;
  const teams = tournament.teams;
  const schedule = generateFullSchedule(tournament);
  const { container } = render(<ScheduleDisplay schedule={schedule} currentMatches={gemischt} view={viewOf(gemischt, teams)} />);
  const anstossFolge = schedule.allMatches.filter((m) => finalIds.includes(m.id))
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime() || a.field - b.field || a.matchNumber - b.matchNumber).map((m) => m.id);
  return { container, finalIds, anstossFolge, groupIds: gemischt.filter((m) => !finalIds.includes(m.id)).map((m) => m.id) };
}

function pruefe({ container, finalIds, anstossFolge, groupIds }: ReturnType<typeof oeffne>): void {
  const finalCards = [...container.querySelectorAll('[data-testid^="final-card-"]')].map((el) => (el.getAttribute('data-testid') ?? '').replace('final-card-', ''));
  expect([...finalCards].sort()).toEqual([...finalIds].sort());
  expect(finalCards).toEqual(anstossFolge); // „in der Reihenfolge ihres Anstoßes“
  for (const id of finalIds) { expect(container.querySelector(`[data-testid="match-name-${id}-home"]`)).toBeNull(); }
  for (const id of groupIds) { expect(container.querySelector(`[data-testid="match-name-${id}-home"]`)).not.toBeNull(); }
}

describe('@TM-164 Spielplan der Turnierleitung: Finalrunde unter „Finalrunde“', () => {
  it('@TM-164 Zeile 1 [Oberfläche]: Halbfinale 1, Halbfinale 2, Spiel um Platz 3 und Finale stehen als Finalkarten da, keines als Karte der Gruppenphase', () => {
    pruefe(oeffne(8, 2, { preset: 'top-4' }));
  });

  it('@TM-164 Zeile 2 [Oberfläche]: Viertelfinale 1 bis 4, Halbfinale 1 und 2 und Finale stehen als Finalkarten da, keines als Karte der Gruppenphase', () => {
    pruefe(oeffne(8, 2, { preset: 'none' }, true));
  });
});
