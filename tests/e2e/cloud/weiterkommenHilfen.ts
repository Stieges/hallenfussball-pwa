/**
 * tests/e2e/cloud/weiterkommenHilfen.ts – Aufbau und Datenbankblick für `weiterkommen.cloud.spec.ts` (@TM-231):
 * eigene Kopie der Vorlage, Gruppenspiele und Halbfinals am Server, Lesen von Finalrunde und gespeichertem Endstand.
 * Nur lokaler Stack (Service-Rolle sperrt gegen Produktion).
 */
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { deleteCup, svc } from './coadminEinsatz';
import { fetchEngineRows, getStoredAccessToken } from './engineHelpers';
import { getLocalServiceRoleClient } from './helpers';
import { appendOwner, eventOf, regularResultEvents } from './turniertag/steps/playViaRpc';
import type { TurniertagMatch } from './turniertag/steps/shared';
import { localDateIso } from '../../../src/core/view/time';
import { E2E_WEITERKOMMEN_CUP_ID, E2E_WEITERKOMMEN_GRUPPEN } from './weiterkommenCup';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export type Spiel = TurniertagMatch & { advance_team_id: string | null; advance_shared: boolean | null; forfeit_absent: string | null };

export interface Cup {
  id: string;
  ownerId: string;
  /** Name → Team-Id und zurück. */
  teamId: (name: string) => string;
  teamName: (id: string | null | undefined) => string;
}

export async function kopiere(): Promise<Cup> {
  const [source] = await svc('GET', `/rest/v1/tournaments?id=eq.${E2E_WEITERKOMMEN_CUP_ID}`);
  if (!source) { throw new Error('Vorlage „Weiterkommen“ fehlt -- npm run test:env:seed.'); }
  const teams = await svc('GET', `/rest/v1/teams?tournament_id=eq.${E2E_WEITERKOMMEN_CUP_ID}`);
  const matches = await svc('GET', `/rest/v1/matches?tournament_id=eq.${E2E_WEITERKOMMEN_CUP_ID}`);
  const alt = new Set([String(source.id), ...teams.map((r) => String(r.id)), ...matches.map((r) => String(r.id))].map((i) => i.toLowerCase()));
  const neu = new Map([...alt].map((id) => [id, randomUUID()]));
  const remap = <T,>(rows: T): T => JSON.parse(JSON.stringify(rows).replace(UUID, (hit) => neu.get(hit.toLowerCase()) ?? hit)) as T;
  const { change_revision: _drop, ...row } = remap(source);
  const id = String(row.id);
  await svc('POST', '/rest/v1/tournaments', [{
    ...row, title: `Weiterkommen ${randomUUID().slice(0, 6)}`, date: localDateIso(), is_public: false, share_code: null,
    share_code_created_at: null, version: 1, deleted_at: null,
  }]);
  const neueTeams = remap(teams);
  try {
    await svc('POST', '/rest/v1/teams', neueTeams);
    await svc('POST', '/rest/v1/matches', remap(matches));
  } catch (error) {
    await deleteCup(id);
    throw error;
  }
  const ids = new Map(neueTeams.map((t) => [String(t.name), String(t.id)]));
  const namen = new Map(neueTeams.map((t) => [String(t.id), String(t.name)]));
  return {
    id,
    ownerId: String(source.owner_id),
    teamId: (name) => {
      const found = ids.get(name);
      if (!found) { throw new Error(`Team „${name}“ fehlt in der Kopie`); }
      return found;
    },
    teamName: (teamId) => (teamId ? namen.get(teamId) ?? `? ${teamId}` : '–'),
  };
}

export async function spiele(cup: Cup): Promise<Spiel[]> {
  return (await svc('GET', `/rest/v1/matches?tournament_id=eq.${cup.id}&select=id,round,match_number,team_a_id,team_b_id,score_a,score_b,match_status,phase,group_letter,slot_a_source,slot_b_source,advance_team_id,advance_shared,forfeit_absent&order=match_number.asc`)) as unknown as Spiel[];
}

export async function spiel(cup: Cup, matchId: string): Promise<Spiel> {
  const found = (await spiele(cup)).find((m) => m.id === matchId);
  if (!found) { throw new Error(`Spiel ${matchId} fehlt`); }
  return found;
}

export interface Finalrunde { hf1: string; hf2: string; platz3: string; finale: string }

