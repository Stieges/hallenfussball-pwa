/**
 * E2E (lokal, gespeicherte Saat) @ZM-139 / @ZM-145 – Hallenmonitor und Zuschauer-Seite folgen der eingestellten Zählrichtung der Uhr.
 * „rückwärts“ (Vorgabe) zeigt die Restzeit, der Zeitbalken leert sich; „vorwärts“ zeigt die gespielte Zeit, der Balken füllt sich.
 * Beide Richtungen mit denselben Daten und feststehender Zeit. Bilder nur mit `ZM139_BILDER=<Ordner>`.
 */
import { writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
// @ts-expect-error – .mjs ohne Typen; derselbe Lader wie bei `npm run visual:metrics --saat`
import { installiereSaat, leseSaat } from '../../../scripts/visual-metrics/saat/lader.mjs';
import { animationenFertig } from '../helpers/animationenFertig';
import { anpfeifen, cup } from '../helpers/laptopCup';

const START = new Date('2026-03-14T09:30:00.000Z');
const FINALE = '00000003-0000-4000-8000-000000000016';
const BILDER = process.env.ZM139_BILDER ?? '';

type Richtung = 'countdown' | 'elapsed';
const ERFUNDEN: Record<string, string> = { 'TSV Fridolfing': 'FC Nordstadt', 'SG Taching/Tengling': 'SV Westpark Süd' };
interface SaatDatei { datenbanken: Array<{ store: string; eintraege: { tournaments?: Array<Record<string, unknown>> } }> }

function saatMit(name: string, richtung: Richtung): SaatDatei {
  const saat = structuredClone(leseSaat(name)) as SaatDatei;
  for (const db of saat.datenbanken) {
    for (const t of db.eintraege.tournaments ?? []) {
      // erfundene Namen für die Bilder
      for (const team of (t.teams as Array<{ name: string }> | undefined) ?? []) { team.name = ERFUNDEN[team.name] ?? team.name; }
      t.matchCockpitSettings = { ...(t.matchCockpitSettings as Record<string, unknown> | undefined), timerDirection: richtung };
    }
  }
  return saat;
}

async function bild(page: Page, name: string): Promise<void> {
  if (BILDER !== '') { await animationenFertig(page); writeFileSync(`${BILDER}/${name}.png`, await page.screenshot()); }
}

const sekunden = (text: string): number => {
  const [m, s] = (/(\d+):(\d\d)/.exec(text) ?? []).slice(1).map(Number);
  return m * 60 + s;
};

test.describe('@ZM-139 Zählrichtung auf den Sichten', () => {
  test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop', 'setzt das Fenster selbst'); });

  test('@ZM-139 @ZM-145 Hallenmonitor: „vorwärts“ zeigt die gespielte Zeit, der Balken füllt sich', async ({ browser, baseURL }) => {
    const lies = async (richtung: Richtung): Promise<{ zeit: number; anteil: number }> => {
      const kontext = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
      try {
        const page = await kontext.newPage();
        await page.clock.setFixedTime(START);
        await installiereSaat(kontext, saatMit('monitor-halle', richtung));
        await page.goto('/#/display/halle-laeuft/mon-fern?rand=0');
        await expect(page.getByTestId('monitor-clock')).toBeVisible({ timeout: 25000 });
        await page.waitForFunction(() => document.fonts.status === 'loaded');
        const zeit = sekunden(await page.getByTestId('monitor-clock').innerText());
        const anteil = Number(await page.getByTestId('monitor-zeitbalken').getAttribute('data-anteil'));
        await bild(page, `monitor-1920-${richtung}`);
        return { zeit, anteil };
      } finally { await kontext.close(); }
    };
    const rueckwaerts = await lies('countdown');
    const vorwaerts = await lies('elapsed');
    // gespielt + Restzeit = Spielzeit (ganze Minuten), Balkenanteile ergänzen sich zu 1
    expect((rueckwaerts.zeit + vorwaerts.zeit) % 60).toBe(0);
    expect(vorwaerts.zeit).not.toBe(rueckwaerts.zeit);
    expect(vorwaerts.anteil + rueckwaerts.anteil).toBeCloseTo(1, 2);
  });

  test('@ZM-139 Zuschauer-Seite am Handy: Spielkarte zeigt je Richtung Restzeit oder gespielte Zeit', async ({ browser, baseURL }) => {
    const lies = async (richtung: Richtung): Promise<number> => {
      const kontext = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
      try {
        const page = await kontext.newPage();
        await page.clock.setFixedTime(START);
        await installiereSaat(kontext, saatMit('hallencup-messlauf', richtung));
        await page.goto('/#/live/MESS26');
        const karte = page.locator(`[data-testid="final-card-${FINALE}"]`);
        await expect(karte.getByTestId('match-clock')).toBeAttached({ timeout: 25000 });
        await bild(page, `zuschauer-390-kopf-${richtung}`);
        await karte.scrollIntoViewIfNeeded();
        await bild(page, `zuschauer-390-karte-${richtung}`);
        return sekunden(await karte.getByTestId('match-clock').innerText());
      } finally { await kontext.close(); }
    };
    const restzeit = await lies('countdown');
    const gespielt = await lies('elapsed');
    // Finale läuft seit 320 s bei 10 Minuten Spielzeit
    expect(restzeit).toBe(280);
    expect(gespielt).toBe(320);
  });

  for (const hoehe of [620, 800]) {
    test(`@SL-198 Laptop-Cockpit 1280 × ${String(hoehe)}: Balken füllt sich, „Restzeit x“ in der größeren Schrift macht die Tafel nicht höher`, async ({ page, seedIndexedDB }) => {
      await page.clock.setFixedTime(START);
      await page.setViewportSize({ width: 1280, height: hoehe });
      await seedIndexedDB({ tournaments: [cup({ minuten: 9, perioden: 1, einstellungen: { timerDirection: 'elapsed' } })] });
      await anpfeifen(page);
      await page.clock.setFixedTime(new Date(START.getTime() + 220_000));
      const zeile = page.getByTestId('scoreboard-clock-sub');
      await expect(zeile).toHaveText('Restzeit 5:20');
      // @ZM-145: der Balken im Cockpit füllt sich wie am Monitor (3:40 von 9:00)
      expect(Number(await page.getByTestId('scoreboard-zeitbalken').getAttribute('data-anteil'))).toBeCloseTo(220 / 540, 2);
      const tafel = async (): Promise<number> => (await page.getByTestId('scoreboard').boundingBox())?.height ?? -1;
      await bild(page, `cockpit-1280x${String(hoehe)}-elapsed`);
      const mitMittlerer = await tafel();
      await zeile.evaluate((el) => { (el as HTMLElement).style.fontSize = 'var(--font-size-sm)'; });
      expect(mitMittlerer).toBeLessThanOrEqual(await tafel());
    });
  }
});
