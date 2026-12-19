/**
 * Test-Hilfe für das Speichern in einem Schritt (Weg 3, @FU-140): Turnier-Vorlage, Antwort „Funktion fehlt“ für ältere Tests und
 * ein kleiner nachgebauter Server, der die Regeln von `save_tournament` auf Version und Kennung abbildet (Migration
 * `20261207_001`: Basis stimmt → ok; Version = Basis + 1 mit gleicher Kennung → already_applied; sonst conflict). Keine eigene Logik der App.
 */
import { createMatchRow, createTeamRow, createTournamentRow } from '../../../../tests/factories/supabase';
import { mapTournamentFromSupabase } from '../supabaseMappers';
import { testUuid } from '../../../test/testIds';
import type { Tournament } from '../../models/types';

export const TEAM_A = testUuid(11);
export const TEAM_B = testUuid(12);
export const MATCH_1 = testUuid(21);
export const MATCH_2 = testUuid(22);
export const TOURNAMENT_ID = 'tournament-1';

/** Antwort der Datenbank-Schnittstelle, wenn es `save_tournament` am Server nicht gibt (so gemessen: 404, PGRST202). */
export const FUNKTION_FEHLT = {
  data: null,
  error: { code: 'PGRST202', message: 'Could not find the function public.save_tournament in the schema cache' },
};

/** Turnier mit zwei Teams und zwei Spielen auf Version `version` (Spiel 1 Feld 1 um 14:00, Spiel 2 Feld 1 um 14:12). */
export function turnierMitVersion(version: number | null): Tournament {
  return mapTournamentFromSupabase(
    createTournamentRow({ version }),
    [createTeamRow({ id: TEAM_A, name: 'FC Nord' }), createTeamRow({ id: TEAM_B, name: 'SV Süd' })],
    [
      createMatchRow({ id: MATCH_1, team_a_id: TEAM_A, team_b_id: TEAM_B, field: 1, scheduled_start: '14:00:00', match_number: 1 }),
      createMatchRow({ id: MATCH_2, team_a_id: TEAM_B, team_b_id: TEAM_A, field: 1, scheduled_start: '14:12:00', match_number: 2 }),
    ],
  );
}

/** Zustand des nachgebauten Servers am Turnier. */
export interface ServerStand { version: number; fingerprint: string | null; aufrufe: number }

interface RpcArgs { p_expected_version: number; p_fingerprint: string }
type RpcAntwort = { data: unknown; error: { code?: string; message: string } | null };

/**
 * Nachgebauter `save_tournament`. `verliereAntworten`: so viele Antworten gehen verloren (der Server führt aus, das Gerät sieht einen
 * Netzfehler, wie „Failed to fetch“) – das ist die Lage von @FU-140 / @FU-142 nach dem Abreißen.
 */
export function nachgebauterServer(stand: ServerStand, verliereAntworten = 0): (name: string, args: RpcArgs) => Promise<RpcAntwort> {
  let zuVerlieren = verliereAntworten;
  return async (_name, args) => {
    stand.aufrufe += 1;
    let antwort: RpcAntwort;
    if (args.p_expected_version === stand.version) {
      stand.version += 1;
      stand.fingerprint = args.p_fingerprint;
      antwort = { data: { status: 'ok', version: stand.version }, error: null };
    } else if (stand.version === args.p_expected_version + 1 && stand.fingerprint === args.p_fingerprint) {
      antwort = { data: { status: 'already_applied', version: stand.version }, error: null };
    } else {
      antwort = { data: { status: 'conflict', version: stand.version }, error: null };
    }
    if (zuVerlieren > 0 && antwort.error === null && (antwort.data as { status: string }).status === 'ok') {
      zuVerlieren -= 1;
      return { data: null, error: { code: '', message: 'TypeError: Failed to fetch' } };
    }
    return antwort;
  };
}
