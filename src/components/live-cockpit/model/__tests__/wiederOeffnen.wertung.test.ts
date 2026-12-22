/**
 * „Wieder öffnen“ der Turnierleitung gegen Wertung und Direkteintrag (Abgrenzung zu @W2A-026 „Nichtantritt zurücknehmen“, @FU-133, @SL-075):
 * Ein Spiel, das nie angepfiffen wurde (Nichtantritt-Wertung, Direkteintrag), bekommt KEINE Taste „Wieder öffnen“ – die Engine würde bei einer Wertung
 * sonst den Status auf `scheduled` zurücksetzen (`reopen.ts`, A-25n). Zurücknehmen geht nur über „Wertung zurücknehmen“ im Spielplan.
 * Die Zustände entstehen aus den echten Ereignissen (Fixtures 69g, 66f) über Engine und `phaseViewOf`, nicht aus erfundenen Ansichten.
 */
import { describe, expect, it } from 'vitest';
import { reduceMatch } from '../../../../core/match';
import { phaseViewOf } from '../../../../core/match/client/phaseView';
import type { EngineEvent, MatchContext } from '../../../../core/match';
import { wiederOeffnenMoeglich } from '../wiederOeffnen';

const CTX: MatchContext = { matchId: 'match-1', teamAId: 'teamA', teamBId: 'teamB' };
const SPAET = 1_000 + 20 * 60_000;
const olli = { kannSteuern: true, istLeitung: true, endstandSteht: false, folgespielAmFeld: false };

const eintrag = (payload: Record<string, unknown>): EngineEvent => ({
  id: '00000000-0000-4000-8000-000000000001', type: 'RESULT_ENTRY', actor: 'leitung', at: 1000, section: null, clockMs: null, payload, actorUser: 'owner',
});
const ansicht = (event: EngineEvent) => phaseViewOf(reduceMatch([event], CTX).state, CTX, SPAET);

describe('@FU-133 Wieder öffnen nur für angepfiffene Spiele – nicht für Wertung und Direkteintrag', () => {
  it('[App] @W2A-026 Nichtantritt-Wertung 0:2 (FC A trat nicht an): keine Taste „Wieder öffnen“', () => {
    const view = ansicht(eintrag({ scores: { teamA: 0, teamB: 2 }, forfeit: { absent: 'A' } }));
    expect(view.status).toBe('finished');
    expect(wiederOeffnenMoeglich(view, olli)).toBe(false);
  });

  it('[App] @FU-080 Direkteintrag 3:1 ohne Anpfiff: keine Taste „Wieder öffnen“', () => {
    const view = ansicht(eintrag({ scores: { teamA: 3, teamB: 1 } }));
    expect(view.status).toBe('finished');
    expect(wiederOeffnenMoeglich(view, olli)).toBe(false);
  });
});
