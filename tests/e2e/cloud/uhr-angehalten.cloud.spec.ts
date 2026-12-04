/**
 * tests/e2e/cloud/uhr-angehalten.cloud.spec.ts -- Angehaltene Uhr auf zwei Geräten gegen den lokalen Stack (PR-06, @AP-020).
 *
 * Szenario @AP-020: Olli hat die Uhr von Spiel 11 vor 23 Sekunden angehalten, Tom sieht auf seinem Handy dasselbe Spiel; er sieht denselben
 * Rahmen und „angehalten seit 0:23“ mit höchstens einer Sekunde Abweichung, und die Zeit wird aus dem Zeitpunkt des Anhaltens gerechnet,
 * nicht ab dem Neuladen.
 *
 * Aufbau: Cup UHRSTEHT (`engineCups.ts`): der Seed hat das PAUSE-Ereignis 23 Sekunden vor dem Seed-Zeitpunkt gesetzt. Wie viel Zeit seitdem
 * vergangen ist, hängt vom Lauf ab; deshalb gilt: mindestens 0:23, beide Geräte höchstens eine Sekunde auseinander (gelesen im selben
 * Augenblick), und nach dem Neuladen des zweiten Geräts bleibt die Zeit, sie beginnt nicht bei 0:00. Der Test schreibt nichts.
 * Zweites Gerät: Helfer (Handy 390 px); ein Neuaufbau des Cups ist nur nötig, wenn der Seed zu alt wird (`npm run test:env:seed`).
 */
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { neuLaden } from '../helpers/neuLaden';
import { engineCupTarget, expectSeededEngineMatch, openCockpit } from './engineHelpers';
import { engineCupIds } from './testData';

const LABEL = '[data-testid="scoreboard-clock-label"]';
const RAHMEN = '[data-testid="scoreboard-rahmen"]';
const SEIT = /angehalten seit (\d+):(\d{2})/;

/** Sekunden aus „angehalten seit m:ss“; `null`, solange der Text nicht steht. */
async function seitSekunden(page: Page): Promise<number | null> {
  const treffer = SEIT.exec((await page.locator(LABEL).textContent()) ?? '');
  return treffer ? Number(treffer[1]) * 60 + Number(treffer[2]) : null;
}

test.describe('@AP-020 Angehaltene Uhr auf dem zweiten Gerät', () => {
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(async ({}, testInfo) => {
    test.skip(!testInfo.project.name.includes('desktop'), 'Engine-Cups nur auf cloud-desktop (kein gleichzeitiger Mobil-Lauf auf demselben Cup).');
  });

  test('@AP-020 Olli und Tom sehen denselben Rahmen und „angehalten seit …“ (höchstens 1 s Abweichung), auch nach dem Neuladen', async ({ asRole }) => {
    const ids = engineCupIds('UHRSTEHT');
    await expectSeededEngineMatch(engineCupTarget('UHRSTEHT'));
    const olli = await asRole('owner');
    const tom = await asRole('helper');
    await tom.setViewportSize({ width: 390, height: 844 });
    await openCockpit(olli, ids.tournamentId, ids.matchId);
    await openCockpit(tom, ids.tournamentId, ids.matchId);

    for (const seite of [olli, tom]) {
      await expect(seite.locator(RAHMEN)).toHaveAttribute('data-angehalten', 'true', { timeout: 15000 });
      await expect(seite.locator(LABEL)).toHaveText(SEIT, { timeout: 15000 });
    }
    const [beiOlli, beiTom] = [await seitSekunden(olli), await seitSekunden(tom)];
    expect(beiOlli).not.toBeNull();
    expect(beiTom).not.toBeNull();
    expect(beiOlli ?? 0).toBeGreaterThanOrEqual(23);
    expect(Math.abs((beiOlli ?? 0) - (beiTom ?? 0))).toBeLessThanOrEqual(1);

    // gerechnet aus dem Zeitpunkt des Anhaltens, nicht ab dem Neuladen: nach dem Neuladen steht nicht 0:00
    await neuLaden(tom);
    await expect(tom.locator(LABEL)).toHaveText(SEIT, { timeout: 15000 });
    const nachNeuladen = await seitSekunden(tom);
    expect(nachNeuladen ?? 0).toBeGreaterThanOrEqual(23);
    expect(Math.abs((nachNeuladen ?? 0) - ((await seitSekunden(olli)) ?? 0))).toBeLessThanOrEqual(1);
    await expect(tom.locator(RAHMEN)).toHaveAttribute('data-angehalten', 'true');
  });
});
