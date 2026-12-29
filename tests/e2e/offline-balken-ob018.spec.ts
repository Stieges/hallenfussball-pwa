/**
 * E2E (offline, Gast): @OB-018 – der Hinweis ohne Netz verdeckt weder einen offenen Dialog noch dessen Knöpfe,
 * auch nicht die Tasten fester Leisten am unteren Rand. Läuft nur im Projekt `desktop` (setzt Fenster selbst).
 * Bilder: Ordner aus OB_BILDER.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { neuLaden } from './helpers/neuLaden';
// @ts-expect-error – .mjs ohne Typen; derselbe Lader wie bei `npm run visual:metrics --saat`
import { installiereSaat, leseSaat } from '../../scripts/visual-metrics/saat/lader.mjs';

const BILDER = process.env.OB_BILDER;
const TURNIER = 'hallencup-phase-halbzeit';
const TESTZEIT = new Date('2026-11-10T10:00:00+01:00');
const HANDY = [{ width: 390, height: 844 }, { width: 360, height: 640 }];
const PC = { width: 1440, height: 900 };

async function bild(page: Page, name: string): Promise<void> {
  if (!BILDER) { return; }
  mkdirSync(BILDER, { recursive: true });
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  await page.screenshot({ path: join(BILDER, `${name}.png`) });
}

async function starte(page: Page, groesse: { width: number; height: number }, pfad = '/#/'): Promise<void> {
  await page.setViewportSize(groesse);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(TESTZEIT);
  await installiereSaat(page.context(), leseSaat('hallencup-messlauf'));
  await page.goto(pfad);
}

/**
 * Die Tasten sind frei: in ihrer Mitte liegen sie selbst, und der Hinweis liegt an keiner Stelle vor ihnen.
 * Alle Tasten werden in EINEM Durchgang gemessen: „Wieder verbunden“ steht nur 3 s, Messungen nacheinander könnten es verpassen.
 * Ein offener Dialog stellt den Rest der Seite auf `inert`; das nimmt den Hinweis aus der Treffer-Prüfung, obwohl er weiter gezeichnet wird.
 * Deshalb wird `inert` für die Messung kurz entfernt: geprüft wird, was man sieht.
 */
async function erwarteAlleFrei(page: Page, tasten: readonly { taste: Locator; name: string }[]): Promise<void> {
  const griffe = await Promise.all(tasten.map(async ({ taste, name }) => ({ name, el: await taste.elementHandle() })));
  await expect
    .poll(() => page.evaluate((liste) => {
      const stumm = [...document.querySelectorAll('[inert]')];
      stumm.forEach((knoten) => { knoten.removeAttribute('inert'); });
      try {
        const balken = document.querySelector('[data-testid="offline-banner"]');
        // Ohne Hinweis beweist die Prüfung nichts: „Wieder verbunden“ verschwindet nach 3 s von selbst.
        if (balken === null) { return ['kein Hinweis']; }
        return liste.flatMap(({ name, el }) => {
          if (el === null) { return [`${name}: fehlt`]; }
          const r = el.getBoundingClientRect();
          const oben = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          if (oben === null || !el.contains(oben)) { return [`${name}: verdeckt von ${oben?.closest('[data-testid]')?.getAttribute('data-testid') ?? oben?.tagName ?? 'nichts'}`]; }
          if (balken.contains(el)) { return []; }
          const b = balken.getBoundingClientRect();
          if (r.left >= b.right || r.right <= b.left || r.top >= b.bottom - 0.5 || r.bottom <= b.top + 0.5) { return []; }
          // Überschneiden sie sich, muss an dieser Stelle die Taste (oder etwas anderes) vor dem Hinweis liegen.
          const vorne = document.elementFromPoint((Math.max(r.left, b.left) + Math.min(r.right, b.right)) / 2, (Math.max(r.top, b.top) + Math.min(r.bottom, b.bottom)) / 2);
          return vorne !== null && balken.contains(vorne) ? [`${name}: Hinweis liegt auf der Taste`] : [];
        });
      } finally {
        stumm.forEach((knoten) => { knoten.setAttribute('inert', ''); });
      }
    }, griffe))
    .toEqual([]);
}

