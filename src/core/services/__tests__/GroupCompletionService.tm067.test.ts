/**
 * Bündel B11 (Beads hf-xos.11): @TM-067 „Nicht mehr spielbare Spiele werden als ‚nicht ausgetragen‘ beendet“ –
 * Teil „Dann ist die Finalrunde abgeschlossen“ (Record `2026-10-01_turniermodi`). Aus dem Gherkin abgeleitet.
 *
 * Gegeben beide Halbfinals sind entschieden, Finale und Spiel um Platz 3 sind nicht angepfiffen · Und die Hallenzeit
 * endet · Wenn Olli Finale und Spiel um Platz 3 mit dem Grund „Hallenzeit abgelaufen“ als „nicht ausgetragen“ beendet
 * · Dann ist die Finalrunde abgeschlossen. Gegenbeispiel: nur eines der beiden beendet → die Finalrunde läuft noch.
 */
import { describe, expect, it } from 'vitest';
import type { Match, Tournament } from '../../../types/tournament';
import { phaseState } from '../GroupCompletionService';
import { completion, matchLabelled, tournamentFromFixture, withMatch } from '../../standings/__tests__/groupCompletionKit';

const finished = (scoreA: number, scoreB: number): Partial<Match> => ({ matchStatus: 'finished', scoreA, scoreB, decidedBy: 'regular' });
const skipped: Partial<Match> = { matchStatus: 'skipped', skippedReason: 'Hallenzeit abgelaufen' };

/** Hallencup Nord, Gruppen abgeschlossen, beide Halbfinals entschieden; `rest` setzt Platz 3 und Finale. */
function nachHalbfinals(rest: Record<string, Partial<Match>>): Tournament {
  const base = tournamentFromFixture('hallencup');
  const alle = base.teams.map((team) => team.group ?? '');
  const gruppen = [...new Set(alle)].filter((g) => g !== '');
  const mitAbschluss: Tournament = {
    ...base,
    groupCompletions: gruppen.map((g) => completion(g, base.teams.filter((team) => team.group === g).map((team) => team.id))),
  };
  return Object.entries({ '1. Halbfinale': finished(2, 1), '2. Halbfinale': finished(1, 0), ...rest }).reduce(
    (acc, [label, change]) => withMatch(acc, matchLabelled(acc, label).id, change),
    mitAbschluss,
  );
}

describe('@TM-067:teil Finalrunde nach „nicht ausgetragen“', () => {
  it('@TM-067:teil Finale und Spiel um Platz 3 mit Grund „Hallenzeit abgelaufen“ beendet: die Finalrunde ist abgeschlossen', () => {
    const t = nachHalbfinals({ 'Spiel um Platz 3': skipped, Finale: skipped });
    expect(phaseState(t, 'finals')).toBe('completed');
    for (const label of ['Spiel um Platz 3', 'Finale']) {
      expect(matchLabelled(t, label)).toMatchObject({ matchStatus: 'skipped', skippedReason: 'Hallenzeit abgelaufen' });
      expect(matchLabelled(t, label).scoreA).toBeUndefined();
    }
  });

  it('@TM-067:teil Gegenbeispiel: nur das Finale „nicht ausgetragen“, Spiel um Platz 3 noch offen: die Finalrunde ist nicht abgeschlossen', () => {
    const t = nachHalbfinals({ Finale: skipped });
    expect(phaseState(t, 'finals')).toBe('running');
  });
});
