/**
 * @SL-292 Regel D im Spielplan (`reopenAllowedOf`), aus echten Ereignissen: Spiel 7 (Fixture 64e: Anpfiff, drei Tore, von Hand abgepfiffen) steht beendet auf
 * Feld 1. Sperre nur durch ein NACH ihm angepfiffenes Spiel desselben Felds (@SL-263); ein früheres hängendes sperrt nicht; ein angepfiffenes
 * K.-o.-Folgespiel sperrt (@SL-266); Wertung und Direkteintrag haben keinen Anpfiff und bekommen nie „Wieder öffnen“ (@FU-133).
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ScheduledMatch } from '../../../../core/generators';
import { continueLog, initialState } from '../../../../core/match';
import type { EngineEvent, MatchContext } from '../../../../core/match';
import type { LiveMatch } from '../../../live-cockpit/types';
import { reopenAllowedOf, type ReopenAllowedInput } from '../reopenAllowed';

interface FixtureDoc { ctx: MatchContext; events: EngineEvent[] }
const doc = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../../core/match/__fixtures__/64e-fortsetzen-nach-abpfiff-von-hand-20s.json'), 'utf-8')) as FixtureDoc;
const SIEBEN = doc.ctx.matchId;
const ctx: MatchContext = doc.ctx;
const bisAbpfiff = doc.events.filter((e) => e.type !== 'REOPEN');
const ENDE = 181_000;

const spiel = (id: string, nummer: number, feld: number) => ({ id, matchNumber: nummer, field: feld }) as ScheduledMatch;
const engineMit = (ereignisse: readonly EngineEvent[], jetzt = ENDE + 5 * 60_000): ReopenAllowedInput['engine'] => {
  const state = continueLog(initialState(ctx), [...ereignisse], ctx).state;
  return { view: (id: string) => (id === SIEBEN ? { result: { state } } as never : null), serverNow: () => jetzt };
};
const live = (...laufend: string[]) => new Map(laufend.map((id) => [id, { status: 'RUNNING' } as LiveMatch]));
const kopie = (id: string, actualStart?: string) => ({ id, actualStart });
const eingabe = (extra: Partial<ReopenAllowedInput> = {}): ReopenAllowedInput => ({
  matches: [spiel(SIEBEN, 7, 1), spiel('spiel-8', 8, 1), spiel('spiel-9', 9, 2)],
  liveMatches: new Map(), engine: engineMit(bisAbpfiff), turnierSpiele: [kopie(SIEBEN, '2026-12-08T10:00:00.000Z')], ...extra,
});

describe('@SL-292 Regel D für „Wieder öffnen“ im Spielplan', () => {
  it('[App] @SL-292 Zeile 1: seit 5 Minuten beendet, nach Spiel 7 nichts angepfiffen: erlaubt (ohne die 30 Sekunden)', () => {
    expect(reopenAllowedOf(SIEBEN, eingabe())).toBe(true);
  });

  it('[App] @SL-292 Zeile 2: nach Spiel 7 wurde auf Feld 1 Spiel 8 angepfiffen (Anpfiff laut Server): nicht erlaubt', () => {
    const turnierSpiele = [kopie(SIEBEN, '2026-12-08T10:00:00.000Z'), kopie('spiel-8', '2026-12-08T10:15:00.000Z')];
    expect(reopenAllowedOf(SIEBEN, eingabe({ turnierSpiele, liveMatches: live('spiel-8') }))).toBe(false);
  });

  it('[App] @SL-263: ein Spiel auf einem ANDEREN Feld, das läuft, sperrt nicht', () => {
    const turnierSpiele = [kopie(SIEBEN, '2026-12-08T10:00:00.000Z'), kopie('spiel-9', '2026-12-08T10:15:00.000Z')];
    expect(reopenAllowedOf(SIEBEN, eingabe({ turnierSpiele, liveMatches: live('spiel-9') }))).toBe(true);
  });

  it('[App] @SL-263: ein früher angepfiffenes, noch laufendes („hängendes“) Spiel desselben Felds sperrt nicht', () => {
    const turnierSpiele = [kopie(SIEBEN, '2026-12-08T10:15:00.000Z'), kopie('spiel-8', '2026-12-08T10:00:00.000Z')];
    expect(reopenAllowedOf(SIEBEN, eingabe({ turnierSpiele, liveMatches: live('spiel-8') }))).toBe(true);
  });

  it('[App] @FU-133: ohne Engine-Kopie des Spiels (Gerät kennt es nicht) wird nichts angeboten', () => {
    expect(reopenAllowedOf(SIEBEN, eingabe({ engine: null }))).toBe(false);
    expect(reopenAllowedOf('unbekannt', eingabe())).toBe(false);
  });

  it('[App] @FU-133 / @W2A-026: ein gewertetes Spiel (Nichtantritt, nie angepfiffen) bekommt kein „Wieder öffnen“', () => {
    const wertung: EngineEvent = { id: '00000000-0000-4000-8000-000000000001', type: 'RESULT_ENTRY', actor: 'leitung', at: 1000, section: null, clockMs: null, payload: { scores: { teamA: 0, teamB: 2 }, forfeit: { absent: 'A' } }, actorUser: 'owner' };
    expect(reopenAllowedOf(SIEBEN, eingabe({ engine: engineMit([wertung]) }))).toBe(false);
  });
});
