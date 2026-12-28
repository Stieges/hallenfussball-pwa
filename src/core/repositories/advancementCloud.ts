/**
 * Konto-Aufruf „Weiterkommen festlegen“ (`set_advancement`, Migration `20261229_001`; hf-pt8f, @TM-231, @TM-233, @ET-004).
 * Muster und Fehlerpolitik wie `groupCompletionCloud.ts`: 42501 → `forbidden`, 40P01/55P03 → `RetryLaterError`, alles andere
 * (Funktion fehlt, unbekannte Antwort, Netzabbruch) → `RepositoryError`, nie ein Erfolg. Ohne Typbindung: `p_team_id` ist in
 * den erzeugten Typen `string`, die Funktion nimmt aber `null` („geteilt“) – nie ein leerer Text.
 */
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/supabase';
import { ADVANCEMENT_REJECTIONS, type SetAdvancementRequest, type SetAdvancementResult } from '../models/advancement';
import { TeamIdSchema } from '../models/schemas/MatchSlotSchema';
import { callRpc, parseOrThrow, requireRpc, type UntypedRpc } from './groupCompletionCloud';

const ResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), code: z.literal('ALREADY_APPLIED').optional() }),
  z.object({
    status: z.literal('rejected'),
    code: z.enum(ADVANCEMENT_REJECTIONS),
    teamId: TeamIdSchema.nullish(),
    shared: z.boolean().optional(),
    matchId: z.string().optional(),
  }),
]);

export function setAdvancementArgs({ matchId, choice, reason, expected }: SetAdvancementRequest): Record<string, unknown> {
  return {
    p_match_id: matchId,
    p_team_id: choice.teamId ?? null,
    p_reason: reason,
    p_expected_team_id: expected?.teamId ?? null,
    p_shared: choice.shared === true,
    p_expected_shared: expected?.shared === true,
  };
}

export async function callSetAdvancement(
  client: SupabaseClient<Database> | null,
  request: SetAdvancementRequest,
): Promise<SetAdvancementResult> {
  const operation = 'setAdvancement';
  const bound = requireRpc(client, operation);
  // `callRpc` meldet „kein Recht“ als `null`; eine leere Antwort ohne Fehler darf nicht genauso aussehen.
  const rpc: UntypedRpc = async (fn, args) => {
    const response = await bound(fn, args);
    return response.error ? response : { ...response, data: response.data ?? {} };
  };
  const data = await callRpc(rpc, operation, 'set_advancement', setAdvancementArgs(request));
  if (data === null) {
    return { status: 'forbidden' };
  }
  const response = parseOrThrow(ResponseSchema, data, operation, 'set_advancement');
  if (response.status === 'ok') {
    return { status: 'ok', alreadyApplied: response.code === 'ALREADY_APPLIED' };
  }
  const { code, teamId, shared, matchId } = response;
  return {
    status: 'rejected',
    code,
    ...(teamId === null || teamId === undefined ? {} : { teamId }),
    ...(shared === undefined ? {} : { shared }),
    ...(matchId === undefined ? {} : { matchId }),
  };
}