async function erwarteFrei(taste: Locator, name: string): Promise<void> {
  await erwarteAlleFrei(taste.page(), [{ taste, name }]);
}

async function alleFrei(tasten: Locator, name: string): Promise<void> {
  await expect(tasten.first()).toBeVisible();
  const zahl = await tasten.count();
  for (let i = 0; i < zahl; i += 1) {
    const taste = tasten.nth(i);
    if (await taste.isVisible()) { await erwarteFrei(taste, `${name} #${String(i + 1)}`); }
  }
}

async function ohneNetz(page: Page): Promise<void> {
  await page.context().setOffline(true);
  await expect(page.getByTestId('offline-banner')).toBeVisible();
  await warteAufHinweis(page);
}

/** Der Hinweis fährt von unten ein: geprüft wird erst, wenn er ganz im Fenster steht. */
async function warteAufHinweis(page: Page): Promise<void> {
  await expect.poll(() => page.getByTestId('offline-banner').evaluate((el) => el.getBoundingClientRect().bottom <= window.innerHeight + 0.5)).toBe(true);
}

async function oeffneKopieDialog(page: Page): Promise<void> {
  await page.getByTestId(`tournament-${TURNIER}-actions-trigger`).click({ timeout: 20_000 });
  await page.getByTestId('action-menu-item-copy').click();
  await expect(page.getByTestId('copy-dialog-name')).toBeVisible();
}

async function pruefeDialog(page: Page): Promise<void> {
  await erwarteAlleFrei(page, [
    { taste: page.getByTestId('copy-dialog-confirm'), name: 'Speichern' },
    { taste: page.getByTestId('copy-dialog-cancel'), name: 'Abbrechen' },
    { taste: page.getByRole('dialog').getByRole('button', { name: 'Schließen' }), name: 'Schließen' },
    { taste: page.getByTestId('copy-dialog-name'), name: 'Namensfeld' },
  ]);
}

