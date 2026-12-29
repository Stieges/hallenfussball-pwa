/**
 * Abschluss-Liste: ein Finalrunden-Spiel ohne Festlegung nennt Spiel und Aufgabe und führt zum Festlegen (hf-pt8f,
 * @LZ-105, @LZ-015). Folgespiele bleiben „ist noch offen“.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import i18n from 'i18next';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { FinishItem } from '../../../core/repositories/lifecycleRpc';
import { openAdvancements } from '../../../core/services/openAdvancements';
import { ADV } from '../../../test/advancementKit';
import { bothAbsentAt, bothAbsentTournament } from '../../../test/advancementUiKit';
import type { Tournament } from '../../../types/tournament';
import { describeFinishItem, finishItemsInOrder, type FinishT } from '../model/finishItems';

const t: FinishT = (key, options) => String(i18n.t(key, options as never));
beforeAll(async () => { await initRealDeI18n(); });

const open = (matchId: string, finalType?: string): FinishItem =>
  ({ kind: 'match_undecided', matchId, matchNumber: 11, ...(finalType === undefined ? {} : { finalType }) });
const describeIn = (tournament: Tournament, item: FinishItem) =>
  describeFinishItem(item, tournament, t, 0, 'de', [], openAdvancements(tournament));

describe('@LZ-105 die Abschluss-Liste führt zum Festlegen', () => {
  it.each([
    ['Halbfinale', bothAbsentTournament(), ADV.hf1, undefined, 'Halbfinale 1: Weiterkommen festlegen'],
    ['Finale', bothAbsentAt(ADV.finale), ADV.finale, 'final', 'Finale: Plätze festlegen'],
    ['Spiel um Platz 3 (@LZ-015)', bothAbsentAt(ADV.platz3), ADV.platz3, 'thirdPlace', 'Spiel um Platz 3: Plätze festlegen'],
  ])('%s', (_name, tournament, matchId, finalType, title) => {
    const view = describeIn(tournament, open(matchId, finalType));
    expect(view.title).toBe(title);
    expect(view.detail).toBe('Beide Teams nicht angetreten');
    expect(view.target).toBe(`/tournament/T-adv/schedule?weiterkommen=${matchId}`);
    expect(`${view.title} ${view.detail}`).not.toMatch(/Gruppe|Gleichstand/);
  });

  it('Gegenbeispiel: ein Folgespiel bleibt „noch offen“ und führt ins Cockpit', () => {
    const view = describeIn(bothAbsentTournament(), open(ADV.finale, 'final'));
    expect(view.title).toBe('Finale ist noch offen');
    expect(view.target).toBe(`/tournament/T-adv/live?matchId=${ADV.finale}`);
  });

  it('die Einträge zum Festlegen stehen zuerst, sonst bleibt die Reihenfolge', () => {
    const items = [open(ADV.finale, 'final'), open(ADV.platz3, 'thirdPlace'), open(ADV.hf1)];
    expect(finishItemsInOrder(items, openAdvancements(bothAbsentTournament())).map((item) => ('matchId' in item ? item.matchId : '')))
      .toEqual([ADV.hf1, ADV.finale, ADV.platz3]);
  });
});
