/**
 * tests/e2e/cloud/zeitenKopie.ts — gemeinsame Bausteine der Zeitverschiebungs-Tests gegen den echten Server
 * (`zeiten-verschieben.cloud.spec.ts`, `zeiten-abbruch-mittendrin.cloud.spec.ts`): Kopie des Turniertag-Cups mit neuen Ids,
 * Datenbankzeilen der Spiele, Zeitrechnung und die Zeile eines Spiels auf der Zuschauer-Seite.
 * Nur lokaler Stack (Service-Rolle sperrt gegen Produktion).
 */
import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { deleteCup, svc } from './coadminEinsatz';
import { E2E_TURNIERTAG_CUP_ID } from './testData';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const CODE_ZEICHEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface Zeile { id: string; scheduled_start: string | null; original_start: string | null; match_number: number | null; field: number | null }

function morgen(): string {
  const d = new Date(Date.now() + 24 * 3600 * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function shareCode(): string {
  return Array.from({ length: 6 }, () => CODE_ZEICHEN[Math.floor(Math.random() * CODE_ZEICHEN.length)]).join('');
}

/** „hh:mm:ss“ ± Minuten als „hh:mm:ss“ (innerhalb eines Tages). */
export function plus(zeit: string, minuten: number): string {
  const [h, m] = zeit.split(':').map(Number);
  const t = h * 60 + m + minuten;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}:00`;
}

/** Kopie des Turniertag-Cups: alle Spiele geplant, nie verschoben, öffentlich mit eigenem Code. */
export async function kopie(label: string): Promise<{ id: string; code: string }> {
  const [source] = await svc('GET', `/rest/v1/tournaments?id=eq.${E2E_TURNIERTAG_CUP_ID}`);
  if (!source) { throw new Error('Turniertag-Cup fehlt -- npm run test:env:seed.'); }
  const teams = await svc('GET', `/rest/v1/teams?tournament_id=eq.${E2E_TURNIERTAG_CUP_ID}`);
  const matches = await svc('GET', `/rest/v1/matches?tournament_id=eq.${E2E_TURNIERTAG_CUP_ID}`);
  const ids = new Set([String(source.id), ...teams.map((r) => String(r.id)), ...matches.map((r) => String(r.id))].map((i) => i.toLowerCase()));
  const neu = new Map([...ids].map((id) => [id, randomUUID()]));
  const remap = <T,>(rows: T): T => JSON.parse(JSON.stringify(rows).replace(UUID, (hit) => neu.get(hit.toLowerCase()) ?? hit)) as T;
  const { change_revision: _drop, ...row } = remap(source);
  const id = String(row.id);
  const code = shareCode();
  await svc('POST', '/rest/v1/tournaments', [{
    ...row, title: `Zeiten ${label} ${randomUUID().slice(0, 6)}`, date: morgen(), is_public: true, share_code: code,
    share_code_created_at: new Date().toISOString(), version: 1, deleted_at: null,
  }]);
  try {
    await svc('POST', '/rest/v1/teams', remap(teams));
    await svc('POST', '/rest/v1/matches', remap(matches).map((m) => ({
      ...m, match_status: 'scheduled', score_a: null, score_b: null, live_state: null, original_start: null, actual_start: null,
    })));
  } catch (error) {
    await deleteCup(id);
    throw error;
  }
  return { id, code };
}

export async function zeilen(tournamentId: string): Promise<Zeile[]> {
  return (await svc('GET', `/rest/v1/matches?tournament_id=eq.${tournamentId}&select=id,scheduled_start,original_start,match_number,field&order=match_number`)) as unknown as Zeile[];
}

/** Zeitzelle eines Spiels auf der Zuschauer-Seite: groß die Uhrzeit, klein ggf. „(war …)“ (Testkennung je Spiel). */
export async function zuschauerZeile(page: Page, matchNumber: number) {
  const zeile = page.locator(`[aria-label^="Spiel ${matchNumber}:"]`).filter({ visible: true }).first();
  await zeile.scrollIntoViewIfNeeded();
  return zeile;
}