for (const groesse of [...HANDY, PC]) {
  const masse = `${String(groesse.width)}x${String(groesse.height)}`;
  test.describe(`@OB-018 Dialog ohne Netz ${masse}`, () => {
    test.beforeEach(({ browserName }, testInfo) => { test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt die Fenstergröße selbst'); });

    test('@OB-018 alle Tasten des Dialogs bleiben antippbar, die Eingaben bleiben', async ({ page }) => {
      await starte(page, groesse);
      await oeffneKopieDialog(page);
      await page.getByTestId('copy-dialog-name').fill('Probe in der Halle');
      await ohneNetz(page);
      await bild(page, `dialog-${masse}`);
      await pruefeDialog(page);
      await expect(page.getByTestId('copy-dialog-name')).toHaveValue('Probe in der Halle');
      await page.context().setOffline(false);
    });

    test('@OB-018 kommt das Netz zurück, verdeckt auch „Wieder verbunden“ keine Taste, der Dialog bleibt', async ({ page }) => {
      await starte(page, groesse);
      await oeffneKopieDialog(page);
      await page.getByTestId('copy-dialog-name').fill('Probe in der Halle');
      await ohneNetz(page);
      await page.context().setOffline(false);
      await expect(page.getByTestId('offline-banner')).toContainText(/wiederhergestellt/i);
      await warteAufHinweis(page);
      await pruefeDialog(page);
      await expect(page.getByTestId('copy-dialog-name')).toHaveValue('Probe in der Halle');
    });
  });
}

/** Seiten mit Tasten am unteren Rand: je Seite die Adresse und die Tasten der Leiste. */
const LEISTEN = [
  { name: 'start', pfad: '/#/', tasten: '[data-testid="dashboard-bottom-nav"] button' },
  { name: 'assistent', pfad: '/#/tournament/new', tasten: '[data-testid="wizard-footer-bar"] button' },
  { name: 'spielplan', pfad: `/#/tournament/${TURNIER}/schedule`, tasten: '[data-testid^="bottom-nav-"]' },
  { name: 'exporte', pfad: `/#/tournament/${TURNIER}/admin/exports?bericht=statistik`, tasten: '[data-testid="statistik-leiste"] button' },
  { name: 'zuschaueranzeige', pfad: `/#/tournament/${TURNIER}/admin/visibility`, tasten: '[data-testid="spectator-display-save"]' },
];

for (const groesse of HANDY) {
  const masse = `${String(groesse.width)}x${String(groesse.height)}`;
  test.describe(`@OB-018 feste Leisten ohne Netz ${masse}`, () => {
    test.beforeEach(({ browserName }, testInfo) => { test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt die Fenstergröße selbst'); });

    for (const seite of LEISTEN) {
      test(`@OB-018 ${seite.name}: der Hinweis liegt auf keiner Taste der Leiste`, async ({ page }) => {
        await starte(page, groesse, seite.pfad);
        const tasten = page.locator(seite.tasten);
        await expect(tasten.first()).toBeVisible({ timeout: 20_000 });
        await ohneNetz(page);
        await bild(page, `${seite.name}-${masse}`);
        await alleFrei(tasten, seite.name);
        await erwarteFrei(page.getByTestId('offline-banner-connect'), 'Verbinden');
        await page.context().setOffline(false);
      });
    }

    // Nur beim Bearbeiten schweben „Teilen“ und „Als PDF“ fest über der Navigation (@OB-074); sonst stehen sie im Seiteninhalt.
    test('@OB-018 Spielplan bearbeiten: die schwebenden Tasten liegen über dem Hinweis', async ({ page }) => {
      await starte(page, groesse, `/#/tournament/${TURNIER}/schedule`);
      await page.getByRole('button', { name: 'Spielplan bearbeiten' }).click({ timeout: 20_000 });
      const leiste = page.locator('.schedule-action-buttons');
      await expect.poll(() => leiste.evaluate((el) => getComputedStyle(el).position)).toBe('fixed');
      await ohneNetz(page);
      await alleFrei(leiste.locator('button'), 'schwebende Leiste');
      await bild(page, `spielplan-bearbeiten-${masse}`);
      await page.context().setOffline(false);
    });

    test('@OB-018 am Seitenende liegt nichts hinter dem Hinweis', async ({ page }) => {
      await starte(page, groesse);
      await expect(page.getByTestId(`tournament-${TURNIER}-actions-trigger`)).toBeVisible({ timeout: 20_000 });
      await ohneNetz(page);
      // Der Platz am Seitenende entsteht erst im Bild nach dem Hinweis: bei jedem Versuch neu ganz nach unten rollen.
      await expect.poll(() => page.evaluate(() => {
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
        const ende = document.querySelector('footer')?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY;
        const balken = document.querySelector('[data-testid="offline-banner"]')?.getBoundingClientRect().top ?? 0;
        return ende - balken;
      }), { message: 'die Fußzeile endet über dem Hinweis' }).toBeLessThanOrEqual(0.5);
      await alleFrei(page.locator('footer a, footer button'), 'Fußzeile');
      await page.context().setOffline(false);
    });
  });
}

const WARNTEXT = 'Der Speicher dieses Geräts ist fast voll. Bitte alte Turniere sichern und löschen.';

async function loeseSpeicherWarnungAus(page: Page): Promise<Locator> {
  await page.evaluate((message) => window.dispatchEvent(new CustomEvent('storage-quota-warning', { detail: { message, timestamp: 0 } })), WARNTEXT);
  const warnung = page.getByRole('alert').filter({ hasText: 'Speicher dieses Geräts' });
  await expect(warnung).toBeVisible();
  return warnung;
}

/** Seiten mit fest stehendem Kopf: die Warnung am oberen Rand muss davor liegen. */
const MIT_FESTEM_KOPF = ['settings', 'impressum', 'datenschutz'];

for (const groesse of [...HANDY.slice(0, 1), PC]) {
  const masse = `${String(groesse.width)}x${String(groesse.height)}`;
  test.describe(`@OB-018 Speicher-Warnung bei festem Seitenkopf ${masse}`, () => {
    test.beforeEach(({ browserName }, testInfo) => { test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt die Fenstergröße selbst'); });

    for (const seite of MIT_FESTEM_KOPF) {
      test(`@OB-018 ${seite}: die Warnung ist ganz lesbar und „Verstanden“ erreichbar`, async ({ page }) => {
        await starte(page, groesse, `/#/${seite}`);
        await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 20_000 });
        const warnung = await loeseSpeicherWarnungAus(page);
        await bild(page, `speicherwarnung-${seite}-${masse}`);
        // Raster über die ganze Warnung: nirgends darf der Seitenkopf davor liegen.
        await expect.poll(() => warnung.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return [0.05, 0.5, 0.95].flatMap((y) => [0.05, 0.3, 0.5, 0.7, 0.95].map((x) => document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)))
            .filter((oben) => oben === null || !el.contains(oben)).length;
        }), { message: 'verdeckte Messpunkte' }).toBe(0);
        await warnung.getByRole('button', { name: 'Verstanden' }).click({ timeout: 5_000 });
        await expect(warnung).toHaveCount(0);
      });
    }
  });
}

interface TabFund { ganz: string[]; teilweise: string[]; felder: number }

/** Geht mit der Tabulator-Taste durch die Seite und merkt sich, welche Felder Fußleiste oder Hinweis verdecken. */
async function tabDurchFelder(page: Page): Promise<TabFund> {
  const fund: TabFund = { ganz: [], teilweise: [], felder: 0 };
  for (let i = 0; i < 150; i += 1) {
    await page.keyboard.press('Tab');
    const stand = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (el === null || el === document.body) { return null; }
      if (el.dataset.tabGesehen === '1') { return 'rund' as const; }
      el.dataset.tabGesehen = '1';
      const leiste = document.querySelector('[data-testid="wizard-footer-bar"]');
      const balken = document.querySelector('[data-testid="offline-banner"]');
      const r = el.getBoundingClientRect();
      if (leiste === null || leiste.contains(el) || balken?.contains(el) === true || r.height === 0) { return null; }
      // Felder in einem zugeklappten Abschnitt (Höhe 0, abgeschnitten) sind mit und ohne Netz unsichtbar: sie verdeckt nicht die Leiste.
      for (let huelle = el.parentElement; huelle !== null; huelle = huelle.parentElement) {
        if (huelle.clientHeight === 0 && getComputedStyle(huelle).overflowY === 'hidden') { return null; }
      }
      // Verdeckt ist nur, was sich mit Leiste oder Hinweis wirklich überschneidet: die Fußzeile der App steht UNTER der Leiste, nicht dahinter.
      const hoehe = [leiste, balken].reduce((summe, davor) => {
        const b = davor?.getBoundingClientRect();
        if (b === undefined || r.left >= b.right || r.right <= b.left) { return summe; }
        return summe + Math.max(0, Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top));
      }, 0);
      const name = (el.getAttribute('aria-label') ?? el.getAttribute('data-testid') ?? el.textContent ?? el.tagName).trim().slice(0, 40);
      return { name, ganz: hoehe >= r.height - 0.5, teilweise: hoehe > 0.5 };
    });
    if (stand === 'rund') { break; }
    if (stand === null) { continue; }
    fund.felder += 1;
    if (stand.ganz) { fund.ganz.push(stand.name); } else if (stand.teilweise) { fund.teilweise.push(stand.name); }
  }
  return fund;
}

