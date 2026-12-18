/**
 * matchProtocolRows (@SL-288): die gespeicherten Ereignis-Zeilen EINES Spiels, gezielt beim Öffnen des Protokolls geholt.
 * Bewusst getrennt von `getAll`: beendete Spiele (`live_state` ist dort NULL) kommen nicht dauerhaft in den Live-Speicher,
 * die Last am Turniertag bleibt wie bisher. Fehler werden geworfen (kein stilles „leer“), damit die Anzeige „keine Verbindung“ sagen kann.
 */
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import type { Tables } from '../../types/supabase';
import { RepositoryError } from '../errors';

export type ProtocolEventRow = Tables<'match_events'>;

export async function fetchMatchProtocolRows(matchId: string): Promise<ProtocolEventRow[]> {
  if (!isSupabaseConfigured || !supabase) {
    throw new RepositoryError('get', 'Supabase nicht konfiguriert');
  }
  const { data, error } = await supabase
    .from('match_events')
    .select('*')
    .eq('match_id', matchId)
    .eq('is_deleted', false)
    .order('seq', { ascending: true });
  if (error) {
    throw new RepositoryError('get', error.message);
  }
  return data ?? [];
}
