/**
 * Arbeitsplatz, erste sichtbare Scheibe, PR-C (Feld-Umschalter und übrige Zustände): @AB-034, @AB-035, @AB-036, @AB-045 Rest, @AB-046 Zeile 1, @AB-048 Zeilen 1, 2 und 4.
 * Gemessen an der echten Seite `/#/tournament/<id>/turniertag` (lokaler Stand, Saaten `arbeitsplatz-*`, keine Produktion). Nur Profil `desktop` (setzt das Fenster selbst).
 * @AB-034 Zeile 1 läuft mit der Saat `nikolaus-laeuft` (ein Feld, ohne Engine-Daten, die Mitte zeigt „wird noch vorbereitet“); die Zeile betrifft nur den Umschalter. Nicht auf dieser Ebene: @AB-048 Zeile 3 (wartende Einträge brauchen eine Übertragungsstrecke), @AB-062 (E2E nicht
 * verlangt, Plan 7; Ebene „App“ über den echten Lader in `ArbeitsplatzScreen.laden.app.ab062.test.tsx`).
 */
import { test, expect, type Page } from '@playwright/test';
import { neuLaden } from './helpers/neuLaden';
// @ts-expect-error – .mjs ohne Typen; derselbe Lader wie bei `npm run visual:metrics --saat`
import { installiereSaat, leseSaat } from '../../scripts/visual-metrics/saat/lader.mjs';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'setzt das Fenster selbst');
});

const FELD_GEMERKT = (turnier: string): string => `hallenfussball:arbeitsplatz:feld:${turnier}`;

async function oeffne(page: Page, saat: string, feld: number | null, breite = 1440, hoehe = 900): Promise<void> {
  await page.setViewportSize({ width: breite, height: hoehe });
  await installiereSaat(page.context(), leseSaat(saat));
  await page.goto(`/#/tournament/${saat}/turniertag${feld === null ? '' : `?f=${String(feld)}`}`);
  await expect(page.getByTestId('arbeitsplatz-rahmen')).toBeVisible();
}

test.describe('@AB-034 Der Feld-Umschalter erscheint nur bei zwei oder mehr Feldern und nennt je Feld den Stand [E2E]', () => {
  test('@AB-034 Zeile 1 [E2E] das Turnier hat ein Feld: oben steht kein Umschalter', async ({ page }) => {
    await oeffne(page, 'nikolaus-laeuft', 1);
    // Die Saat trägt keine Engine-Daten: die Mitte sagt „Das Spiel wird noch vorbereitet“; geprüft wird nur, dass bei einem Feld kein Umschalter steht
    await expect(page.getByText('Das Spiel wird noch vorbereitet.').or(page.getByTestId('scoreboard'))).toBeVisible();
    await expect(page.getByTestId('arbeitsplatz-felder')).toHaveCount(0);
    await expect(page.getByTestId('arbeitsplatz-feldwahl')).toHaveCount(0);
  });

  test('@AB-034 Zeile 2 [E2E] auf Feld 1 läuft ein Spiel mit 1 : 0 und etwa 4 Minuten Restzeit, auf Feld 2 steht das nächste bereit: „Feld 1“ mit Stand und Restzeit, „Feld 2“ mit „zwischen den Spielen“', async ({ page }) => {
    await oeffne(page, 'arbeitsplatz-feld2-zwischen-spielen', 1);
    await expect(page.getByTestId('arbeitsplatz-felder-1')).toContainText(/Feld 1\s*1 : 0 · [34]:\d\d/);
    await expect(page.getByTestId('arbeitsplatz-felder-2')).toContainText('Feld 2');
    await expect(page.getByTestId('arbeitsplatz-felder-2')).toContainText('zwischen den Spielen');
  });

  test('@AB-034 Zeile 3 [E2E] auf beiden Feldern läuft ein Spiel: jede Taste zeigt Stand und Restzeit ihres Felds, die aktuelle ist markiert', async ({ page }) => {
    await oeffne(page, 'arbeitsplatz-zwei-felder', 2);
    await expect(page.getByTestId('arbeitsplatz-felder-1')).toContainText(/2 : 1 · [45]:\d\d/);
    await expect(page.getByTestId('arbeitsplatz-felder-2')).toContainText(/1 : 0 · [78]:\d\d/);
    await expect(page.getByTestId('arbeitsplatz-felder-2')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('arbeitsplatz-felder-1')).toHaveAttribute('aria-pressed', 'false');
  });

  test('Zusatz (ohne Kennung) [E2E] zu @AB-034: Tippfläche mindestens 44 Bildpunkte, Umschalter und Tafel liegen untereinander, der Umschalter steht über der Mitte', async ({ page }) => {
    await oeffne(page, 'arbeitsplatz-zwei-felder', 1);
    const knopf = await page.getByTestId('arbeitsplatz-felder-1').boundingBox();
    const tafel = await page.getByTestId('scoreboard').boundingBox();
    expect(knopf?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect((knopf?.y ?? 0) + (knopf?.height ?? 0)).toBeLessThanOrEqual(tafel?.y ?? 0);
  });
});

test.describe('@AB-035 Das gezeigte Feld steht in der Adresse und gilt nur für dieses Gerät [E2E]', () => {
  test('@AB-035 [E2E] Olli wählt „Feld 2“: die Adresse nennt es ohne neuen Verlaufseintrag, nach dem Neuladen steht wieder Feld 2, Marias Gerät zeigt weiter Feld 1, und nichts wird auf einen Server geschrieben', async ({ page, browser }) => {
    const schreibend: string[] = [];
    page.on('request', (r) => { if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method()) && !r.url().startsWith('http://localhost')) { schreibend.push(`${r.method()} ${r.url()}`); } });
    await oeffne(page, 'arbeitsplatz-zwei-felder', 1);
    await expect(page.getByTestId('scoreboard-box-links')).toHaveText('2');
    const verlauf = await page.evaluate(() => history.length);

    await page.getByTestId('arbeitsplatz-felder-2').click();
    await expect(page.getByTestId('arbeitsplatz-felder-2')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('scoreboard-box-links')).toHaveText('1');
    expect(page.url()).toContain('f=2');
    expect(await page.evaluate(() => history.length)).toBe(verlauf);

    await neuLaden(page);
    await expect(page.getByTestId('arbeitsplatz-felder-2')).toHaveAttribute('aria-pressed', 'true');
    expect(page.url()).toContain('f=2');

    // Marias Laptop: eigenes Gerät, eigene Adresse
    const maria = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const marias = await maria.newPage();
    await installiereSaat(maria, leseSaat('arbeitsplatz-zwei-felder'));
    await marias.goto('/#/tournament/arbeitsplatz-zwei-felder/turniertag?f=1');
    await expect(marias.getByTestId('arbeitsplatz-felder-1')).toHaveAttribute('aria-pressed', 'true');
    await expect(marias.getByTestId('arbeitsplatz-felder-2')).toHaveAttribute('aria-pressed', 'false');
    await maria.close();
    expect(schreibend).toEqual([]);
  });
});

