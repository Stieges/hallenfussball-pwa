/**
 * @FU-156: Ein abgeschlossenes oder abgebrochenes Turnier behält die Teamreihenfolge des Servers. `guard_closed_tournament`
 * (20261113_003) lehnt dort jede Änderung an `teams` ab (55000) – ein neuer Listenplatz in `sort_order` machte das ganze
 * Speichern unmöglich. Der Wert wird ersetzt, nicht weggelassen: Ein Sammel-Upsert schriebe für einen fehlenden Schlüssel
 * NULL. Der Zustand wird nur gelesen, wenn sich überhaupt ein Wert änderte.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/supabase';
import { RepositoryError } from '../errors';
import { parseStoredLifecycle } from '../services/lifecycle';

type TeamInsert = Database['public']['Tables']['teams']['Insert'];

export interface ServerTeamOrder {
  id: string;
  sort_order: number | null;
}

export async function keepClosedTeamOrder(
  client: SupabaseClient<Database>,
  tournamentId: string,
  teamRows: TeamInsert[],
  existingTeams: readonly ServerTeamOrder[],
): Promise<TeamInsert[]> {
  const stored = new Map(existingTeams.map((team) => [team.id, team.sort_order]));
  const differs = teamRows.some((row) => {
    const value = stored.get(row.id ?? '');
    return value !== undefined && value !== row.sort_order;
  });
  if (!differs) {
    return teamRows;
  }

  const { data, error } = await client.from('tournaments').select('lifecycle_status').eq('id', tournamentId).maybeSingle();
  if (error) {
    throw new RepositoryError('saveTeams', error.message, error);
  }
  const lifecycle = parseStoredLifecycle(data?.lifecycle_status);
  if (lifecycle !== 'finished' && lifecycle !== 'cancelled') {
    return teamRows;
  }
  return teamRows.map((row) => {
    const value = stored.get(row.id ?? '');
    return value === undefined ? row : { ...row, sort_order: value };
  });
}