for (const groesse of HANDY) {
  const masse = `${String(groesse.width)}x${String(groesse.height)}`;
  test.describe(`@OB-018 Assistent mit Tabulator ohne Netz ${masse}`, () => {
    test.beforeEach(({ browserName }, testInfo) => { test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt die Fenstergröße selbst'); });

    for (const schritt of [1, 2, 3, 4, 5]) {
      test(`@OB-018 Schritt ${String(schritt)}: kein Feld mit Fokus ist verdeckt, nicht öfter als mit Netz`, async ({ page }) => {
        const pfad = `/#/tournament/new?step=${String(schritt)}`;
        await starte(page, groesse, pfad);
        await expect(page.getByTestId('wizard-footer-bar')).toBeVisible({ timeout: 20_000 });
        const mitNetz = await tabDurchFelder(page);
        await neuLaden(page);
        await expect(page.getByTestId('wizard-footer-bar')).toBeVisible({ timeout: 20_000 });
        await ohneNetz(page);
        const ohne = await tabDurchFelder(page);
        test.info().annotations.push({ type: 'tab', description: `mit Netz ${String(mitNetz.teilweise.length)}/${String(mitNetz.felder)}, ohne ${String(ohne.teilweise.length)}/${String(ohne.felder)} teilweise verdeckt` });
        if (process.env.OB_TAB) { process.stdout.write(`TAB ${String(schritt)} ${String(page.viewportSize()?.width)} mit=${JSON.stringify(mitNetz)} ohne=${JSON.stringify(ohne)}\n`); }
        expect(ohne.felder).toBeGreaterThan(3);
        expect(ohne.ganz, 'ganz verdeckte Felder').toEqual([]);
        expect(ohne.teilweise.length, `teilweise verdeckt: ${ohne.teilweise.join(', ')}`).toBeLessThanOrEqual(mitNetz.teilweise.length);
        await page.context().setOffline(false);
      });
    }
  });
}

test.describe('@OB-018 Speicher-Warnung', () => {
  test.beforeEach(({ browserName }, testInfo) => { test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt die Fenstergröße selbst'); });

  test('@OB-018 die Warnung „Speicher voll“ liegt unter dem Dialog, nicht darauf', async ({ page }) => {
    // Wenig Höhe (Tastatur offen): das Blatt reicht bis fast an den oberen Rand, dort steht die Warnung.
    await starte(page, { width: 360, height: 440 });
    await oeffneKopieDialog(page);
    await loeseSpeicherWarnungAus(page);
    // Wo sich Warnung und Dialogfläche überschneiden, liegt der Dialog vorne (`inert` nimmt die Warnung sonst aus der Treffer-Prüfung).
    await expect.poll(() => page.evaluate(() => {
      const stumm = [...document.querySelectorAll('[inert]')];
      stumm.forEach((knoten) => { knoten.removeAttribute('inert'); });
      try {
        const dialog = document.querySelector('[role="dialog"]');
        const warnung = [...document.querySelectorAll('[role="alert"]')].find((k) => k.textContent?.includes('Speicher dieses Geräts'));
        if (!dialog || !warnung) { return 'Dialog oder Warnung fehlt'; }
        const d = dialog.getBoundingClientRect();
        const w = warnung.getBoundingClientRect();
        if (w.bottom <= d.top) { return 'keine Überschneidung: die Prüfung beweist so nichts'; }
        const oben = document.elementFromPoint(d.x + d.width / 2, (d.top + w.bottom) / 2);
        return oben !== null && dialog.contains(oben) ? 'Dialog vorne' : 'Warnung liegt auf dem Dialog';
      } finally {
        stumm.forEach((knoten) => { knoten.setAttribute('inert', ''); });
      }
    })).toBe('Dialog vorne');
    await bild(page, 'speicherwarnung-dialog-360x440');
  });
});

test.describe('@OB-018 Gegenbeispiel', () => {
  test.beforeEach(({ browserName }, testInfo) => { test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt die Fenstergröße selbst'); });

  test('@OB-018 ohne Dialog ist der Hinweis sichtbar und „Verbinden“ antippbar; mit Netz steht er nicht da', async ({ page }) => {
    await starte(page, PC);
    await expect(page.getByTestId(`tournament-${TURNIER}-actions-trigger`)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('offline-banner')).toHaveCount(0);
    await ohneNetz(page);
    await bild(page, 'start-pc');
    await erwarteFrei(page.getByTestId('offline-banner-connect'), 'Verbinden');
    await page.context().setOffline(false);
    await expect(page.getByTestId('offline-banner')).toHaveCount(0, { timeout: 10_000 });
  });
});
