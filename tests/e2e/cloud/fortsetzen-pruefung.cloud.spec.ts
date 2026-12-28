/**
 * tests/e2e/cloud/fortsetzen-pruefung.cloud.spec.ts — @SL-147 Schlusszeilen (Regel 28.12.2026) gegen den lokalen Supabase-Stack: der Abpfiff ist bei der
 * Datenbank, „Spiel fortsetzen“ wird ohne Netz getippt, das Gerät zeigt „Wartet auf Prüfung“ bei stehender Uhr; mit Netz nimmt die Datenbank an und
 * das Spiel läuft mit dem Uhrstand weiter, der beim Warten dastand (die Wartezeit zählt nicht). Spätere Antworten (Klärung, Ablehnung) prüfen die Vitest-Tests mit dem Gerätespeicher.
 */
import { test, expect } from './fixtures';
import { engineCupTarget, expectEngineMatchRunningUi, expectOutboxSettled, expectSeededEngineMatch, fetchEngineRows, newRoleContext, openCockpit } from './engineHelpers';
import { abpfiffHalten } from '../helpers/abpfiff';
import { engineCupIds } from './testData';

test.describe('@SL-147 „Spiel fortsetzen“ ohne Netz wartet auf die Datenbank', () => {
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(async ({}, testInfo) => {
    test.skip(!testInfo.project.name.includes('desktop'), 'Engine-Cups nur auf cloud-desktop (kein gleichzeitiger Mobil-Lauf auf demselben Cup).');
  });

  test('@SL-147 Abpfiff bestätigt, Netz weg, „Spiel fortsetzen“: „Wartet auf Prüfung“; mit Netz läuft das Spiel', async ({ browser }) => {
    test.setTimeout(120_000);
    const ids = engineCupIds('FORTSETZENPRUEF');
    const basisZeilen = await expectSeededEngineMatch(engineCupTarget('FORTSETZENPRUEF'));
    const tom = await newRoleContext(browser, 'helper');
    try {
      await openCockpit(tom.page, ids.tournamentId, ids.matchId);
      await expectEngineMatchRunningUi(tom.page);
      const zustand = tom.page.getByTestId('scoreboard-state');

      // Gegeben Spiel ist von Hand abgepfiffen und der Abpfiff bei der Datenbank
      await abpfiffHalten(tom.page);
      await expect(zustand).toContainText('Ende');
      await expectOutboxSettled(tom.page);
      await expect.poll(async () => (await fetchEngineRows(ids.matchId)).length, { timeout: 10_000 }).toBe(basisZeilen + 1);

      // Wenn Tom ohne Netz „Spiel fortsetzen“ tippt
      await tom.context.setOffline(true);
      await tom.page.getByTestId('match-continue-button').click();
      await tom.page.getByTestId('resume-apply').click();

      // Dann wartet das Gerät sichtbar, die Uhr steht, und es ist kein Tor möglich
      const zeile = tom.page.getByTestId('fortsetzen-pruefung');
      await expect(zeile).toContainText('Wartet auf Prüfung');
      await expect(zeile).toContainText('Kein Netz');
      await expect(zustand).toContainText('Ende');
      await expect(tom.page.getByTestId('goal-button-home')).toHaveCount(0);
      await tom.page.setViewportSize({ width: 390, height: 844 });
      await expect(zeile).toBeInViewport();
      await tom.page.setViewportSize({ width: 1440, height: 900 });
      expect((await fetchEngineRows(ids.matchId)).length).toBe(basisZeilen + 1);

      // Und mit Netz (innerhalb von 2 Minuten) läuft das Spiel weiter. Vorher vergehen 15 s: zählten sie mit, wäre die Restzeit um sie kürzer.
      await tom.page.waitForTimeout(15_000);
      await tom.context.setOffline(false);
      await expect(zustand).toHaveText('Live', { timeout: 30_000 });
      await expect(zeile).toHaveCount(0);
      const zeilen = await fetchEngineRows(ids.matchId);
      expect(zeilen).toHaveLength(basisZeilen + 3);
      expect(zeilen.slice(-3).map((z) => z.type)).toEqual(['MATCH_END', 'REOPEN', 'CLOCK_ADJUST']);
      const [ende, , korrektur] = zeilen.slice(-3);
      expect(korrektur.payload).toEqual({ reason: 'continueWait' });
      expect(korrektur.clock_ms).toBe(ende.clock_ms);
      // Uhrstand am Gerät: Restzeit = Abschnitt minus Stand beim Abpfiff, höchstens um die Zeit seit der Annahme kleiner
      const regeln = zeilen.find((z) => z.type === 'MATCH_START')?.payload.rules as { sectionSeconds: number };
      const erwartet = regeln.sectionSeconds - Math.floor((ende.clock_ms ?? 0) / 1000);
      const [min, sek] = (await tom.page.getByTestId('scoreboard-clock-rest').innerText()).split(':').map(Number);
      expect(min * 60 + sek).toBeLessThanOrEqual(erwartet);
      expect(min * 60 + sek).toBeGreaterThan(erwartet - 10);
    } finally {
      await tom.context.close();
    }
  });
});
