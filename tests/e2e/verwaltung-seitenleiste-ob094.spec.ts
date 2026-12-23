/**
 * @OB-094 Die Seitenleiste der Verwaltung reicht immer bis zum unteren Fensterrand – aus dem Gherkin in
 * docs/anforderungen/2026-10-02_oberflaeche.md (Tablet und Computer; am Handy gibt es keine Leiste). Gast ohne Server.
 */
import type { Locator, Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';

const ID = 'e2e-seitenleiste';
const TEAMS = ['FC Nord', 'SV Süd', 'DJK Berg', 'TSV Ost'].map((name, i) => ({ id: `00000000-0000-4000-8000-0000000009${i + 10}`, name, group: 'A' }));

function cup() {
  const date = new Date().toISOString().split('T')[0];
  return {
    id: ID, status: 'published', publishedAt: new Date().toISOString(), sport: 'football', sportId: 'football-indoor',
    tournamentType: 'classic', mode: 'classic', numberOfFields: 1, numberOfTeams: 4, numberOfGroups: 1, groupSystem: 'roundRobin',
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gameDuration: 10, breakDuration: 2,
    placementLogic: ['points'], finals: { enabled: false }, resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'Hallencup Leiste', ageClass: 'U12', date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00',
    location: { name: 'Test-Halle' }, teams: TEAMS, matches: [],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

const leiste = (page: Page): Locator => page.getByTestId('admin-seitenleiste');
const lage = (page: Page) => leiste(page).evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { oben: Math.round(r.top), unten: Math.round(r.bottom), fenster: window.innerHeight, seite: document.documentElement.scrollHeight };
});

async function oeffne(page: Page, seed: (data: Record<string, unknown>) => Promise<void>, bereich: string): Promise<void> {
  await seed({ tournaments: [cup()] });
  await page.goto(`/#/tournament/${ID}/admin/${bereich}`);
  await expect(leiste(page)).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop', 'setzt das Fenster selbst'); });

for (const [breite, hoehe] of [[820, 1180], [1440, 900]] as const) {
  test(`@OB-094 ${breite} × ${hoehe}: auf der kurzen Seite „Statistik-Bericht“ reicht die Leiste bis zum unteren Fensterrand`, async ({ page, seedIndexedDB }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await oeffne(page, seedIndexedDB, 'exports?bericht=statistik');
    await expect.poll(async () => { const l = await lage(page); return l.unten - l.fenster; }).toBe(0);
    expect((await lage(page)).oben).toBe(0);
  });

  test(`@OB-094 ${breite} × ${hoehe}: auf einer langen Seite bleibt die Leiste beim Scrollen stehen`, async ({ page, seedIndexedDB }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await oeffne(page, seedIndexedDB, 'settings');
    // die Seite wird künstlich sehr lang: so hängt die Prüfung nicht am Inhalt eines Bereichs
    await page.getByRole('heading', { level: 1 }).first().evaluate((el) => {
      const fuellung = document.createElement('div');
      fuellung.style.height = '3000px';
      el.parentElement?.parentElement?.appendChild(fuellung);
    });
    expect((await lage(page)).seite).toBeGreaterThan(hoehe + 2500);
    await page.evaluate(() => window.scrollTo(0, 1500));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1500);
    const l = await lage(page);
    expect(l.oben).toBe(0);
    expect(l.unten).toBe(l.fenster);
    await expect(leiste(page).getByRole('button').first()).toBeInViewport();
  });
}

for (const [breite, hoehe] of [[820, 1180], [1440, 900]] as const) {
  test(`@OB-094 ${breite} × ${hoehe}: ganz am Seitenende steht die Fußzeile unter der Leiste, die Leiste endet direkt darüber`, async ({ page, seedIndexedDB }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await oeffne(page, seedIndexedDB, 'settings');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const fuss = page.locator('footer');
    await expect(fuss).toBeInViewport({ ratio: 1 });
    await expect.poll(async () => Math.round((await lage(page)).unten - ((await fuss.boundingBox())?.y ?? 0))).toBe(0);
  });
}

test('@OB-094 Fenster niedriger als das Menü: das Menü rollt in der Leiste für sich', async ({ page, seedIndexedDB }) => {
  await page.setViewportSize({ width: 1440, height: 420 });
  await oeffne(page, seedIndexedDB, 'exports?bericht=statistik');
  const l = await lage(page);
  expect(l.unten).toBe(l.fenster);
  const letzter = leiste(page).getByRole('button').last();
  await expect(letzter).not.toBeInViewport();
  await letzter.evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
  await expect(letzter).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
