/**
 * Vorsorge-Test @ZM-180 für die erste Scheibe des Arbeitsplatzes (Plan „Arbeitsplatz – erste sichtbare Scheibe“, PR-A; Szenarien @AB-071 Zeile 2, @AB-046):
 * Die Seite `/#/tournament/<id>/turniertag` berührt keinen Übertragungsweg zu Monitor oder Zuschauer. Das einzige Spiel des offenen Turniers (Seed
 * `finishedCup('ARBEITSPLATZENDE')`) ist am Server beendet, 1:1; der Abpfiff lag 20 s vor dem Seed-Lauf, beim Test sind die 30 s Endstand längst um.
 * @AB-071 Zeile 2: „Kein Spiel mehr“ mit dem Weg zum Abschluss; die Tafel erscheint nie, auch nicht kurz vor dem Nachholen. Zugleich die Netzprobe
 * (die Seite schreibt nichts). Läuft in der CI auf `cloud-desktop`; lokal nur bauen und `--list`.
 */
import path from 'node:path';
import { test, expect, AUTH_DIR } from './fixtures';
import { engineCupTarget, expectSeededEngineMatch, fetchEngineRows } from './engineHelpers';
import { fetchMatchRow } from './helpers';
import { engineCupIds } from './testData';

test.describe('@ZM-180 Vorsorge: Arbeitsplatz zeigt ein auf dem Server beendetes Spiel als beendet', () => {
  test.describe.configure({ timeout: 60_000 });

  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(async ({}, testInfo) => {
    test.skip(!testInfo.project.name.includes('desktop'), 'Laptop-Aufbau erst ab 1024 px (Ü-1, @AB-064)');
  });

  test('@AB-071 Zeile 2 [E2E-Cloud] frisches Gerät der Leitung, Turnier offen, einziges Spiel am Server beendet 1:1: „Kein Spiel mehr“ mit dem Weg zum Abschluss, die Tafel erscheint nie (Vorsorge @ZM-180); Server unverändert', async ({ browser }) => {
    const ids = engineCupIds('ARBEITSPLATZENDE');
    const seededRows = await expectSeededEngineMatch(engineCupTarget('ARBEITSPLATZENDE'));
    const vorher = await fetchMatchRow(ids.matchId);

    const context = await browser.newContext({ storageState: path.join(AUTH_DIR, 'owner.json') });
    try {
      // Jeder Text der Tafel (Live, vor Anpfiff, überfällig …) wird gesammelt; er muss leer bleiben
      await context.addInitScript(() => {
        const texte: string[] = [];
        (window as unknown as { __tafelTexte: string[] }).__tafelTexte = texte;
        const pruefe = () => { document.querySelectorAll('[data-testid="scoreboard-state"]').forEach((e) => texte.push(e.textContent ?? '')); };
        new MutationObserver(pruefe).observe(document, { childList: true, subtree: true, characterData: true });
      });
      const page = await context.newPage();
      await page.goto(`/#/tournament/${ids.tournamentId}/turniertag?f=1`);
      await expect(page.locator('[data-testid="arbeitsplatz-rahmen"]')).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('[data-testid="arbeitsplatz-leer-kein-spiel-mehr"]')).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('[data-testid="arbeitsplatz-zum-abschluss"]')).toBeVisible();
      await page.waitForTimeout(3_000);
      expect(await page.evaluate(() => (window as unknown as { __tafelTexte: string[] }).__tafelTexte)).toEqual([]);
      await expect(page.locator('[data-testid="scoreboard-state"]')).toHaveCount(0);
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