/** Halbfinale 1 ist die Partie mit FC Nord (Erster A gegen Zweiter B); die beiden anderen nach ihrer Herkunft. */
async function finalrunde(cup: Cup): Promise<Finalrunde> {
  const finals = (await spiele(cup)).filter((m) => m.phase !== 'groupStage');
  const mit = (name: string) => finals.find((m) => m.team_a_id === cup.teamId(name) || m.team_b_id === cup.teamId(name));
  const folge = (role: 'winner' | 'loser') => finals.find((m) => m.slot_a_source?.kind === 'matchResult' && (m.slot_a_source as { role?: string }).role === role);
  const [hf1, hf2, platz3, finale] = [mit('FC Nord'), mit('SV Süd'), folge('loser'), folge('winner')];
  if (!hf1 || !hf2 || !platz3 || !finale) { throw new Error(`Finalrunde unvollständig: ${JSON.stringify(finals)}`); }
  return { hf1: hf1.id, hf2: hf2.id, platz3: platz3.id, finale: finale.id };
}

/** Alle Gruppenspiele am Server: in jeder Gruppe gewinnt das weiter vorne genannte Team. */
export async function gruppenSpielen(cup: Cup): Promise<void> {
  const rang = new Map<string, number>();
  for (const namen of Object.values(E2E_WEITERKOMMEN_GRUPPEN)) {
    namen.forEach((name, index) => rang.set(cup.teamId(name), index));
  }
  for (const match of (await spiele(cup)).filter((m) => m.phase === 'groupStage')) {
    const a = rang.get(match.team_a_id ?? '') ?? 0;
    const b = rang.get(match.team_b_id ?? '') ?? 0;
    const events = regularResultEvents(match, a < b ? b - a : 0, b < a ? a - b : 0);
    const result = await appendOwner(match.id, events);
    expect(result.results.map((r) => r.status), 'Gruppenspiel am Server').toEqual(events.map(() => 'accepted'));
  }
}