test.describe('@AB-036 Beim Öffnen zeigt der Arbeitsplatz das Feld, das Olli am wahrscheinlichsten meint [E2E]', () => {
  test('@AB-036 Zeile 1 [E2E] die Adresse nennt Feld 2: Feld 2', async ({ page }) => {
    await oeffne(page, 'arbeitsplatz-zwei-felder', 2);
    await expect(page.getByTestId('arbeitsplatz-felder-2')).toHaveAttribute('aria-pressed', 'true');
  });

  test('@AB-036 Zeile 2 [E2E] die Adresse nennt kein Feld, auf Feld 2 läuft ein Spiel, auf Feld 1 keins: Feld 2, und die Adresse nennt es danach', async ({ page }) => {
    await oeffne(page, 'arbeitsplatz-feld1-zwischen-spielen', null);
    await expect(page.getByTestId('arbeitsplatz-felder-2')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => page.url()).toContain('f=2');
  });

  test('@AB-036 Zeile 3 [E2E] die Adresse nennt kein Feld, auf beiden läuft ein Spiel, Olli hat zuletzt Feld 2 gesehen: Feld 2', async ({ page }) => {
    await page.addInitScript(([schluessel]) => { localStorage.setItem(schluessel, '2'); }, [FELD_GEMERKT('arbeitsplatz-zwei-felder')]);
    await oeffne(page, 'arbeitsplatz-zwei-felder', null);
    await expect(page.getByTestId('arbeitsplatz-felder-2')).toHaveAttribute('aria-pressed', 'true');
  });

  test('@AB-036 Zeile 4 [E2E] die Adresse nennt kein Feld, auf keinem läuft ein Spiel: Feld 1', async ({ page }) => {
    await oeffne(page, 'arbeitsplatz-kein-spiel-laeuft', null);
    await expect(page.getByTestId('arbeitsplatz-felder-1')).toHaveAttribute('aria-pressed', 'true');
  });
});

test('@AB-045 Rest [E2E] ein Feld ohne laufendes Spiel zeigt im Umschalter „zwischen den Spielen“, nie „0 : 0“ oder „00:00“', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-feld2-zwischen-spielen', 1);
  await expect(page.getByTestId('arbeitsplatz-felder-2')).toContainText('zwischen den Spielen');
  expect(await page.getByTestId('arbeitsplatz-felder').innerText()).not.toMatch(/0\s*:\s*0|00:00/);
});

test.describe('@AB-046 / @AB-048 Das Zeichen der Verbindung [E2E]', () => {
  test('@AB-046 Zeile 1 [E2E] das Gerät kennt das Turnier: der Stand vom Gerät steht da, mit dem Zeichen „gespeichert“', async ({ page }) => {
    await oeffne(page, 'arbeitsplatz-zwei-felder', 1);
    await expect(page.getByTestId('scoreboard')).toBeVisible();
    await expect(page.getByTestId('arbeitsplatz-verbindung')).toContainText('gespeichert');
  });

  test('@AB-048 Zeile 1 [E2E] das Netz ist da, alles übertragen: „gespeichert“', async ({ page }) => {
    await oeffne(page, 'arbeitsplatz-zwei-felder', 1);
    await expect(page.getByTestId('arbeitsplatz-verbindung')).toHaveAttribute('data-status', 'online');
  });

  test('@AB-048 Zeile 2 und 4 [E2E] das Netz fällt aus: „Keine Verbindung – wird nachgereicht“ und der Stand bleibt; kommt es zurück: wieder „gespeichert“', async ({ page, context }) => {
    await oeffne(page, 'arbeitsplatz-zwei-felder', 1);
    await expect(page.getByTestId('arbeitsplatz-verbindung')).toContainText('gespeichert');
    await context.setOffline(true);
    await expect(page.getByTestId('arbeitsplatz-verbindung')).toContainText('Keine Verbindung – wird nachgereicht');
    await expect(page.getByTestId('scoreboard-box-links')).toHaveText('2');
    await context.setOffline(false);
    await expect(page.getByTestId('arbeitsplatz-verbindung')).toContainText('gespeichert');
  });
});
