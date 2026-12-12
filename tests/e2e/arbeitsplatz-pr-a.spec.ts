/**
 * Arbeitsplatz, erste sichtbare Scheibe (PR-A, nur ansehen; PR-B: Seitenleisten einklappen, „Vollbild“): @AB-001, @AB-004, @AB-030, @AB-039, @AB-040, @AB-051, @AB-064, @AB-066, @AB-069, @AB-070; PR-B: @AB-002 Zeilen 5 und 6, @AB-010, @AB-012, @AB-013, @AB-031.
 * Gemessen an der echten Seite `/#/tournament/<id>/turniertag` (lokaler Stand, Saaten `arbeitsplatz-*`, keine Produktion). Nur Profil `desktop` (setzt das Fenster selbst).
 */
import { test, expect } from '@playwright/test';
import { neuLaden } from './helpers/neuLaden';
import { ladenAnhalten } from './helpers/ladenAnhalten';
// @ts-expect-error – .mjs ohne Typen; derselbe Lader wie bei `npm run visual:metrics --saat`
import { installiereSaat, leseSaat } from '../../scripts/visual-metrics/saat/lader.mjs';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'setzt das Fenster selbst');
});

async function oeffne(page: import('@playwright/test').Page, saat: string, feld: number, breite: number, hoehe: number): Promise<void> {
  await page.setViewportSize({ width: breite, height: hoehe });
  await installiereSaat(page.context(), leseSaat(saat));
  await page.goto(`/#/tournament/${saat}/turniertag?f=${String(feld)}`);
}

test('Zusatz (ohne Kennung) [E2E] zu @AB-001: Laptop 1280 × 720, links die Phasenleiste, in der Mitte die Tafel von Feld 1', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  await expect(page.getByTestId('phasenleiste')).toBeVisible();
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  const leiste = await page.getByTestId('phasenleiste').boundingBox();
  const tafel = await page.getByTestId('scoreboard').boundingBox();
  expect((leiste?.x ?? 0) + (leiste?.width ?? 0)).toBeLessThanOrEqual(tafel?.x ?? 0);
});

test('@AB-004 Zeile 2 [E2E] Phase „Turniertag“: „Spiel leiten“ ist die aktuelle Ansicht, alle sechs Punkte stehen da', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  await expect(page.getByTestId('phase-punkt-turniertag-spielLeiten')).toHaveAttribute('aria-current', 'page');
  for (const punkt of ['spielLeiten', 'spielplanBearbeiten', 'helfer', 'bildschirme', 'hallenton', 'farbenLeibchen']) {
    await expect(page.getByTestId(`phase-punkt-turniertag-${punkt}`)).toBeVisible();
  }
});

test('@AB-030 Zeile 1 [E2E] Phase „Turniertag“: die Adresse nennt das Feld, die Auswahl steht darin', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  expect(page.url()).toContain('/turniertag');
  expect(page.url()).toContain('f=1');
});

test('@AB-030 Zeile 5 [E2E] das Feld 2: nach dem Neuladen steht wieder Feld 2 (Adresse und Stand des zweiten Felds, 1 : 0)', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 2, 1280, 720);
  await expect(page.getByTestId('scoreboard-box-links')).toHaveText('1');
  await expect(page.getByTestId('scoreboard-box-rechts')).toHaveText('0');
  await neuLaden(page);
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  expect(page.url()).toContain('f=2');
  await expect(page.getByTestId('scoreboard-box-links')).toHaveText('1');
  await expect(page.getByTestId('scoreboard-box-rechts')).toHaveText('0');
});

test('@AB-039 [E2E] oben stehen Stand und Uhr mit den Teamnamen links und rechts, darüber nichts außer dem Hinweis', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  const [links, rechts, boxLinks, boxRechts, uhr] = await Promise.all(
    ['scoreboard-name-links', 'scoreboard-name-rechts', 'scoreboard-box-links', 'scoreboard-box-rechts', 'scoreboard-state'].map((id) => page.getByTestId(id).boundingBox()),
  );
  expect(links?.x).toBeLessThan(rechts?.x ?? 0);
  expect(boxLinks?.x).toBeLessThan(boxRechts?.x ?? 0);
  await expect(page.getByTestId('scoreboard-name-links')).not.toBeEmpty();
  await expect(page.getByTestId('scoreboard-name-rechts')).not.toBeEmpty();
  // Stand und Uhr stehen im oberen Teil des Fensters (die Mitte beginnt mit der Tafel)
  expect(boxLinks?.y ?? Infinity).toBeLessThan(360);
  expect(uhr?.y ?? Infinity).toBeLessThan(360);
});