/** Beide Gruppen über die Oberfläche abschließen (@TM-046); danach stehen die Halbfinals. */
export async function gruppenAbschliessen(page: Page, cup: Cup): Promise<Finalrunde> {
  await page.goto(`/#/tournament/${cup.id}/schedule`);
  for (const gruppe of ['A', 'B']) {
    await page.locator(`[data-testid="group-close-button-${gruppe}"]`).click({ timeout: 30_000 });
    const dialog = page.getByTestId('group-close-dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('group-close-confirm').click();
    await expect(dialog, `Gruppe ${gruppe} abgeschlossen`).toHaveCount(0, { timeout: 30_000 });
  }
  await expect.poll(
    async () => (await spiele(cup)).filter((m) => m.phase !== 'groupStage' && m.team_a_id !== null && m.team_b_id !== null).length,
    { message: 'beide Halbfinals besetzt', timeout: 30_000 }
  ).toBe(2);
  return finalrunde(cup);
}

/** Ergebnis am Server: `sieger` gewinnt 2:1. */
export async function sieg(cup: Cup, matchId: string, sieger: string): Promise<void> {
  const match = await spiel(cup, matchId);
  const heim = match.team_a_id === cup.teamId(sieger);
  const events = regularResultEvents(match, heim ? 2 : 1, heim ? 1 : 2);
  const result = await appendOwner(matchId, events);
  expect(result.results.map((r) => r.status), `Ergebnis am Server: ${sieger} gewinnt`).toEqual(events.map(() => 'accepted'));
}

async function eintragen(matchId: string, type: string, extra: Parameters<typeof eventOf>[3]): Promise<void> {
  const at = Date.now() - 30_000;
  const result = await appendOwner(matchId, [eventOf(type, at, at, extra)]);
  expect(result.results[0].status, `${type} am Server`).toBe('accepted');
}

export const anpfeifen = (matchId: string): Promise<void> => eintragen(matchId, 'MATCH_START', { section: 1, clockMs: 0 });

/** Die Turnierleitung nimmt eine Wertung zurück. */
export const zuruecknehmen = (matchId: string): Promise<void> =>
  eintragen(matchId, 'REOPEN', { section: null, clockMs: null, payload: { reason: 'Wertung zurueck' } });

/** Wertung „beide nicht angetreten“ am Server (Vorbedingung). */
export async function beideNichtAngetreten(cup: Cup, matchId: string): Promise<void> {
  const match = await spiel(cup, matchId);
  const at = Date.now() - 60_000;
  const result = await appendOwner(matchId, [
    eventOf('RESULT_ENTRY', at, at, { section: null, clockMs: null, payload: { scores: { [match.team_a_id ?? '']: 0, [match.team_b_id ?? '']: 0 }, forfeit: { absent: 'both' } } }),
  ]);
  expect(result.results[0].status, 'Wertung „beide“ am Server').toBe('accepted');
}

/** Festlegung am Server als Turnierleitung (Vorbedingung). */
export async function festlegenAmServer(matchId: string, teamId: string): Promise<void> {
  const { url, anonKey } = getLocalServiceRoleClient();
  const res = await fetch(`${url}/rest/v1/rpc/set_advancement`, {
    method: 'POST',
    headers: { apikey: anonKey, Authorization: `Bearer ${getStoredAccessToken('owner')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_match_id: matchId, p_team_id: teamId, p_reason: 'Los' }),
  });
  expect(await res.json(), 'Festlegung am Server').toMatchObject({ status: 'ok' });
}

export async function lifecycle(cup: Cup): Promise<string> {
  const [row] = await svc('GET', `/rest/v1/tournaments?id=eq.${cup.id}&select=lifecycle_status`);
  return String(row.lifecycle_status);
}

/** Gespeicherter Endstand als „Platz Name“, in gespeicherter Reihenfolge. */
export async function gespeicherterEndstand(cup: Cup): Promise<Array<{ platz: number; team: string }>> {
  const [row] = await svc('GET', `/rest/v1/tournament_final_standings?tournament_id=eq.${cup.id}&select=snapshot`);
  const ranking = (row?.snapshot as { ranking?: Array<{ teamId: string; place: number }> } | undefined)?.ranking ?? [];
  return ranking.map((r) => ({ platz: r.place, team: cup.teamName(r.teamId) }));
}

export interface Oeffentlich { code: string; monitorId: string }

/** Macht die Kopie öffentlich (Zuschauer-Seite) und legt einen Monitor mit „Nächste Spiele“ an. */
export async function oeffentlichMachen(cup: Cup): Promise<Oeffentlich> {
  const monitorId = randomUUID();
  const jetzt = new Date().toISOString();
  const [row] = await svc('GET', `/rest/v1/tournaments?id=eq.${cup.id}&select=config`);
  const monitor = {
    id: monitorId, name: 'Haupthalle', defaultSlideDuration: 15, transition: 'none', transitionDuration: 0, theme: 'dark', performanceMode: 'high',
    slides: [{ id: randomUUID(), type: 'next-matches', config: { matchCount: 5 }, duration: null, order: 0 }], createdAt: jetzt, updatedAt: jetzt,
  };
  // „Freigegeben“ steht in `config.publishedAt` (ohne das lehnt `make_tournament_public` ab).
  await svc('PATCH', `/rest/v1/tournaments?id=eq.${cup.id}`, { config: { ...(row.config as object), publishedAt: jetzt, monitors: [monitor] } });
  const { url, anonKey } = getLocalServiceRoleClient();
  const res = await fetch(`${url}/rest/v1/rpc/make_tournament_public`, {
    method: 'POST',
    headers: { apikey: anonKey, Authorization: `Bearer ${getStoredAccessToken('owner')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tournament_id: cup.id }),
  });
  expect(res.ok, `make_tournament_public: ${res.status}`).toBe(true);
  const code = `W${randomUUID().replace(/[^2-9a-f]/g, '').slice(0, 5).toUpperCase()}`;
  await svc('PATCH', `/rest/v1/tournaments?id=eq.${cup.id}`, { share_code: code });
  return { code, monitorId };
}

/** Korrektur eines beendeten Spiels durch die Turnierleitung: `sieger` gewinnt 2:1. */
export async function korrigieren(cup: Cup, matchId: string, sieger: string): Promise<void> {
  const match = await spiel(cup, matchId);
  const heim = match.team_a_id === cup.teamId(sieger);
  // Die Korrektur nennt den Stand, auf dem sie beruht: das letzte Tor (sonst STALE_BASE).
  const tore = (await fetchEngineRows(matchId)).filter((row) => row.type === 'GOAL');
  await eintragen(matchId, 'CORRECTION', {
    section: null, clockMs: null, payload: {
      scores: { [match.team_a_id ?? '']: heim ? 2 : 1, [match.team_b_id ?? '']: heim ? 1 : 2 },
      reason: 'Schreibfehler', basedOn: tore.at(-1)?.id ?? null,
    },
  });
}
