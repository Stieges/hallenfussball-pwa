/**
 * @W4-010 / @TM-174: Der Spielplan zeigt die eingeschobene Pause – in der Tabelle und zwischen den Karten; den Grund nur, wenn
 * der Aufrufer ihn verlangt (Turnierleitung).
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
import { createRealI18n } from '../../../test/realI18n';
import { ScheduleDisplay } from '../../ScheduleDisplay';
import { viewOf } from './scheduleViewFixture';

vi.mock('../../../hooks/useLiveMatches', () => ({ useLiveMatches: () => ({ liveMatches: new Map() }) }));

const TEXT = 'Pause 11:27–11:39 · Mindestpause';
const FOLLOWING = Node.DOCUMENT_POSITION_FOLLOWING;

function plan(minRestSlots: number, visible?: (numbers: string) => boolean, language?: I18nInstance, showRestReason: boolean | undefined = true) {
  const tournament = asStored(cupNord({ minRestSlots }));
  const schedule = generateFullSchedule(tournament);
  const finals = finalsOf(schedule);
  const [semi1, semi2, third, final] = finals;
  const names = ['semi1', 'semi2', 'third', 'final'];
  const visibleMatchIds = visible === undefined ? undefined : new Set(finals.filter((_, i) => visible(names[i])).map((m) => m.id));
  const display = (
    <ScheduleDisplay schedule={schedule} currentMatches={tournament.matches} view={viewOf(tournament.matches, tournament.teams)}
      visibleMatchIds={visibleMatchIds} showRestReason={showRestReason} />
  );
  const { container } = render(language === undefined ? display : <I18nextProvider i18n={language}>{display}</I18nextProvider>);
  return { container, semi1, semi2, third, final };
}

const rows = (root: HTMLElement, kind: 'row' | 'card'): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(`[data-testid^="rest-pause-${kind}-"]`)];

const between = (root: HTMLElement, kind: 'row' | 'card', before: string, after: string): boolean => {
  const prefix = kind === 'row' ? 'final-row-' : 'final-card-';
  const a = root.querySelector(`[data-testid="${prefix}${before}"]`)!;
  const b = root.querySelector(`[data-testid="${prefix}${after}"]`)!;
  const [pause] = rows(root, kind);
  return (a.compareDocumentPosition(pause) & FOLLOWING) !== 0 && (pause.compareDocumentPosition(b) & FOLLOWING) !== 0;
};

describe('@W4-010:teil Spielplan zeigt die eingeschobene Pause mit Grund', () => {
  it.each(['row', 'card'] as const)('genau einmal (%s), zwischen Halbfinale und Spiel um Platz 3', (kind) => {
    const { container, semi2, third } = plan(1);

    expect(rows(container, kind).map((el) => el.textContent)).toEqual([TEXT]);
    expect(between(container, kind, semi2.id, third.id)).toBe(true);
  });

  it.each(['row', 'card'] as const)('ohne Angabe (%s): nur die Zeiten, kein Grund, auch nicht für Vorleseprogramme', (kind) => {
    const { container } = plan(1, undefined, undefined, false);
    const found = rows(container, kind);

    expect(found.map((el) => el.textContent)).toEqual(['Pause 11:27–11:39']);
    expect(found[0].querySelector('[aria-label]')).toBeNull();
    expect(found[0].getAttribute('aria-label')).toBeNull();
  });

  it('ohne Mindestpause keine Zeile', () => {
    const { container } = plan(0);

    expect(rows(container, 'row')).toHaveLength(0);
    expect(rows(container, 'card')).toHaveLength(0);
  });

  it('gefiltert ohne früheres Finalspiel: keine Zeile', () => {
    const { container } = plan(1, (name) => name === 'third' || name === 'final');

    expect(rows(container, 'row')).toHaveLength(0);
    expect(rows(container, 'card')).toHaveLength(0);
  });

  it('gefiltert mit einem früheren Finalspiel: die Zeile bleibt', () => {
    const { container } = plan(1, (name) => name === 'semi1' || name === 'third');

    expect(rows(container, 'row').map((el) => el.textContent)).toEqual([TEXT]);
  });

  it.each(['row', 'card'] as const)('englisch angezeigt (%s)', async (kind) => {
    const { container } = plan(1, undefined, await createRealI18n('en'));

    expect(rows(container, kind).map((el) => el.textContent)).toEqual(['Break 11:27–11:39 · minimum rest']);
  });

  it.each(['row', 'card'] as const)('englisch ohne Grund (%s)', async (kind) => {
    const { container } = plan(1, undefined, await createRealI18n('en'), false);

    expect(rows(container, kind).map((el) => el.textContent)).toEqual(['Break 11:27–11:39']);
  });
});