test('@AB-040 Zeile 3 [E2E] Laptop 1440 × 900, langer Teamname: die Farbbalken beider Teams liegen auf einer Höhe, der Name bleibt vollständig lesbar', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1440, 900);
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  const links = await page.getByTestId('scoreboard-box-links').boundingBox();
  const rechts = await page.getByTestId('scoreboard-box-rechts').boundingBox();
  expect(links?.y).toBeCloseTo(rechts?.y ?? -1, 0);
  expect(links?.height).toBeCloseTo(rechts?.height ?? -1, 0);
  // vollständig lesbar: der Name ragt nicht über seinen Kasten hinaus
  const name = await page.getByTestId('scoreboard-name-rechts').evaluate((el) => ({ breite: el.scrollWidth, sichtbar: el.clientWidth }));
  expect(name.breite).toBeLessThanOrEqual(name.sichtbar + 1);
});

test('@AB-066 Zeile 1 [E2E] nur ansehen: der feste Hinweis nennt die heutige Ansicht, außer seiner Taste gibt es keine Eintragstaste', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  await expect(page.getByTestId('arbeitsplatz-zur-heutigen-ansicht')).toBeVisible();
  await expect(page.getByTestId('arbeitsplatz-mitte').getByRole('button')).toHaveCount(1);
});

test('@AB-066 Zeile 3 [E2E] die Tastenkürzel „1“, V, S, Esc und die Leertaste ändern den Stand nicht', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  // Das Gegeben von @AB-066 zuerst herstellen: auf Feld 1 läuft Spiel 5 mit 2:1 (Stand vom Gerät); vorher zeigt die Tafel nichts Falsches (@AB-046)
  const feststehend = async () => {
    await expect(page.getByTestId('scoreboard-box-links')).toHaveText('2');
    await expect(page.getByTestId('scoreboard-box-rechts')).toHaveText('1');
    await expect(page.getByTestId('scoreboard-state')).toHaveText(/Live/);
  };
  await feststehend();
  await page.mouse.click(5, 5);
  for (const taste of ['1', 'v', 's', 'Escape', 'Space']) { await page.keyboard.press(taste); }
  await page.waitForTimeout(500);
  await feststehend();
  expect(page.url()).toContain('/turniertag');
});

test('@AB-070 Zeile 1 [E2E] Feld 2 fertig, auf Feld 1 läuft das Finale: der Satz nennt Feld 1, die Taste „Zu Feld 1“ wechselt das Feld', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-feld2-ohne-spiel', 2, 1280, 720);
  await expect(page.getByTestId('arbeitsplatz-leer-andere-laeuft')).toContainText('Auf Feld 2 sind alle Spiele beendet. Auf Feld 1 läuft noch Spiel');
  await page.getByTestId('arbeitsplatz-zu-feld').click();
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  expect(page.url()).toContain('f=1');
});

test('@AB-051 Zeile 1 [E2E] abgeschlossen: der Endstand mit dem Hinweis „Abgeschlossen“, keine Eintragstaste, die Taste „1“ zählt kein Tor', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-abgeschlossen', 1, 1280, 720);
  await expect(page.getByTestId('arbeitsplatz-geschlossen-hinweis')).toContainText('Abgeschlossen');
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  const vorher = await page.getByTestId('scoreboard-box-links').innerText();
  await page.keyboard.press('1');
  await expect(page.getByTestId('arbeitsplatz-mitte').getByRole('button')).toHaveCount(0);
  expect(await page.getByTestId('scoreboard-box-links').innerText()).toBe(vorher);
});

test('@AB-051 Zeile 2 [E2E] abgebrochen: der Stand mit dem Hinweis „Abgebrochen“, keine Eintragstaste', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-abgebrochen', 1, 1280, 720);
  await expect(page.getByTestId('arbeitsplatz-geschlossen-hinweis')).toContainText('Abgebrochen');
  await expect(page.getByTestId('arbeitsplatz-mitte').getByRole('button')).toHaveCount(0);
});

test('@AB-069 Zeile 1 [E2E] iPad Pro hoch 1024 × 1366: Laptop-Aufbau mit Phasenleiste', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1024, 1366);
  await expect(page.getByTestId('phasenleiste')).toBeVisible();
});

