/**
 * Statistik-Bericht mit Kapitelwahl unter „Exporte“ (@DR-065, @DR-067, @DR-070, @DR-073) im gebauten Stand, ohne Server
 * (Gast). Bilder (nur mit `STATISTIK_BILDER=<Ordner>`): Handy, Tablet, Computer, hell/dunkel.
 */
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { pdfNachKlick } from './helpers/pdfDownload';
import { neuLaden } from './helpers/neuLaden';

const ID = 'e2e-statistik-cup';
const ADRESSE = `/#/tournament/${ID}/admin/exports?bericht=statistik`;
const TEAMS = ['FC Nord', 'SV Süd', 'DJK Berg', 'TSV Ost'].map((name, i) => ({ id: `00000000-0000-4000-8000-0000000007${i + 10}`, name, group: 'A' }));
const PAIRS: Array<[number, number, number, number]> = [[0, 1, 6, 0], [2, 3, 2, 1], [0, 2, 1, 1], [1, 3, 0, 2]];

function cup(kidsMode: boolean) {
  const date = new Date().toISOString().split('T')[0];
  return {
    id: ID, status: 'published', publishedAt: new Date().toISOString(), sport: 'football', sportId: 'football-indoor',
    tournamentType: 'classic', mode: 'classic', numberOfFields: 1, numberOfTeams: 4, numberOfGroups: 1, groupSystem: 'roundRobin',
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gameDuration: 10, breakDuration: 2,
    placementLogic: ['points', 'goalDifference', 'goalsFor'], finals: { enabled: false }, isKidsTournament: kidsMode,
    hideScoresForPublic: kidsMode, hideRankingsForPublic: false, resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'Hallencup Statistik', ageClass: 'U12', date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00',
    location: { name: 'Test-Halle' }, teams: TEAMS,
    matches: PAIRS.map(([a, b, scoreA, scoreB], i) => ({
      id: `00000000-0000-4000-8000-0000000008${i + 10}`, matchNumber: i + 1, round: i + 1, field: 1, group: 'A', phase: 'groupStage',
      slotA: { kind: 'team', teamId: TEAMS[a].id }, slotB: { kind: 'team', teamId: TEAMS[b].id }, matchStatus: 'finished', scoreA, scoreB,
      scheduledTime: `${date}T10:${String(i * 12).padStart(2, '0')}:00.000Z`,
    })),
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

const kasten = (page: Page, kapitel: string) => page.getByTestId(`statistik-kapitel-${kapitel}`);
const taste = (page: Page) => page.getByTestId('statistik-pdf-erstellen');
const VORAUSWAHL = ['numbers', 'placement', 'scorers', 'fairPlay'];

/** `stelleHer` stellt den Zustand nach jedem Größenwechsel wieder her: beim Wechsel Handy ↔ Computer baut die App die Verwaltung neu auf. */
async function bild(page: Page, name: string, stelleHer: () => Promise<void> = async () => undefined): Promise<void> {
  const dir = process.env.STATISTIK_BILDER;
  if (!dir) { return; }
  for (const [geraet, width, height] of [['handy', 390, 844], ['tablet', 820, 1180], ['desktop', 1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await neuLaden(page);
    await expect(taste(page)).toBeVisible();
    await stelleHer();
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.waitForTimeout(500); // Übergänge der Farben abwarten (nur für Bilder)
      await page.screenshot({ path: `${dir}/${name}-${geraet}-${scheme}.png` });
    }
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

async function saat(page: Page, seed: (data: Record<string, unknown>) => Promise<void>, kidsMode = false): Promise<void> {
  await seed({ tournaments: [cup(kidsMode)] });
  await expect(page.getByText('Hallencup Statistik').first()).toBeVisible({ timeout: 15000 });
}

test.describe('Statistik-Bericht: Kapitelwahl', () => {
  test('@DR-065 Exporte → Statistik-Bericht: Vorauswahl, PDF-Datei beginnt mit %PDF-, Zurück führt zu den Exporten', async ({ page, seedIndexedDB }) => {
    await saat(page, seedIndexedDB);
    await page.goto(`/#/tournament/${ID}/admin/exports`);
    await page.getByRole('button', { name: /Statistik-Bericht|Statistics report/ }).first().click();
    await page.getByTestId('statistik-bericht-oeffnen').click();
    await expect(page).toHaveURL(/bericht=statistik/);
    for (const kapitel of VORAUSWAHL) { await expect(kasten(page, kapitel)).toBeChecked(); }
    for (const kapitel of ['records', 'cleanSheets', 'shootouts']) { await expect(kasten(page, kapitel)).not.toBeChecked(); }
    await bild(page, 'vorauswahl');

    const download = page.waitForEvent('download');
    await taste(page).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('Hallencup_Statistik_Statistik.pdf');
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(await file.path()).subarray(0, 5).toString()).toBe('%PDF-');
    await expect(page.getByTestId('statistik-meldung')).toBeVisible();

    await page.goBack();
    await expect(page.getByTestId('statistik-bericht')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Statistik-Bericht|Statistics report/ }).first()).toBeVisible();
  });

  test('@DR-065 gewählte Kapitel stehen im PDF, abgewählte nicht', async ({ page, seedIndexedDB }) => {
    await saat(page, seedIndexedDB);
    await page.goto(ADRESSE);
    for (const kapitel of ['numbers', 'placement', 'scorers']) { await kasten(page, kapitel).click(); }
    await kasten(page, 'records').click();
    const { pages } = await pdfNachKlick(page, 'statistik-pdf-erstellen');
    const text = pages.flatMap(p => p.texts.map(t => t.str)).join('\n');
    expect(text).toContain('Fair-Play-Tabelle');
    expect(text).toContain('Rekorde');
    expect(text).not.toContain('Turnier in Zahlen');
    expect(text).not.toContain('Endplatzierung');
  });

  test('@DR-067 die Auswahl bleibt nach dem Neuladen', async ({ page, seedIndexedDB }) => {
    await saat(page, seedIndexedDB);
    await page.goto(ADRESSE);
    await kasten(page, 'records').click();
    await kasten(page, 'shootouts').click();
    await pdfNachKlick(page, 'statistik-pdf-erstellen');
    await neuLaden(page);
    await expect(kasten(page, 'records')).toBeChecked();
    await expect(kasten(page, 'shootouts')).toBeChecked();
    await expect(kasten(page, 'cleanSheets')).not.toBeChecked();
  });

  test('@DR-070 Kindermodus: Torschützenliste nicht vorausgewählt', async ({ page, seedIndexedDB }) => {
    await saat(page, seedIndexedDB, true);
    await page.goto(ADRESSE);
    await expect(kasten(page, 'scorers')).not.toBeChecked();
    await expect(kasten(page, 'fairPlay')).toBeChecked();
    await bild(page, 'kindermodus');
  });

  test('@DR-073 alles abwählen: Taste gesperrt, Hinweis sichtbar', async ({ page, seedIndexedDB }) => {
    await saat(page, seedIndexedDB);
    await page.goto(ADRESSE);
    const alleAb = async (): Promise<void> => {
      for (const kapitel of VORAUSWAHL) { await kasten(page, kapitel).click(); }
      await expect(taste(page)).toBeDisabled();
      await expect(page.getByTestId('statistik-hinweis-leer')).toBeVisible();
    };
    await alleAb();
    await bild(page, 'leer', alleAb);
  });

  test('@DR-073 am Computer (1280×600) ist „PDF erstellen“ ohne Scrollen im Bild und bleibt es; das letzte Kästchen ist nicht verdeckt', async ({ page, seedIndexedDB }) => {
    await saat(page, seedIndexedDB);
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto(ADRESSE);
    await expect(taste(page)).toBeInViewport({ ratio: 1 });
    expect((await taste(page).boundingBox())?.height).toBeGreaterThanOrEqual(56);
    // Rad über der Inhaltsspalte: die Seitenleiste ist bei dieser Höhe selbst rollbar (@OB-094) und nähme es sonst für das Menü
    await page.mouse.move(700, 300);
    await page.mouse.wheel(0, 2000);
    await expect(taste(page)).toBeInViewport({ ratio: 1 });
    const leiste = await page.getByTestId('statistik-leiste').boundingBox();
    const letztes = await kasten(page, 'shootouts').boundingBox();
    expect(leiste).not.toBeNull();
    expect((letztes?.y ?? 0) + (letztes?.height ?? 0)).toBeLessThanOrEqual(leiste?.y ?? 0);
    // Die Leiste liegt in der Inhaltsspalte, nicht über der Seitenleiste (240 px)
    expect(leiste?.x).toBeGreaterThanOrEqual(240);
    expect((leiste?.x ?? 0) + (leiste?.width ?? 0)).toBeLessThanOrEqual(1280);
  });

  test('@DR-073 am Seitenende verdeckt die feste Leiste Impressum und Datenschutz nicht (@RE-001)', async ({ page, seedIndexedDB }) => {
    await saat(page, seedIndexedDB);
    await page.goto(ADRESSE);
    await expect(taste(page)).toBeInViewport({ ratio: 1 });
    for (const id of ['footer-impressum-link', 'footer-datenschutz-link']) {
      const link = page.getByTestId(id);
      await link.scrollIntoViewIfNeeded();
      await page.mouse.wheel(0, 2000);
      // `trial`: Playwright prüft, ob der Klick den Link träfe (nichts darüber), ohne ihn auszuführen.
      await link.click({ trial: true });
    }
    await expect(taste(page)).toBeInViewport({ ratio: 1 });
  });
});
