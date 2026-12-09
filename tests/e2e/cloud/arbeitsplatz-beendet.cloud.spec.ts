/**
 * Vorsorge-Test @ZM-180 für die erste Scheibe des Arbeitsplatzes (Plan „Arbeitsplatz – erste sichtbare Scheibe“, PR-A; Szenarien @AB-001, @AB-046, @AB-066):
 * Die Seite `/#/tournament/<id>/turniertag` berührt keinen Übertragungsweg zu Monitor oder Zuschauer. Trotzdem gilt der Satz „beendet bleibt beendet“ über die ECHTE
 * Server-Antwort: ein auf dem Server beendetes Spiel (Seed `finishedCup('ARBEITSPLATZENDE')`, 1:1, Abpfiff vor 20 s) erscheint nach dem Nachholen
 * (`catchUp` des frisch geöffneten Geräts) als „Ende“ mit dem Stand 1:1, nie als „Live“. Zugleich die Netzprobe in der Cloud: die Seite schreibt nichts
 * (keine neue Engine-Zeile, Spielzeile unverändert). Läuft in der CI auf `cloud-desktop`; lokal nur bauen und `--list`.
 */
import path from 'node:path';
import { test, expect, AUTH_DIR } from './fixtures';
import { engineCupTarget, expectSeededEngineMatch, fetchEngineRows } from './engineHelpers';
import { fetchMatchRow } from './helpers';
import { engineCupIds } from './testData';

test.describe('@ZM-180 Vorsorge: Arbeitsplatz zeigt ein auf dem Server beendetes Spiel als beendet', () => {
  test.describe.configure({ timeout: 60_000 });

  test('frisches Gerät der Leitung, Spiel am Server beendet 1:1: Tafel zeigt „Ende“ und 1:1, nie „Live“; Server unverändert', async ({ browser }) => {
    const ids = engineCupIds('ARBEITSPLATZENDE');
    const seededRows = await expectSeededEngineMatch(engineCupTarget('ARBEITSPLATZENDE'));
    const vorher = await fetchMatchRow(ids.matchId);

    const context = await browser.newContext({ storageState: path.join(AUTH_DIR, 'owner.json') });
    try {
      const page = await context.newPage();
      await page.goto(`/#/tournament/${ids.tournamentId}/turniertag?f=1`);
      await expect(page.locator('[data-testid="arbeitsplatz-rahmen"]')).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('[data-testid="scoreboard-state"]')).toHaveText('Ende', { timeout: 20_000 });
      await expect(page.locator('[data-testid="scoreboard-state"]')).not.toHaveText('Live');
      await expect(page.locator('[data-testid="scoreboard-box-links"]')).toHaveText('1');
      await expect(page.locator('[data-testid="scoreboard-box-rechts"]')).toHaveText('1');
      // Nur ansehen: keine Eintragstaste in der Mitte außer der Taste zur heutigen Ansicht
      await expect(page.locator('[data-testid="match-start-button"], [data-testid="match-pause-button"], [data-testid="match-undo-button"]')).toHaveCount(0);

      // Netzprobe: die Seite hat nichts geschrieben
      await page.waitForTimeout(3_000);
      expect((await fetchEngineRows(ids.matchId)).length).toBe(seededRows);
      expect(await fetchMatchRow(ids.matchId)).toEqual(vorher);
    } finally {
      await context.close();
    }
  });
});