test('@AB-064 [E2E] Handy hoch 390 × 844: Hinweis mit Knopf zur heutigen Ansicht desselben Felds', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 390, 844);
  await page.getByTestId('arbeitsplatz-hinweis-zur-heutigen-ansicht').click();
  await expect(page).toHaveURL(/#\/tournament\/arbeitsplatz-zwei-felder\/live\?f=1/);
});

test('@AB-066 Zeile 4 [E2E] Netzprobe (P-1, R-1): das Öffnen und Wechseln des Felds sendet keine schreibende Anfrage', async ({ page }) => {
  const schreibend: string[] = [];
  page.on('request', (r) => { if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method())) { schreibend.push(`${r.method()} ${r.url()}`); } });
  await oeffne(page, 'arbeitsplatz-feld2-ohne-spiel', 2, 1280, 720);
  await expect(page.getByTestId('arbeitsplatz-leer-andere-laeuft')).toBeVisible();
  await page.getByTestId('arbeitsplatz-zu-feld').click();
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  await page.waitForTimeout(1_500);
  expect(schreibend).toEqual([]);
});

test('@AB-066 Zeile 4 [E2E] Zwei-Tab (R-13): Tab 1 Arbeitsplatz, Tab 2 heutige Ansicht, beide offen: gleicher Stand, keine Konflikt-Meldung', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  const zweiter = await page.context().newPage();
  await zweiter.goto('/#/tournament/arbeitsplatz-zwei-felder/live?f=1');
  await expect(zweiter.getByTestId('scoreboard')).toBeVisible();
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  // gleicher Stand in beiden Tabs (Heim 2, Gast 1)
  await expect(page.getByTestId('scoreboard-box-links')).toHaveText('2');
  await expect(zweiter.getByTestId('scoreboard-box-links')).toHaveText('2');
  await expect(page.getByTestId('scoreboard-box-rechts')).toHaveText('1');
  await expect(zweiter.getByTestId('scoreboard-box-rechts')).toHaveText('1');
  await page.waitForTimeout(1_500);
  for (const seite of [page, zweiter]) {
    await expect(seite.getByText(/zwischenzeitlich verändert/i)).toHaveCount(0);
  }
});

test('@AB-066 Zeile 5 [E2E] zählt die heutige Ansicht in Tab 2 ein Tor, zeigt der Arbeitsplatz in Tab 1 den neuen Stand', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  await expect(page.getByTestId('scoreboard-box-links')).toHaveText('2');
  const zweiter = await page.context().newPage();
  await zweiter.goto('/#/tournament/arbeitsplatz-zwei-felder/live?f=1');
  await zweiter.getByTestId('goal-button-home').click();
  await expect(zweiter.getByTestId('scoreboard-box-links')).toHaveText('3');
  await expect(page.getByTestId('scoreboard-box-links')).toHaveText('3', { timeout: 15_000 });
});


// ---- PR-B: Seitenleisten einklappen und „Vollbild“ (@AB-002 Zeilen 5 und 6, @AB-010, @AB-012, @AB-013, @AB-031) ----
const SAAT = 'arbeitsplatz-zwei-felder';
const breiteVon = async (page: import('@playwright/test').Page, id: string): Promise<number> => (await page.getByTestId(id).boundingBox())?.width ?? 0;

for (const [zeile, name, breite, hoehe] of [['Zeile 5', 'Tablet quer 768 × 540', 768, 540], ['Zeile 6', 'Handy quer 844 × 390', 844, 390]] as const) {
  test(`@AB-002 ${zeile} [E2E] ${name}: Laptop-Aufbau, beide Seitenleisten zunächst eingeklappt, die Tafel steht in der Mitte`, async ({ page }) => {
    await oeffne(page, SAAT, 1, breite, hoehe);
    await expect(page.getByTestId('scoreboard')).toBeVisible();
    await expect(page.getByTestId('arbeitsplatz-links')).toHaveAttribute('data-offen', 'false');
    await expect(page.getByTestId('arbeitsplatz-rechts')).toHaveAttribute('data-offen', 'false');
    await expect(page.getByTestId('phasenleiste')).toHaveCount(0);
    await expect(page.getByTestId('arbeitsplatz-hinweis-fenster')).toHaveCount(0);
    expect(await breiteVon(page, 'arbeitsplatz-mitte')).toBeGreaterThanOrEqual(480);
  });
}

