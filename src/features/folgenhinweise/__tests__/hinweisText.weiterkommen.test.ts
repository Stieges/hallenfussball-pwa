/**
 * Umweg vor der Korrektur eines Halbfinals (hf-pt8f, @ET-072): steht das betroffene Platzierungsspiel als „beide nicht
 * angetreten“, sagt der Folgen-Hinweis, dass seine Wertung zuerst zurückgenommen werden muss.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import i18n from 'i18next';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { Match, Tournament } from '../../../types/tournament';
import { describeFolgenHinweis } from '../model/hinweisText';
import { folgenTurnier, hinweis, SPIEL, TEAM } from './folgenKit';

const t = (key: string, options?: Record<string, unknown>) => String(i18n.t(key, options as never));
beforeAll(async () => { await initRealDeI18n(); });

const absent: Partial<Match> = { matchStatus: 'finished', decidedBy: 'forfeit', forfeitAbsent: 'both', scoreA: 0, scoreB: 0 };
const withAbsent = (turnier: Tournament, id: string): Tournament => ({
  ...turnier, matches: turnier.matches.map((m) => (m.id === id ? { ...m, ...absent } : m)),
});
const describeAt = (turnier: Tournament, matchId: string) => describeFolgenHinweis(
  hinweis({ kind: 'started_follow_up', matchId, originTeamId: TEAM.mitte, currentTeamId: TEAM.nord }), turnier, t,
);

describe('@ET-072 Folgen-Hinweis zum Platzierungsspiel ohne Antritt', () => {
  it('Spiel um Platz 3 „beide nicht angetreten“: erst dort die Wertung zurücknehmen', () => {
    expect(describeAt(withAbsent(folgenTurnier({ platz3: 'finished' }), SPIEL.platz3), SPIEL.platz3).zusatz)
      .toBe('Nimm zuerst die Wertung beim Spiel um Platz 3 zurück.');
  });

  it('Gegenbeispiel: ein gespieltes Spiel um Platz 3 bekommt den Satz nicht', () => {
    expect(describeAt(folgenTurnier({ platz3: 'finished' }), SPIEL.platz3).zusatz).toBeUndefined();
  });

  it('Gegenbeispiel: das Finale ist kein Platzierungsspiel für diesen Umweg', () => {
    expect(describeAt(withAbsent(folgenTurnier({ finale: 'finished' }), SPIEL.finale), SPIEL.finale).zusatz).toBeUndefined();
  });
});
