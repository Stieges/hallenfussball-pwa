/**
 * @TM-110 @FU-131 @FU-132 „Offene Punkte“ im Browser (Prüfstand tests/e2e/harness/offene-punkte.html: echte Komponenten, echte Tokens, echte Texte; nur der
 * Zustand ist fest, ohne Server; Daten wie das Mockup, siehe Kopf des Prüfstands). Handy 360×640 und Laptop 1280×720, hell und dunkel, je Szene: Wortlaut,
 * Tasten ≥ 44 px, keine waagrechte Rollleiste, `messeSeite` (visual:metrics) ohne HART-Befund. Bilder: Ordner aus OFFENE_PUNKTE_BILDER (sonst Testausgabe),
 * Animationen aus. Kopf der Verwaltung und Kopf des Cockpits sind getrennte Szenen. Läuft nur im Projekt `desktop` am Dev-Server.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './helpers/test-fixtures';
import { GERAETE, hartBefunde } from './helpers/hallentonPruefstand';

const SZENEN = [
  { id: 'kopf-verwaltung', sichtbar: 'offene-punkte-knopf', text: /Offene Punkte\s*3/ },
  { id: 'kopf-cockpit', sichtbar: 'offene-punkte-knopf-cockpit', text: /3/ },
  { id: 'offen', sichtbar: 'offene-punkte-ansicht', text: /Turnier abschließen ist gesperrt, solange Punkte offen sind/ },
  { id: 'offen-folgen', sichtbar: 'offene-punkte-ansicht', text: /Folgen von Korrekturen/ },
  { id: 'zwei-eintraege', sichtbar: 'offene-punkte-ansicht', text: /Einträge klären/ },
  { id: 'zwei-eintraege-aufgeklappt', sichtbar: 'offene-punkte-ansicht', text: /Einträge klären/ },
  { id: 'kopf-zwei-eintraege', sichtbar: 'offene-punkte-knopf', text: /Offene Punkte\s*4/ },
  { id: 'unbekannt', sichtbar: 'offene-punkte-ansicht', text: /den diese App-Version nicht kennt/ },
  { id: 'unbekannt-gemischt', sichtbar: 'offene-punkte-ansicht', text: /den diese App-Version nicht kennt/ },
  { id: 'leer-cockpit', sichtbar: 'cockpit-slim-header', text: /Hallencup Nord/ },
  { id: 'leer-kopf', sichtbar: 'offene-punkte-knopf', text: /Offene Punkte/ },
  { id: 'leer-offen', sichtbar: 'offene-punkte-ansicht', text: /Nichts offen/ },
] as const;
const HARNESS_SZENE: Record<string, string> = { 'leer-kopf': 'leer-verwaltung' };

test.describe('@TM-110 @FU-131 @FU-132 Offene Punkte (Prüfstand)', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
    test.skip(!!process.env.CI_E2E_USE_PREVIEW, 'Prüfstand nur am Dev-Server (im gebauten Stand nicht vorhanden)');
  });

  for (const szene of SZENEN) {
    for (const g of GERAETE) {
      for (const thema of ['light', 'dark'] as const) {
        test(`${szene.id} ${g.name}, ${thema}: Wortlaut, Tasten ≥ 44 px, kein Überlauf`, async ({ page }, testInfo) => {
          await page.setViewportSize({ width: g.width, height: g.height });
          await page.emulateMedia({ colorScheme: thema, reducedMotion: 'reduce' });
          await page.goto(`/tests/e2e/harness/offene-punkte.html?szene=${HARNESS_SZENE[szene.id] ?? szene.id}`);
          await expect(page.getByTestId(szene.sichtbar)).toBeVisible({ timeout: 15_000 });
          if (szene.id === 'kopf-cockpit') {
            // @FU-132: am Handy nur Symbol und Zähler, am Laptop mit Beschriftung; unauffällig (keine Animation)
            const knopf = page.getByTestId('offene-punkte-knopf-cockpit');
            await expect(knopf).toContainText(g.schmal ? /^3$/ : /Offene Punkte\s*3/);
            expect(await knopf.evaluate((el) => getComputedStyle(el).animationName), 'keine Animation').toBe('none');
          } else if (szene.id === 'leer-cockpit') {
            // @FU-132: ohne offene Punkte zeigt der Cockpit-Kopf keinen Knopf
            await expect(page.getByTestId('offene-punkte-knopf-cockpit')).toHaveCount(0);
          } else {
            await expect(page.locator('body')).toContainText(szene.text);
          }
          for (const knopf of await page.locator('[data-testid^="offene-punkte-knopf"], [data-testid^="offene-punkte-sprung"], [data-testid="offene-punkte-schliessen"]').all()) {
            expect((await knopf.boundingBox())?.height ?? 0, 'Taste ≥ 44 px').toBeGreaterThanOrEqual(44);
          }
          if (szene.id === 'offen' || szene.id === 'offen-folgen') {
            await expect(page.getByTestId('offene-punkte-kopf')).not.toContainText(/\b3\b/); // @TM-110: keine Gesamtzahl im Kopf der Ansicht
            await expect(page.getByTestId('offene-punkte-sprungzeile')).toHaveCount(g.schmal ? 1 : 0);
            if (g.schmal) { await expect(page.getByTestId('offene-punkte-sprungzeile')).toHaveText('2 klären · 1 Folge'); }
          }
          if (szene.id === 'offen' && g.schmal) {
            // H1: zweimal zur Folge springen heißt zweimal rollen (die Adresse ändert sich beim zweiten Mal nicht)
            const rolle = page.getByTestId('dialog-surface-body');
            for (let mal = 1; mal <= 2; mal += 1) {
              await rolle.evaluate((el) => { el.scrollTop = 0; });
              await page.getByTestId('offene-punkte-sprung-folgen').click();
              await expect.poll(() => rolle.evaluate((el) => el.scrollTop), `Sprung ${mal} rollt`).toBeGreaterThan(0);
            }
            await page.waitForTimeout(300); // die Adresse ändert sich nach dem Sprung, die Ansicht rollt danach noch einmal
            await rolle.evaluate((el) => { el.scrollTop = 0; });
          }
          if (szene.id === 'zwei-eintraege-aufgeklappt') {
            await page.locator('[data-testid$="-aufklappen"]').click();
            await expect(page.locator('[data-testid$="-uebernehmen"]').first()).toBeVisible();
          }
          if (szene.id.startsWith('zwei-eintraege')) {
            // H5: der Aufklapper hat eine eigene Zeile; die Entscheidungstasten stehen gleich breit und bündig (nebeneinander oder in voller Breite untereinander), nichts bricht einzeln um
            for (const tasten of await page.locator('[data-testid$="-tasten"]:not([data-testid$="-vorschau-tasten"])').all()) {
              const boxen = await tasten.locator('button').evaluateAll((bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width) }; }));
              expect(boxen.length).toBeGreaterThanOrEqual(2);
              expect(new Set(boxen.map((b) => b.w)).size, `gleich breit ${JSON.stringify(boxen)}`).toBe(1);
              const nebeneinander = new Set(boxen.map((b) => b.t)).size === 1;
              const untereinander = new Set(boxen.map((b) => b.l)).size === 1;
              expect(nebeneinander || untereinander, `Reihe oder Spalte, kein Umbruch einzelner Tasten ${JSON.stringify(boxen)}`).toBe(true);
            }
            const aufklapper = await page.locator('[data-testid$="-aufklappen"]').first().boundingBox();
            const ersteTaste = await page.locator('[data-testid$="-tasten"] button').first().boundingBox();
            expect((aufklapper?.y ?? 0) + (aufklapper?.height ?? 0), 'Aufklapper steht in eigener Zeile über den Tasten').toBeLessThanOrEqual(ersteTaste?.y ?? 0);
          }
          if (szene.id === 'zwei-eintraege') {
            // H3: gezählt wird nach EINTRÄGEN, nicht nach Fällen: ein Fall mit zwei Einträgen + ein Fall + 1 Folge = Knopf 4, Abschnitt 3, zwei Karten
            await expect(page.getByTestId('offene-punkte-knopf')).toContainText(/Offene Punkte\s*4/);
            await expect(page.getByTestId('offene-punkte-kopf')).not.toContainText(/\b4\b/);
            await expect(page.getByRole('heading', { name: 'Einträge klären (3)' })).toBeVisible();
            await expect(page.getByRole('heading', { name: 'Folgen von Korrekturen (1)' })).toBeVisible();
            await expect(page.getByTestId('offene-punkte-abschnitt-klaeren').locator('article')).toHaveCount(2);
            if (g.schmal) { await expect(page.getByTestId('offene-punkte-sprungzeile')).toHaveText('3 klären · 1 Folge'); }
          }
          if (szene.id === 'offen-folgen') {
            // der Sprung rollt den Rollbereich: der Abschnitt „Folgen“ steht oben, oder – ist der Inhalt dafür zu kurz – der Rollbereich steht ganz unten
            const stand = await page.getByTestId('dialog-surface-body').evaluate((el) => {
              const abschnitt = el.querySelector('[data-testid="offene-punkte-abschnitt-folgen"]')?.getBoundingClientRect().top ?? 9999;
              return { oben: abschnitt - el.getBoundingClientRect().top, unten: el.scrollTop + el.clientHeight >= el.scrollHeight - 2, gerollt: el.scrollTop };
            });
            expect(stand.oben < 40 || stand.unten, `der Abschnitt „Folgen“ steht oben im Rollbereich (${JSON.stringify(stand)})`).toBe(true);
            expect(stand.gerollt, 'der Sprung hat den Rollbereich gerollt').toBeGreaterThan(0);
          }
          await page.waitForTimeout(400);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'keine waagrechte Rollleiste').toBe(true);
          // visual:metrics meldet Inhalt, der im Rollbereich nach oben weggerollt ist, als „ausserhalb Fenster“ (Scheinbefund): gemessen wird am Anfang des Rollbereichs, das Bild zeigt den gerollten Stand
          const rollbereich = page.getByTestId('dialog-surface-body');
          const mitAnsicht = (await rollbereich.count()) > 0;
          const gerollt = mitAnsicht ? await rollbereich.evaluate((el) => { const stand = el.scrollTop; el.scrollTop = 0; return stand; }) : 0;
          expect(await hartBefunde(page, g.art), 'HART-Befunde von visual:metrics').toEqual([]);
          if (mitAnsicht) { await rollbereich.evaluate((el, stand) => { el.scrollTop = stand; }, gerollt); }
          const ordner = process.env.OFFENE_PUNKTE_BILDER ?? join(testInfo.outputDir, 'bilder');
          mkdirSync(ordner, { recursive: true });
          await page.screenshot({ path: join(ordner, `${szene.id}-${g.name}-${thema}.png`), animations: 'disabled' });
        });
      }
    }
  }
});