for (const [zeile, fenster, breite, hoehe, offen] of [
  ['Zeile 1', '1440 × 900', 1440, 900, true], ['Zeile 2', '1024 × 768', 1024, 768, true],
  ['Zeile 3', '768 × 540 quer', 768, 540, false], ['Zeile 4', '1200 × 560', 1200, 560, false],
] as const) {
  test(`@AB-013 ${zeile} [E2E] ${fenster}: beide Seitenleisten starten ${offen ? 'offen' : 'eingeklappt'}`, async ({ page }) => {
    await oeffne(page, SAAT, 1, breite, hoehe);
    await expect(page.getByTestId('scoreboard')).toBeVisible();
    await expect(page.getByTestId('arbeitsplatz-links')).toHaveAttribute('data-offen', String(offen));
    await expect(page.getByTestId('arbeitsplatz-rechts')).toHaveAttribute('data-offen', String(offen));
  });
}

for (const [zeile, fenster, breite, hoehe, offen, danachBreite, danachHoehe] of [
  ['Zeile 1', '1440 × 900, dann 1024 × 500', 1440, 900, true, 1024, 500], ['Zeile 2', '1024 × 768, dann 1024 × 400', 1024, 768, true, 1024, 400],
  ['Zeile 3', '768 × 540 quer, dann 1440 × 900', 768, 540, false, 1440, 900], ['Zeile 4', '1200 × 560, dann 1440 × 900', 1200, 560, false, 1440, 900],
] as const) {
  test(`@AB-013 ${zeile} Schritt 3 [E2E] ${fenster} ohne Tipp: die Seitenleisten bleiben, wie sie gestartet sind`, async ({ page }) => {
    await oeffne(page, SAAT, 1, breite, hoehe);
    await expect(page.getByTestId('scoreboard')).toBeVisible();
    // setViewportSize kehrt vor dem resize der App zurück: auf resize und zwei Animations-Frames warten, erst dann prüfen.
    const groesseVerarbeitet = await page.evaluateHandle(() => ({
      fertig: new Promise<void>((r) => { window.addEventListener('resize', () => { requestAnimationFrame(() => { requestAnimationFrame(() => { r(); }); }); }, { once: true }); }),
    }));
    await page.setViewportSize({ width: danachBreite, height: danachHoehe });
    await groesseVerarbeitet.evaluate((h) => h.fertig);
    await expect(page.getByTestId('scoreboard')).toBeVisible();
    await expect(page.getByTestId('arbeitsplatz-links')).toHaveAttribute('data-offen', String(offen));
    await expect(page.getByTestId('arbeitsplatz-rechts')).toHaveAttribute('data-offen', String(offen));
  });
}

for (const [zeile, fenster, breite, hoehe, offen, danachBreite, danachHoehe] of [
  ['Zeile 1', '1440 × 900, dann Hinweis, dann 1200 × 560', 1440, 900, true, 1200, 560],
  ['Zeile 2', '1024 × 768, dann Hinweis, dann 1024 × 500', 1024, 768, true, 1024, 500],
  ['Zeile 3', '768 × 540 quer, dann Hinweis (540 × 768), dann 1440 × 900', 768, 540, false, 1440, 900], ['Zeile 4', '1200 × 560, dann Hinweis, dann 1440 × 900', 1200, 560, false, 1440, 900],
] as const) {
  test(`@AB-013 ${zeile} Schritt 4 [E2E] ${fenster} ohne Tipp: die Seitenleisten stehen wieder, wie sie gestartet sind`, async ({ page }) => {
    await oeffne(page, SAAT, 1, breite, hoehe);
    await expect(page.getByTestId('scoreboard')).toBeVisible();
    const groesseSetzen = async (b: number, h: number): Promise<void> => {
      // setViewportSize kehrt vor dem resize der App zurück: auf resize und zwei Animations-Frames warten.
      const verarbeitet = await page.evaluateHandle(() => ({
        fertig: new Promise<void>((r) => { window.addEventListener('resize', () => { requestAnimationFrame(() => { requestAnimationFrame(() => { r(); }); }); }, { once: true }); }),
      }));
      await page.setViewportSize({ width: b, height: h });
      await verarbeitet.evaluate((x) => x.fertig);
    };
    await groesseSetzen(540, 768);
    await expect(page.getByTestId('arbeitsplatz-hinweis-fenster')).toBeVisible();
    await groesseSetzen(danachBreite, danachHoehe);
    await expect(page.getByTestId('scoreboard')).toBeVisible();
    await expect(page.getByTestId('arbeitsplatz-links')).toHaveAttribute('data-offen', String(offen));
    await expect(page.getByTestId('arbeitsplatz-rechts')).toHaveAttribute('data-offen', String(offen));
  });
}

