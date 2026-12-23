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

test('@OB-038 1440 × 900: nach dem Wechseln bleibt an keinem abgewählten Punkt ein Strich, alle Wörter stehen auf einer Linie', async ({ page, seedIndexedDB }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await oeffne(page, seedIndexedDB, '/dashboard');
  const leiste = page.getByTestId('admin-seitenleiste');
  await expect(leiste).toBeVisible({ timeout: 15000 });
  const stand = () => leiste.locator('button[aria-current], button:has([data-testid^="admin-symbol-"])').evaluateAll((tasten) =>
    tasten.map((t) => {
      const stil = getComputedStyle(t);
      return {
        gewaehlt: t.getAttribute('aria-current') === 'page',
        rand: `${stil.borderLeftWidth} ${stil.borderLeftStyle} ${stil.borderLeftColor}`,
        wort: Math.round(t.querySelectorAll(':scope > span')[1].getBoundingClientRect().x),
      };
    }));
  // vor und zurück, mehrfach, auch in den abgesetzten Gefahrenbereich
  for (const id of ['exports', 'dashboard', 'metadata', 'exports', 'danger-zone', 'dashboard', 'sponsors']) {
    await leiste.getByTestId(`admin-symbol-${id}`).locator('xpath=ancestor::button').click();
    await expect(page.getByRole('heading', { level: 1 }).getByTestId(`admin-symbol-${id}`)).toBeVisible();
    // der Rand blendet beim Abwählen weich aus: erst den ausgeblendeten Stand abwarten
    await expect.poll(async () => [...new Set((await stand()).filter((t) => !t.gewaehlt).map((t) => t.rand))], { message: id })
      .toEqual(['3px solid rgba(0, 0, 0, 0)']);
    const tasten = await stand();
    expect(tasten.filter((t) => !t.gewaehlt).length, id).toBe(tasten.length - 1);
    expect([...new Set(tasten.map((t) => t.wort))], id).toHaveLength(1);
  }
});

test('@OB-038 1440 × 900 im Kontrastmodus: nur der gewählte Punkt hat einen sichtbaren Strich, die Wörter bleiben stehen', async ({ page, seedIndexedDB }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await oeffne(page, seedIndexedDB, '/dashboard');
  const leiste = page.getByTestId('admin-seitenleiste');
  await expect(leiste).toBeVisible({ timeout: 15000 });
  const stand = () => leiste.locator('button:has([data-testid^="admin-symbol-"])').evaluateAll((tasten) => {
    const probe = document.createElement('span');
    probe.style.color = 'Canvas';
    document.body.appendChild(probe);
    const hintergrund = getComputedStyle(probe).color;
    probe.remove();
    return tasten.map((t) => ({
      id: t.querySelector('[data-testid^="admin-symbol-"]')?.getAttribute('data-testid'),
      strich: getComputedStyle(t).borderLeftColor !== hintergrund,
      wort: Math.round(t.querySelectorAll(':scope > span')[1].getBoundingClientRect().x),
    }));
  });
  const wortAnfaenge = new Set<number>();
  for (const id of ['dashboard', 'exports', 'danger-zone', 'dashboard']) {
    await leiste.getByTestId(`admin-symbol-${id}`).locator('xpath=ancestor::button').click();
    await expect(page.getByRole('heading', { level: 1 }).getByTestId(`admin-symbol-${id}`)).toBeVisible();
    await expect.poll(async () => (await stand()).filter((t) => t.strich).map((t) => t.id), { message: id }).toEqual([`admin-symbol-${id}`]);
    for (const t of await stand()) {wortAnfaenge.add(t.wort);}
  }
  expect([...wortAnfaenge]).toHaveLength(1);
});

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
    // am Zeilenende der gezeichnete Winkel nach rechts, kein Pfeilzeichen
    await expect(taste.locator('svg path[d="m9 18 6-6-6-6"]'), id).toHaveCount(1);
    expect(await taste.innerText(), id).not.toContain('→');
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
  // @OB-022: die Zurück-Taste der Liste ist mindestens 44 × 44
  await page.getByRole('button', { name: 'Zurück zur Übersicht' }).click();
  const zurueck = await page.getByRole('button', { name: 'Zurück zum Turnier' }).boundingBox();
  expect(Math.min(zurueck?.width ?? 0, zurueck?.height ?? 0)).toBeGreaterThanOrEqual(44);
});
