/**
 * „Spiel fortsetzen“ ohne Antwort der Datenbank, Regel an EINER Stelle (`computeView`): @SL-147 Schlusszeilen (28.12.2026),
 * @SL-258, @SL-279, @ZM-180. Die Antworten des Servers werden hier wie vom Ausgang gebucht (`resolveBatch`).
 */
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { LocalMatchStore, type BatchResolution } from '../LocalMatchStore';
import { viewOfCopy } from '../MatchEngine';
import { matchCopyKey } from '../matchCopy';
import { serverRules, type EngineEvent, type MatchContext } from '../..';

const CTX: MatchContext = { matchId: 'spiel-11', teamAId: 'nord', teamBId: 'sued' };
const RULES = serverRules({ durationMinutes: null, phase: null, groupPhaseDuration: 6, finalRoundDuration: null, config: { gamePeriods: 1, halftimeBreak: 0 }, finalsConfig: null });
const T0 = Date.parse('2026-12-28T10:00:00.000Z');

function ereignis(id: string, type: EngineEvent['type'], sekunde: number, extra: Partial<EngineEvent> = {}): EngineEvent {
  return { id, type, at: T0 + sekunde * 1000, actor: 'helper', section: 1, clockMs: sekunde * 1000, teamId: null, targetId: null, payload: {}, ...extra };
}

const ANPFIFF = ereignis('e-start', 'MATCH_START', 0, { payload: { rules: RULES } });
const ABPFIFF = ereignis('e-ende', 'MATCH_END', 180);
const FORTSETZEN = ereignis('e-reopen', 'REOPEN', 200, { clockMs: 180_000 });
const TOR = ereignis('e-tor', 'GOAL', 210, { teamId: 'nord' });

let lauf = 0;
/** Kopie, in der `beimServer` angenommen ist und `wartend` noch auf dem Gerät liegt. */
async function kopie(beimServer: EngineEvent[], wartend: EngineEvent[]): Promise<{ store: LocalMatchStore; konto: string; buche: (r: Partial<BatchResolution>) => Promise<void>; sicht: () => Promise<ReturnType<typeof viewOfCopy>> }> {
  const store = new LocalMatchStore();
  const konto = `konto-${(lauf += 1)}`;
  await store.create(konto, CTX.matchId, CTX, 'turnier');
  for (const event of [...beimServer, ...wartend]) {
    await store.addPending(konto, CTX.matchId, event);
  }
  const buche = async (r: Partial<BatchResolution>): Promise<void> => {
    await store.resolveBatch(matchCopyKey(konto, CTX.matchId), { ackedIds: [], rejected: [], reviewIds: [], ...r });
  };
  if (beimServer.length > 0) {
    await buche({ ackedIds: beimServer.map((e) => e.id) });
  }
  const sicht = async (): Promise<ReturnType<typeof viewOfCopy>> => {
    const geladen = await store.load(konto, CTX.matchId);
    if (!geladen) { throw new Error('Kopie fehlt'); }
    return viewOfCopy(geladen);
  };
  return { store, konto, buche, sicht };
}

