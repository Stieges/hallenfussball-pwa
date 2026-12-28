/**
 * @W4-026 / @W4-010: Die Pause vor der Finalrunde steht als eigene Zeile vor dem Block der Finalrunde – in der Tabelle und
 * vor den Karten. Den Grund nennt sie nur, wo der Aufrufer ihn verlangt (Vorschau, Turnierleitung).
 */
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { i18n as I18nInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';

vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
await initRealDeI18n();

import { generateFullSchedule } from '../../../core/generators';
import { asStored, cupNord, finalsOf } from '../../../core/generators/__tests__/finalsMindestpauseKit';
import { teamsOfGroups } from '../../../core/generators/__tests__/finalsSetzregelKit';
import { createRealI18n } from '../../../test/realI18n';
import { ScheduleDisplay } from '../../ScheduleDisplay';
import { viewOf } from './scheduleViewFixture';

vi.mock('../../../hooks/useLiveMatches', () => ({ useLiveMatches: () => ({ liveMatches: new Map() }) }));

const WITH_REASON = 'Pause 10:58–11:12 · Mindestpause';
const FOLLOWING = Node.DOCUMENT_POSITION_FOLLOWING;

interface Options { showRestReason?: boolean; onlyFinals?: boolean; language?: I18nInstance }

function plan({ showRestReason, onlyFinals = false, language }: Options = {}) {
  const tournament = asStored(cupNord({ teams: teamsOfGroups(['A', 'B'], 3), numberOfTeams: 6 }));
  const schedule = generateFullSchedule(tournament);
  const finals = finalsOf(schedule);
  const visibleMatchIds = onlyFinals ? new Set(finals.map((m) => m.id)) : undefined;
  const display = (
    <ScheduleDisplay schedule={schedule} currentMatches={tournament.matches} view={viewOf(tournament.matches, tournament.teams)}
      visibleMatchIds={visibleMatchIds} showRestReason={showRestReason} />
  );
  const { container } = render(language === undefined ? display : <I18nextProvider i18n={language}>{display}</I18nextProvider>);
  return { container, firstFinal: finals[0] };
}

const lines = (root: HTMLElement, kind: 'row' | 'card'): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(`[data-testid="phase-pause-${kind}"]`)];

describe('@W4-026 Zeile vor der Finalrunde', () => {
  it.each(['row', 'card'] as const)('Turnierleitung und Vorschau (%s): einmal, mit Grund, vor dem ersten Finalspiel', (kind) => {
    const { container, firstFinal } = plan({ showRestReason: true });
    const final = container.querySelector(`[data-testid="final-${kind}-${firstFinal.id}"]`)!;

    expect(lines(container, kind).map((el) => el.textContent)).toEqual([WITH_REASON]);
    expect(lines(container, kind)[0].compareDocumentPosition(final) & FOLLOWING).not.toBe(0);
  });

  it.each(['row', 'card'] as const)('Zuschauer (%s): nur die Zeiten, ohne „Mindestpause“', (kind) => {
    const { container } = plan();

    expect(lines(container, kind).map((el) => el.textContent)).toEqual(['Pause 10:58–11:12']);
    expect(container.textContent).not.toContain('Mindestpause');
  });

  it('zeigt der Filter nur die Finalrunde, steht keine Zeile da', () => {
    const { container } = plan({ showRestReason: true, onlyFinals: true });

    expect([...lines(container, 'row'), ...lines(container, 'card')]).toEqual([]);
  });

  it('Englisch', async () => {
    const { container } = plan({ showRestReason: true, language: await createRealI18n('en') });

    expect(lines(container, 'row').map((el) => el.textContent)).toEqual(['Break 10:58–11:12 · minimum rest']);
  });
});