test('@AB-013 Schritt 5 [E2E] eine aufgeklappte Seitenleiste bleibt offen, auch nach dem Neuladen', async ({ page }) => {
  await oeffne(page, SAAT, 1, 768, 540);
  await page.getByTestId('arbeitsplatz-links-aufklapper').click();
  await expect(page.getByTestId('phasenleiste')).toBeVisible();
  await neuLaden(page);
  await expect(page.getByTestId('phasenleiste')).toBeVisible();
  await expect(page.getByTestId('arbeitsplatz-rechts')).toHaveAttribute('data-offen', 'false');
});

test('@AB-010 Schritt 2 [E2E] linke Seitenleiste einklappen: schmale Leiste mit acht Symbolen (Namen für Bildschirmleser, Tippfläche ≥ 44 px), die Mitte wird breiter', async ({ page }) => {
  await oeffne(page, SAAT, 1, 1440, 900);
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  const vorher = await breiteVon(page, 'arbeitsplatz-mitte');
  await page.getByTestId('arbeitsplatz-links-aufklapper').click();
  await expect(page.getByTestId('phasenleiste')).toHaveCount(0);
  const eintraege = page.getByTestId('schmale-leiste').getByRole('listitem');
  await expect(eintraege).toHaveCount(8);
  for (const e of await eintraege.all()) {
    const flaeche = await e.locator('a, span[data-testid]').first().boundingBox();
    expect(flaeche?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(flaeche?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  await expect(page.getByRole('link', { name: 'Helfer' })).toBeVisible();
  expect(await breiteVon(page, 'arbeitsplatz-mitte')).toBeGreaterThan(vorher);
});

test('@AB-012 [E2E] „Vollbild“ klappt beide weg, Neuladen behält es, ein anderes Gerät bleibt unberührt, der zweite Tipp klappt beide auf', async ({ page, browser }) => {
  await oeffne(page, SAAT, 1, 1440, 900);
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  const vorher = await breiteVon(page, 'arbeitsplatz-mitte');
  await page.getByTestId('arbeitsplatz-vollbild').click();
  await expect(page.getByTestId('arbeitsplatz-links')).toHaveAttribute('data-offen', 'false');
  await expect(page.getByTestId('arbeitsplatz-rechts')).toHaveAttribute('data-offen', 'false');
  expect(await breiteVon(page, 'arbeitsplatz-mitte')).toBeGreaterThan(vorher);
  // Gherkin: „die Mitte ist so breit wie das Fenster“ = Fensterbreite abzüglich der beiden schmalen Leisten und der Ränder/Abstände des Rahmens (vier Abstände), kleine Toleranz
  const abstand = await page.getByTestId('arbeitsplatz-rahmen').evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
  const leisten = (await breiteVon(page, 'arbeitsplatz-links')) + (await breiteVon(page, 'arbeitsplatz-rechts'));
  const mitte = await breiteVon(page, 'arbeitsplatz-mitte');
  expect(mitte).toBeGreaterThanOrEqual(1440 - leisten - 4 * abstand - 2);
  expect(mitte).toBeLessThanOrEqual(1440);
  expect(leisten).toBeLessThan(160);
  await neuLaden(page);
  await expect(page.getByTestId('arbeitsplatz-links')).toHaveAttribute('data-offen', 'false');
  await expect(page.getByTestId('arbeitsplatz-rechts')).toHaveAttribute('data-offen', 'false');
  // anderes Gerät = frischer Browserkontext ohne gemerkten Zustand
  const anderes = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const seite = await anderes.newPage();
  await installiereSaat(anderes, leseSaat(SAAT));
  await seite.goto(`/#/tournament/${SAAT}/turniertag?f=1`);
  await expect(seite.getByTestId('arbeitsplatz-links')).toHaveAttribute('data-offen', 'true');
  await anderes.close();
  await page.getByTestId('arbeitsplatz-vollbild').click();
  await expect(page.getByTestId('arbeitsplatz-links')).toHaveAttribute('data-offen', 'true');
  await expect(page.getByTestId('arbeitsplatz-rechts')).toHaveAttribute('data-offen', 'true');
});

test('@AB-031 Schritt 2 [E2E] eingeklappte Seitenleisten stehen nicht in der Adresse', async ({ page }) => {
  await oeffne(page, SAAT, 1, 1440, 900);
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  const vorher = page.url();
  await page.getByTestId('arbeitsplatz-rechts-aufklapper').click();
  await page.getByTestId('arbeitsplatz-vollbild').click();
  expect(page.url()).toBe(vorher);
});

test('Zusatz (ohne Kennung) [E2E] Tastatur: Enter klappt ein, der Fokus bleibt auf dem Knopf, nichts in der eingeklappten Leiste ist vor ihm per Tab erreichbar', async ({ page }) => {
  await oeffne(page, SAAT, 1, 1440, 900);
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  const knopf = page.getByTestId('arbeitsplatz-links-aufklapper');
  await knopf.focus();
  await page.keyboard.press('Enter');
  await expect(knopf).toBeFocused();
  await expect(knopf).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[inert]')).toHaveCount(0);
});

for (const [fenster, breite, hoehe, aufklappen] of [['1024 × 768', 1024, 768, false], ['1280 × 800', 1280, 800, false], ['1440 × 900', 1440, 900, false], ['768 × 540 rechts aufgeklappt', 768, 540, true]] as const) {
  test(`Zusatz (ohne Kennung) [E2E] ${fenster}: der Platzhalter der offenen rechten Spalte läuft nicht über (kein waagerechter Überlauf)`, async ({ page }) => {
    await oeffne(page, SAAT, 1, breite, hoehe);
    await expect(page.getByTestId('scoreboard')).toBeVisible();
    if (aufklappen) { await page.getByTestId('arbeitsplatz-rechts-aufklapper').click(); }
    await expect(page.getByTestId('arbeitsplatz-rechts-folgt')).toBeVisible();
    const m = await page.getByTestId('arbeitsplatz-rechts').evaluate((el) => ({ scroll: el.scrollWidth, sichtbar: el.clientWidth }));
    expect(m.scroll).toBeLessThanOrEqual(m.sichtbar);
    const text = await page.getByTestId('arbeitsplatz-rechts-folgt').evaluate((el) => ({ scroll: el.scrollWidth, sichtbar: el.clientWidth }));
    expect(text.scroll).toBeLessThanOrEqual(text.sichtbar);
  });
}

test('@AB-001 [E2E] Laptop 1440 × 900: links steht über den Phasen der Turniername der Saat („Arbeitsplatz“), auch wenn auf dem Feld kein Spiel mehr ansteht', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1440, 900);
  await expect(page.getByTestId('arbeitsplatz-links').getByTestId('arbeitsplatz-turniername')).toHaveText('Arbeitsplatz');
  const name = await page.getByTestId('arbeitsplatz-turniername').boundingBox();
  const phasen = await page.getByTestId('phasenleiste').boundingBox();
  expect((name?.y ?? Infinity) + (name?.height ?? 0)).toBeLessThanOrEqual(phasen?.y ?? 0);
  await oeffne(page, 'arbeitsplatz-feld2-ohne-spiel', 2, 1440, 900);
  await neuLaden(page);
  await expect(page.getByTestId('arbeitsplatz-leer-andere-laeuft')).toBeVisible();
  await expect(page.getByTestId('arbeitsplatz-links').getByTestId('arbeitsplatz-turniername')).toBeVisible();
});

test('@AB-046 Zeile 2 [E2E] das Gerät lädt noch: die Tafel als Platzhalter, nie „0 : 0“ oder „00:00“ und noch keine Phasenleiste; danach steht der Stand vom Gerät da', async ({ page }) => {
  // Reihenfolge wichtig: erst die Saat einhängen, dann das Laden anhalten, dann öffnen (sonst hielte der Helfer auch die Saat an)
  await page.setViewportSize({ width: 1440, height: 900 });
  await installiereSaat(page.context(), leseSaat('arbeitsplatz-zwei-felder'));
  const anhalt = await ladenAnhalten(page);
  await page.goto('/#/tournament/arbeitsplatz-zwei-felder/turniertag?f=1');
  await expect(page.getByTestId('arbeitsplatz-laedt-turnier')).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId('tafel-platzhalter')).toBeVisible();
  await expect(page.getByTestId('phasenleiste')).toHaveCount(0);
  expect(await page.locator('body').innerText()).not.toMatch(/0\s*:\s*0|00:00/);
  await anhalt.freigeben();
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  await expect(page.getByTestId('phasenleiste')).toBeVisible();
  await expect(page.getByTestId('tafel-platzhalter')).toHaveCount(0);
});