describe('@SL-147 „Spiel fortsetzen“: Abpfiff schon bei der Datenbank, Fortsetzen noch nicht', () => {
  it('bleibt beendet, die Uhr steht beim Abpfiff, und das Spiel wartet auf Prüfung', async () => {
    const { sicht } = await kopie([ANPFIFF, ABPFIFF], [FORTSETZEN]);
    const { state, fortsetzenPruefung } = (await sicht()).result;
    expect(state.status).toBe('finished');
    expect(state.clock.running).toBe(false);
    expect(state.clock.elapsedMs).toBe(180_000);
    expect(fortsetzenPruefung).toEqual({ art: 'wartet', eventId: 'e-reopen' });
  });

  it('wartet der Abpfiff auch noch auf dem Gerät, läuft das Spiel sofort weiter', async () => {
    const { sicht } = await kopie([ANPFIFF], [ABPFIFF, FORTSETZEN]);
    const { state, fortsetzenPruefung } = (await sicht()).result;
    expect(state.status).toBe('running');
    expect(fortsetzenPruefung).toBeUndefined();
  });

  it('lief das Spiel schon weiter (Tor nach dem Fortsetzen), wird es nicht nachträglich angehalten, wenn nur der Abpfiff bestätigt ist', async () => {
    const { sicht } = await kopie([ANPFIFF, ABPFIFF], [FORTSETZEN, TOR]);
    expect((await sicht()).result.state.status).toBe('running');
  });

  it('nimmt die Datenbank an, läuft das Spiel mit ihrem Zustand weiter', async () => {
    const { buche, sicht } = await kopie([ANPFIFF, ABPFIFF], [FORTSETZEN]);
    await buche({ ackedIds: ['e-reopen'] });
    const { state, fortsetzenPruefung } = (await sicht()).result;
    expect(state.status).toBe('running');
    expect(state.clock.running).toBe(true);
    expect(fortsetzenPruefung).toBeUndefined();
  });

  it('@SL-258 legt die Datenbank es zur Klärung ab, bleibt das Spiel beendet und das Gerät sagt das', async () => {
    const { buche, sicht } = await kopie([ANPFIFF, ABPFIFF], [FORTSETZEN]);
    await buche({ reviewIds: ['e-reopen'], reviewReasons: { 'e-reopen': { code: 'AFTER_END' } } });
    const { state, fortsetzenPruefung } = (await sicht()).result;
    expect(state.status).toBe('finished');
    expect(fortsetzenPruefung).toEqual({ art: 'zurKlaerung', eventId: 'e-reopen' });
  });

  it.each([
    ['zu spät', 'FORBIDDEN_ACTOR', { reason: 'CONTINUE_WINDOW_EXPIRED' }, 'zuSpaet'],
    ['anderes Gerät', 'NOT_CONTROLLER', { reason: 'OTHER_DEVICE' }, 'anderesGeraet'],
    ['anderer Grund', 'INVALID_TRANSITION', undefined, 'sonst'],
  ] as const)('lehnt die Datenbank ab (%s), bleibt das Spiel beendet und das Gerät nennt den Grund', async (_name, code, detail, grund) => {
    const { buche, sicht } = await kopie([ANPFIFF, ABPFIFF], [FORTSETZEN]);
    await buche({ rejected: [{ event: FORTSETZEN, code, ...(detail ? { detail } : {}), rejectedAt: T0 }] });
    const { state, fortsetzenPruefung } = (await sicht()).result;
    expect(state.status).toBe('finished');
    expect(fortsetzenPruefung).toEqual({ art: 'abgewiesen', eventId: 'e-reopen', grund, code });
  });

  it('@SL-279 nach einem Golden Goal wartet das Fortsetzen ebenso, das Tor zählt weiter', async () => {
    const rules = { ...RULES, sectionSeconds: 600, knockout: true, tiebreak: 'goldenGoal' as const, overtimeSeconds: 300 };
    const verlauf = [
      ereignis('e-start', 'MATCH_START', 0, { payload: { rules } }),
      ereignis('e-regulaer', 'MATCH_END', 600),
      ereignis('e-verlaengerung', 'SECTION_START', 660, { section: 2, clockMs: 600_000 }),
      ereignis('e-gg', 'GOAL', 720, { teamId: 'nord', section: 2, clockMs: 660_000 }),
    ];
    const { sicht } = await kopie(verlauf, []);
    expect((await sicht()).result.state.status).toBe('finished');
    const wartend = await kopie(verlauf, [ereignis('e-reopen', 'REOPEN', 730, { section: 2, clockMs: 660_000 })]);
    const { state, fortsetzenPruefung } = (await wartend.sicht()).result;
    expect(state.status).toBe('finished');
    expect(state.scores.nord.overtime).toBe(1);
    expect(fortsetzenPruefung?.art).toBe('wartet');
  });

  it('das „Wieder öffnen“ der Turnierleitung mit Grund bleibt, wie es war', async () => {
    const spaet = ereignis('e-reopen', 'REOPEN', 900, { actor: 'leitung', clockMs: 180_000, payload: { reason: 'Uhr falsch' } });
    const { sicht } = await kopie([ANPFIFF, ABPFIFF], [spaet]);
    expect((await sicht()).result.state.status).toBe('running');
  });
});
