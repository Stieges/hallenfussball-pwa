/**
 * Konto-Aufruf „Weiterkommen festlegen“ (`set_advancement`, Migration `20261229_001`, hf-pt8f): Argumente, Antworten und
 * Fehler. @TM-231, @TM-233, @TM-236, @TM-237, @ET-004. „Geteilt“ sendet nie leeren Text als Team.
 */
import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../../types/supabase';
import { RepositoryError, RetryLaterError } from '../../errors';
import { ADVANCEMENT_REJECTIONS, type SetAdvancementRequest } from '../../models/advancement';
import { TeamIdSchema } from '../../models/schemas/MatchSlotSchema';
import { testUuid } from '../../../test/testIds';
import { callSetAdvancement } from '../advancementCloud';

type RpcResponse = { data: unknown; error: { code?: string; message: string } | null };

function clientWith(response: RpcResponse) {
  const rpc = vi.fn((_fn: string, _args: Record<string, unknown>) => Promise.resolve(response));
  return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
}
const ok = (data: unknown): RpcResponse => ({ data, error: null });
const fehler = (code: string): RpcResponse => ({ data: null, error: { code, message: 'x' } });

const [MATCH, FINALE] = [testUuid(31), testUuid(34)];
const [NORD, BERG] = [TeamIdSchema.parse(testUuid(32)), TeamIdSchema.parse(testUuid(33))];
const team: SetAdvancementRequest = { matchId: MATCH, choice: { teamId: BERG }, reason: 'Los' };

describe('callSetAdvancement', () => {
  it('@TM-231 Team ohne bisherige Wahl: erwartetes Team null, nicht geteilt', async () => {
    const { client, rpc } = clientWith(ok({ status: 'ok', teamId: BERG, shared: false }));
    expect(await callSetAdvancement(client, team)).toEqual({ status: 'ok', alreadyApplied: false });
    expect(rpc).toHaveBeenCalledWith('set_advancement', {
      p_match_id: MATCH, p_team_id: BERG, p_reason: 'Los', p_expected_team_id: null, p_shared: false, p_expected_shared: false,
    });
  });

  it('@ET-004 geteilt: Team null (nie leerer Text); bisher ein Team', async () => {
    const { client, rpc } = clientWith(ok({ status: 'ok', teamId: null, shared: true }));
    await callSetAdvancement(client, { ...team, choice: { shared: true }, expected: { teamId: NORD } });
    expect(rpc.mock.calls[0][1]).toEqual({
      p_match_id: MATCH, p_team_id: null, p_reason: 'Los', p_expected_team_id: NORD, p_shared: true, p_expected_shared: false,
    });
  });

  it('bisher geteilt: erwartet geteilt, kein erwartetes Team', async () => {
    const { client, rpc } = clientWith(ok({ status: 'ok', teamId: BERG, shared: false }));
    await callSetAdvancement(client, { ...team, expected: { shared: true } });
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_expected_team_id: null, p_expected_shared: true });
  });

  it('schon so gespeichert → ok mit alreadyApplied', async () => {
    const { client } = clientWith(ok({ status: 'ok', code: 'ALREADY_APPLIED', teamId: BERG, shared: false }));
    expect(await callSetAdvancement(client, team)).toEqual({ status: 'ok', alreadyApplied: true });
  });

  it.each(ADVANCEMENT_REJECTIONS.map((code) => [code]))('Ablehnung %s kommt mit Code an', async (code) => {
    const { client } = clientWith(ok({ status: 'rejected', code }));
    expect(await callSetAdvancement(client, team)).toEqual({ status: 'rejected', code });
  });

  it('@TM-236 @TM-237 die Zusatzangaben kommen an (Team, geteilt, Spiel)', async () => {
    const anders = clientWith(ok({ status: 'rejected', code: 'DECIDED_ELSEWHERE', teamId: NORD, shared: false }));
    expect(await callSetAdvancement(anders.client, team)).toEqual({ status: 'rejected', code: 'DECIDED_ELSEWHERE', teamId: NORD, shared: false });
    const geteilt = clientWith(ok({ status: 'rejected', code: 'DECIDED_ELSEWHERE', teamId: null, shared: true }));
    expect(await callSetAdvancement(geteilt.client, team)).toEqual({ status: 'rejected', code: 'DECIDED_ELSEWHERE', shared: true });
    const laeuft = clientWith(ok({ status: 'rejected', code: 'FOLLOW_UP_STARTED', matchId: FINALE }));
    expect(await callSetAdvancement(laeuft.client, team)).toEqual({ status: 'rejected', code: 'FOLLOW_UP_STARTED', matchId: FINALE });
  });

  it('@TM-083 42501 → forbidden', async () => {
    expect(await callSetAdvancement(clientWith(fehler('42501')).client, team)).toEqual({ status: 'forbidden' });
  });

  it.each(['40P01', '55P03'])('%s → RetryLaterError', async (code) => {
    await expect(callSetAdvancement(clientWith(fehler(code)).client, team)).rejects.toBeInstanceOf(RetryLaterError);
  });

  it.each<[string, RpcResponse]>([
    ['Funktion fehlt', fehler('PGRST202')],
    ['unbekannter Zustand', ok({ status: 'maybe' })],
    ['unbekannter Ablehnungscode', ok({ status: 'rejected', code: 'NEU' })],
    ['leere Antwort', ok(null)],
  ])('%s → RepositoryError, nie ein Erfolg', async (_name, response) => {
    await expect(callSetAdvancement(clientWith(response).client, team)).rejects.toBeInstanceOf(RepositoryError);
  });

  it('Netzabbruch → RepositoryError; ohne Client auch', async () => {
    const client = { rpc: () => Promise.reject(new TypeError('Failed to fetch')) } as unknown as SupabaseClient<Database>;
    await expect(callSetAdvancement(client, team)).rejects.toBeInstanceOf(RepositoryError);
    await expect(callSetAdvancement(null, team)).rejects.toBeInstanceOf(RepositoryError);
  });
});
