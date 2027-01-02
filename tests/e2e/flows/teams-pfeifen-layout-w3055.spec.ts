/**
 * @W3-055, @SL-187, @ZP-122: Die Schiedsrichter-Zeile („Teams pfeifen“, Name mit 47 Zeichen) und das Menü ⋮ verschieben nichts.
 * - Cockpit im laufenden Spiel: Tafel und Tasten stehen dort, wo sie ohne die Zeile stehen.
 * - Finalrunde am Handy: die Zeile steht für sich unter der Uhrzeit.
 * - Spielplan am PC: das Menü ⋮ liegt in der Zeile der Uhrzeit, ganz rechts, auch in der Finalrunden-Tabelle.
 */
import type { Locator, Page } from '@playwright/test';
import { ID, NAMEN, anAnfangRollen, anpfeifen, cup } from '../helpers/laptopCup';
import { expect, test } from '../helpers/test-fixtures';

const LANG = 'Sportfreunde Oberweiler-Niederstetten 1919 e.V.';
const MIT_LANGEM = [NAMEN[0], NAMEN[1], LANG, NAMEN[3]];
const FINALE = '00000000-0000-4000-8000-000000000999';
const TASTEN = ['goal-button-home', 'foul-button-home', 'penalty-button-home', 'card-button-home', 'goal-button-away', 'foul-button-away', 'penalty-button-away', 'card-button-away'];

/** „Teams pfeifen“: Team 3 (langer Name) pfeift das erste Spiel und das Finale. */
function turnier({ felder = 1, gruppen = 1 }: { felder?: number; gruppen?: number } = {}) {
  const basis = cup({ namen: MIT_LANGEM, felder });
  const gruppe = (i: number): string => (gruppen === 2 && i % 2 === 1 ? 'B' : 'A');
  const finale = {
    ...basis.matches[0], id: FINALE, matchNumber: 7, round: 7, phase: 'final', finalType: 'final', label: 'Finale', isFinal: true, referee: 3,
    group: undefined, scheduledTime: basis.matches[0].scheduledTime.replace(/T\d\d:\d\d/, 'T12:00'),
  };
  return {
    ...basis,
    numberOfGroups: gruppen,
    refereeConfig: { mode: 'teams' },
    finals: { enabled: true },
    teams: basis.teams.map((team, i) => ({ ...team, group: gruppe(i) })),
    matches: [...basis.matches.map((match, i) => ({ ...match, group: gruppe(i), ...(i === 0 ? { referee: 3 } : {}) })), finale],
  };
}

/** Ober- und Unterkante von Tafel und Tasten. */
const kanten = async (page: Page): Promise<string[]> => {
  const maße: string[] = [];
  for (const id of ['scoreboard', ...TASTEN]) {
    const box = await page.getByTestId(id).boundingBox();
    if (!box) { throw new Error(`${id} nicht sichtbar`); }
    maße.push(`${id} ${String(Math.round(box.y))}–${String(Math.round(box.y + box.height))}`);
  }
  return maße;
};

const kasten = async (ziel: Locator): Promise<{ x: number; y: number; width: number; height: number }> => {
  const box = await ziel.boundingBox();
  if (!box) { throw new Error('nicht sichtbar'); }
  return box;
};

test.beforeEach(({ viewport }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop' || viewport === null, 'die Tests setzen ihre Fenstergrößen selbst');
});

for (const [breite, hoehe] of [[1024, 768], [1180, 820], [390, 844], [360, 640]] as const) {
  test(`@W3-055 @SL-187 Cockpit ${String(breite)}×${String(hoehe)}: die Schiedsrichter-Zeile verschiebt keine Taste`, async ({ page, seedIndexedDB }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await seedIndexedDB({ tournaments: [turnier()] });
    await anpfeifen(page);
    await anAnfangRollen(page);
    const zeile = page.locator('[data-testid^="referee-of-cockpit-"]');
    await expect(zeile).toHaveText(`Schiedsrichter: ${LANG}`);
    if (breite >= 1024) { await expect(zeile).toBeInViewport({ ratio: 1 }); }
    const mit = await kanten(page);
    await zeile.evaluate((el) => { (el.closest('p') ?? el).style.display = 'none'; });
    expect(mit).toEqual(await kanten(page));
  });
}

for (const breite of [360, 390, 430]) {
  test(`@W3-055 Finalrunde am Handy (${String(breite)} px): die Schiedsrichter-Zeile steht für sich unter der Uhrzeit`, async ({ page, seedIndexedDB }) => {
    await page.setViewportSize({ width: breite, height: 844 });
    await seedIndexedDB({ tournaments: [turnier()] });
    await page.goto(`/#/tournament/${ID}/schedule`);
    const karte = page.getByTestId(`final-card-${FINALE}`);
    const zeile = karte.getByTestId(`referee-of-${FINALE}`);
    await expect(zeile).toHaveText(`Schiedsrichter: ${LANG}`);
    const kopf = await kasten(karte.locator('> div').first());
    expect((await kasten(zeile)).y).toBeGreaterThanOrEqual(kopf.y + kopf.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

/** Das Menü ⋮ liegt in der Zeile der Uhrzeit (gleiche Mitte), ganz rechts und mindestens 44 px groß. */
async function menueInDerZeile(zeile: Locator, uhrzeit: Locator, menue: Locator): Promise<void> {
  const [z, u, m] = [await kasten(zeile), await kasten(uhrzeit), await kasten(menue)];
  const mitte = m.y + m.height / 2;
  expect(mitte, 'Menü in der Zeile der Uhrzeit').toBeGreaterThan(u.y);
  expect(mitte, 'Menü in der Zeile der Uhrzeit').toBeLessThan(u.y + u.height);
  expect(z.x + z.width - (m.x + m.width), 'nicht abgeschnitten').toBeGreaterThanOrEqual(0);
  expect(z.x + z.width - (m.x + m.width), 'kein leerer Platz rechts').toBeLessThanOrEqual(18);
  expect(Math.min(m.width, m.height)).toBeGreaterThanOrEqual(44);
}

for (const breite of [1024, 1440]) {
  for (const felder of [1, 2]) {
    for (const gruppen of [1, 2]) {
      test(`@ZP-122 Spielplan ${String(breite)} px, ${String(felder)} Feld(er), ${String(gruppen)} Gruppe(n): Menü ⋮ in der Zeile des Spiels`, async ({ page, seedIndexedDB }) => {
        await page.setViewportSize({ width: breite, height: 900 });
        await seedIndexedDB({ tournaments: [turnier({ felder, gruppen })] });
        await page.goto(`/#/tournament/${ID}/schedule`);
        for (const i of [0, 1]) {
          const id = cup().matches[i].id;
          const uhrzeit = page.getByTestId(`match-row-time-${id}`);
          const zeile = page.getByRole('article').filter({ has: uhrzeit });
          await menueInDerZeile(zeile, uhrzeit, page.locator(`[data-testid="match-menu-${id}"]:visible`));
        }
        // Spiel 4 (kurze Namen, ohne Schiedsrichter): einzeilig, darunter bleibt kein leerer Streifen
        const kurz = page.getByRole('article').filter({ has: page.getByTestId(`match-row-time-${cup().matches[3].id}`) });
        expect((await kasten(kurz)).height).toBeLessThanOrEqual(72);

        const menue = page.locator(`[data-testid="match-menu-${FINALE}"]:visible`);
        const finalzeile = page.locator('.final-stage-schedule tbody tr').filter({ has: menue });
        await menueInDerZeile(finalzeile, finalzeile.locator('td').nth(2), menue);
      });
    }
  }
}
