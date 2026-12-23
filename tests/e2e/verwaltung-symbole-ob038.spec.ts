/**
 * @OB-038, aus den Beispielen „das Menü der Verwaltung (Seitenleiste und Liste am Handy)“, „den Seitenkopf eines Bereichs der
 * Verwaltung“ und „den Punkt Gefahrenbereich“ (docs/anforderungen/2026-10-02_oberflaeche.md). Gast ohne Server.
 */
import type { Locator, Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';

const ID = 'e2e-symbole';
const TEAMS = ['FC Nord', 'SV Süd', 'DJK Berg', 'TSV Ost'].map((name, i) => ({ id: `00000000-0000-4000-8000-0000000008${i + 10}`, name, group: 'A' }));
const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;
const BEREICHE = ['dashboard', 'activity-log', 'exports', 'team-helpers', 'sponsors', 'settings', 'match-cockpit', 'visibility', 'metadata', 'danger-zone'];

function cup() {
  const date = new Date().toISOString().split('T')[0];
  return {
    id: ID, status: 'published', publishedAt: new Date().toISOString(), sport: 'football', sportId: 'football-indoor',
    tournamentType: 'classic', mode: 'classic', numberOfFields: 1, numberOfTeams: 4, numberOfGroups: 1, groupSystem: 'roundRobin',
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gameDuration: 10, breakDuration: 2,
    placementLogic: ['points'], finals: { enabled: false }, resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'Hallencup Symbole', ageClass: 'U12', date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00',
    location: { name: 'Test-Halle' }, teams: TEAMS, matches: [],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

const zeichnung = (symbol: Locator) => symbol.locator('svg').evaluate((svg) => svg.innerHTML);

async function oeffne(page: Page, seed: (data: Record<string, unknown>) => Promise<void>, pfad: string): Promise<void> {
  await seed({ tournaments: [cup()] });
  await page.goto(`/#/tournament/${ID}/admin${pfad}`);
}

test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop', 'setzt das Fenster selbst'); });

for (const [breite, hoehe] of [[820, 1180], [1440, 900]] as const) {
  test(`@OB-038 ${breite} × ${hoehe}: Seitenleiste mit gezeichneten Symbolen, Wörter auf einer Linie, Seitenkopf wie im Menü`, async ({ page, seedIndexedDB }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await oeffne(page, seedIndexedDB, '/dashboard');
    const leiste = page.getByTestId('admin-seitenleiste');
    await expect(leiste).toBeVisible({ timeout: 15000 });
    expect(await leiste.innerText()).not.toMatch(EMOJI);
    const wortAnfaenge = new Set<number>();
    for (const id of BEREICHE) {
      const symbol = leiste.getByTestId(`admin-symbol-${id}`);
      await expect(symbol.locator('svg')).toBeVisible();
      const wort = symbol.locator('xpath=ancestor::button/span[2]');
      // der aktive Punkt rückt um seine Randlinie nach links (margin -3px + border 3px): gemessen wird das Wort, nicht die Taste
      wortAnfaenge.add(Math.round((await wort.boundingBox())?.x ?? -1));
    }
    expect([...wortAnfaenge]).toHaveLength(1);
    for (const id of BEREICHE) {
      const menue = leiste.getByTestId(`admin-symbol-${id}`);
      const soll = await zeichnung(menue);
      await menue.locator('xpath=ancestor::button').click();
      const kopf = page.getByRole('heading', { level: 1 }).getByTestId(`admin-symbol-${id}`);
      await expect(kopf).toBeVisible();
      expect(await zeichnung(kopf), id).toBe(soll);
      expect(await page.getByRole('heading', { level: 1 }).innerText(), id).not.toMatch(EMOJI);
    }
  });
}

test('@OB-038 Handy 390 × 844: die Liste hat je Bereich ein gezeichnetes Symbol, Gefahrenbereich das Warndreieck in Gefahr-Farbe', async ({ page, seedIndexedDB }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await oeffne(page, seedIndexedDB, '');
  const erstes = page.getByTestId('admin-symbol-dashboard');
  await expect(erstes).toBeVisible({ timeout: 15000 });
  const wortAnfaenge = new Set<number>();
  for (const id of BEREICHE) {
    const symbol = page.getByTestId(`admin-symbol-${id}`);
    await expect(symbol.locator('svg')).toBeVisible();
    const taste = symbol.locator('xpath=ancestor::button');
    expect(await taste.innerText(), id).not.toMatch(EMOJI);
    wortAnfaenge.add(Math.round((await taste.locator(':scope > div').boundingBox())?.x ?? -1));
  }
  expect([...wortAnfaenge]).toHaveLength(1);
  const gefahr = page.getByTestId('admin-symbol-danger-zone');
  const [farbe, gefahrFarbe] = await gefahr.evaluate((el) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--color-error)';
    document.body.appendChild(probe);
    const soll = getComputedStyle(probe).color;
    probe.remove();
    return [getComputedStyle(el).color, soll];
  });
  expect(farbe).toBe(gefahrFarbe);
  // „eine allgemein bekannte Aktion wie Zurück – einen Namen für Vorlesehilfen“: im Bereich steht nur der Winkel
  await gefahr.locator('xpath=ancestor::button').click();
  await expect(page.getByRole('button', { name: 'Zurück zur Übersicht' })).toBeVisible();
});
