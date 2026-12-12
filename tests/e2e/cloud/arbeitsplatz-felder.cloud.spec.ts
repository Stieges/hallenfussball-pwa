/**
 * @AB-066 letzte Zeile (Plan „Arbeitsplatz – erste sichtbare Scheibe“, PR-C): „Und zählt ein zweites Gerät ein Tor, zeigt dieses Gerät nach dem Nachholen
 * den neuen Stand“. Cup „Arbeitsplatz Felder“ (`arbeitsplatzFelderCup.ts`): zwei Felder, auf beiden läuft ein Spiel mit 1 : 0. Gerät A hat den Arbeitsplatz auf
 * Feld 1 offen; Gerät B (ein Eintrag über den Server, wie ein zweites Gerät) zählt ein Tor auf Feld 2. Nach dem Nachholen zeigt der Umschalter bei Feld 2 den neuen
 * Stand, und nach dem Wechsel auf Feld 2 zeigt die Tafel denselben Stand. Die Seite schreibt nichts (nur ansehen). Läuft in der CI auf `cloud-desktop`; lokal nur
 * mit eigenem Wegwerf-Stack (`scripts/require-local-stack.sh`).
 */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { test, expect, AUTH_DIR } from './fixtures';
import { appendAsRole, type AppendAsRoleEvent } from './engineHelpers';
import { serviceRest } from './restAsRole';
import { E2E_ARBEITSPLATZ_FELDER_CUP_ID } from './arbeitsplatzFelderCup';

interface SpielZeile { id: string; team_a_id: string | null; score_a: number | null; score_b: number | null }

async function spielAufFeld(feld: number): Promise<SpielZeile> {
  const zeilen = (await serviceRest('GET', `matches?tournament_id=eq.${E2E_ARBEITSPLATZ_FELDER_CUP_ID}&field=eq.${String(feld)}&match_status=eq.running&select=id,team_a_id,score_a,score_b`)).json as SpielZeile[];
  expect(zeilen, `auf Feld ${String(feld)} läuft genau ein Spiel`).toHaveLength(1);
  return zeilen[0];
}

test.describe('@AB-066 Ein zweites Gerät zählt ein Tor, dieses Gerät zeigt nach dem Nachholen den neuen Stand', () => {
  test.describe.configure({ timeout: 90_000 });

  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(async ({}, testInfo) => {
    test.skip(!testInfo.project.name.includes('desktop'), 'Laptop-Aufbau erst ab 1024 px (Ü-1, @AB-064)');
  });

  test('@AB-066 letzte Zeile [E2E-Cloud] zwei Felder, beide 1 : 0; Gerät B zählt auf Feld 2 ein Tor: der Umschalter von Gerät A zeigt bei Feld 2 den Stand plus ein Tor (aus der Datenbank gelesen, wiederholungsfest), nach dem Wechsel zeigt die Tafel dasselbe', async ({ browser }) => {
    // Stand vor dem Tor aus der Datenbank: eine Wiederholung der CI (retries) findet den Cup schon mit einem Tor mehr vor (K-4)
    const feld1 = await spielAufFeld(1);
    const feld2 = await spielAufFeld(2);
    expect(feld2.team_a_id).not.toBeNull();
    const stand = (z: SpielZeile, extraHeim = 0): string => `${String((z.score_a ?? 0) + extraHeim)} : ${String(z.score_b ?? 0)}`;
    const context = await browser.newContext({ storageState: path.join(AUTH_DIR, 'owner.json') });
    try {
      const page = await context.newPage();
      await page.goto(`/#/tournament/${E2E_ARBEITSPLATZ_FELDER_CUP_ID}/turniertag?f=1`);
      await expect(page.getByTestId('arbeitsplatz-rahmen')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('arbeitsplatz-felder-1')).toContainText(stand(feld1), { timeout: 20_000 });
      await expect(page.getByTestId('arbeitsplatz-felder-2')).toContainText(stand(feld2));

      // Gerät B: ein Tor Heim auf Feld 2, nach dem Tor von vor 30 s
      const tor: AppendAsRoleEvent = { id: randomUUID(), type: 'GOAL', at: Date.now(), section: 1, clockMs: 90_000, teamId: feld2.team_a_id, targetId: null, payload: {} };
      const antwort = await appendAsRole('owner', feld2.id, [tor], { feldFreigeben: true });
      expect(antwort.results[0].status).toBe('accepted');

      await expect(page.getByTestId('arbeitsplatz-felder-2')).toContainText(stand(feld2, 1), { timeout: 20_000 });
      await expect(page.getByTestId('arbeitsplatz-felder-1')).toContainText(stand(feld1));

      await page.getByTestId('arbeitsplatz-felder-2').click();
      await expect(page).toHaveURL(/f=2/);
      await expect(page.getByTestId('scoreboard-box-links')).toHaveText(String((feld2.score_a ?? 0) + 1), { timeout: 10_000 });
    } finally {
      await context.close();
    }
  });
});
