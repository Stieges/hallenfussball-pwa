/**
 * E2E: Tafel des Live-Cockpits im Ablauf Vor Anpfiff → Live → Pause → Weiter → Abpfiff (Cockpit 2.4/2.5, T2-UI (b)).
 *
 * Szenarien: @SL-001 (Anpfiff startet die Uhr im ersten Abschnitt), @SL-004 (angehaltene Uhr steht), @SL-009/@SL-073
 * (Abpfiff auch ohne Ton sichtbar), @SL-064 (Meldezeile verdeckt Uhr und Stand nicht), @OB-021 (kein schwebender
 * Hinweis über Bedienelementen; C-COCKPIT-SOUNDHINWEIS-VERDECKT).
 */

import { test, expect } from '../helpers/test-fixtures';
import { mitSpielplan } from '../helpers/seedMatches';

import { abpfiffHalten } from '../helpers/abpfiff';
/**
 * Generate a future date string (tomorrow) in YYYY-MM-DD format
 * This ensures tournaments are categorized as "upcoming" not "finished"
 */
function getFutureDate(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return tomorrow.toISOString().split('T')[0];
}

/**
 * Create test tournament with dynamic future date
 * Must be called fresh each time to get current date
 */
function createTestTournament(einstellungen?: Record<string, unknown>) {
  const futureDate = getFutureDate();
  return mitSpielplan({
    id: 'e2e-test-tournament',
    status: 'published',
    sport: 'football',
    sportId: 'football-indoor', // Pflichtfeld im TournamentSchema (A-08f3b2)
    tournamentType: 'classic',
    mode: 'classic',
    numberOfFields: 1,
    numberOfTeams: 4,
    numberOfGroups: 1,
    groupSystem: 'roundRobin',
    groupPhaseGameDuration: 10,
    groupPhaseBreakDuration: 2,
    gameDuration: 10,
    breakDuration: 2,
    placementLogic: ['points', 'goalDifference', 'goalsFor'],
    finals: { enabled: false },
    isKidsTournament: false,
    hideScoresForPublic: false,
    hideRankingsForPublic: false,
    resultMode: 'goals',
    pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'E2E Test Turnier',
    ageClass: 'U12',
    date: futureDate,
    timeSlot: '10:00 - 14:00',
    startDate: futureDate,
    startTime: '10:00',
    location: { name: 'Test-Halle' },
    // Spielregeln, die ein Test selbst braucht (Testdaten); ohne Angabe gelten die Vorgaben eines neuen Turniers
    ...(einstellungen ? { matchCockpitSettings: einstellungen } : {}),
    // Team-IDs als UUID (TeamIdSchema seit A-01)
    teams: [
      { id: '00000000-0000-4000-8000-0000000000e1', name: 'FC Test A' },
      { id: '00000000-0000-4000-8000-0000000000e2', name: 'FC Test B' },
      { id: '00000000-0000-4000-8000-0000000000e3', name: 'FC Test C' },
      { id: '00000000-0000-4000-8000-0000000000e4', name: 'FC Test D' },
    ],
    // matches: die Spiele erzeugt `mitSpielplan` (die Verwaltung erzeugt beim Öffnen keinen Plan, @W5-042)
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

/** Die Zeile mit „Spiel n“ und der gespielten Zeit: am Laptop die Kopfzeile der Tafel (@SL-180), sonst die Zeile unter der Uhr */
const UHR_ZEILE = '[data-testid="scoreboard-kopf-text"], [data-testid="scoreboard-clock-sub"]';

test.describe('Cockpit-Tafel', () => {
  test.beforeEach(async ({ page, seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name.includes('iPhone'), 'Skipping on iPhone due to Safe Area emulation issues');
    await seedIndexedDB({ tournaments: [createTestTournament()] });
    await expect(page.getByText('E2E Test Turnier')).toBeVisible({ timeout: 15000 });
    await page.getByText('E2E Test Turnier').click();
    await page.getByText('Live').first().click({ force: true });
    await expect(page.getByTestId('scoreboard')).toBeVisible({ timeout: 10000 });
  });

  test.afterEach(async ({ page }) => {
    try {
      await page.evaluate(() => { localStorage.removeItem('tournaments'); });
    } catch {
      // Ignore cleanup errors (e.g., when test was skipped and page is about:blank)
    }
  });

  test('Vor Anpfiff steht die Anstoßzeit nur bei der Uhr, der Abzeichen-Platz bleibt leer; Anpfiff macht die Tafel live', async ({ page }) => {
    // @SL-049/@SL-050, @OB-068: die Anstoßzeit steht einmal, bei der Uhr; der Platz des Abzeichens bleibt leer
    await expect(page.getByTestId('scoreboard-state')).toBeEmpty();
    if ((page.viewportSize()?.width ?? 1024) < 768) {
      // @SL-241: am Handy steht vor dem Anpfiff keine große Uhr, die Anstoßzeit und die Spielzeit stehen klein in der Zeile
      await expect(page.getByTestId('scoreboard-clock-rest')).toHaveCount(0);
      await expect(page.getByTestId('scoreboard-clock-sub')).toContainText(/Anstoß\s\d{1,2}:\d{2}/);
    } else {
      await expect(page.getByTestId('scoreboard-clock-rest')).toContainText(/\d{1,2}:\d{2}/);
      await expect(page.getByTestId('scoreboard-clock')).toContainText('Anstoß');
    }
    // Am Laptop steht „Spiel 1“ (bei einem Feld ohne Feld, @SL-243) in der Kopfzeile der Tafel (@SL-180), am Handy unter der Uhr
    await expect(page.locator(UHR_ZEILE).first()).toContainText(/Spiel\s\d+/);

    // @SL-001: der Anpfiff startet die Uhr; die Spielzeit läuft ab 0:00
    await page.getByTestId('match-start-button').click();
    await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
    await expect(page.locator(UHR_ZEILE).first()).toContainText(/(Spielzeit|Gespielt) 0:0\d/);
    await expect(page.getByTestId('scoreboard-clock')).toHaveAttribute('data-steht', 'false');
  });

  test('@SL-004 Pause hält die Uhr an und markiert sie, Weiter lässt sie weiterlaufen', async ({ page }) => {
    await page.getByTestId('match-start-button').click();
    await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
    await page.getByTestId('match-pause-button').click();
    await expect(page.getByTestId('scoreboard-clock')).toHaveAttribute('data-steht', 'true');
    // ERSETZT durch PR-06 (@AP-018): neben der angehaltenen Uhr steht „angehalten seit m:ss“ statt „Uhr steht“ (Zeit aus dem PAUSE-Ereignis)
    await expect(page.getByTestId('scoreboard-clock-label')).toContainText(/angehalten seit \d+:\d{2}/);
    await expect(page.getByTestId('scoreboard-rahmen')).toHaveAttribute('data-angehalten', 'true');
    const beiPause = await page.getByTestId('scoreboard-clock-rest').textContent();
    await page.waitForTimeout(2200);
    expect(await page.getByTestId('scoreboard-clock-rest').textContent()).toBe(beiPause);

    await page.getByRole('button', { name: 'Weiter' }).click();
    await expect(page.getByTestId('scoreboard-clock')).toHaveAttribute('data-steht', 'false');
    await expect(page.getByTestId('scoreboard-rahmen')).toHaveAttribute('data-angehalten', 'false');
    await expect(async () => {
      expect(await page.getByTestId('scoreboard-clock-rest').textContent()).not.toBe(beiPause);
    }).toPass({ timeout: 5000 });
  });

  test('B1 die Tafel springt nicht: gleiche Höhe laufend, pausiert und nach Weiter (Spec § 7)', async ({ page }) => {
    await page.getByTestId('match-start-button').click();
    await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
    const hoehe = async () => Math.round((await page.getByTestId('scoreboard').boundingBox())!.height);
    const laeuft = await hoehe();
    await page.getByTestId('match-pause-button').click();
    await expect(page.getByTestId('scoreboard-clock')).toHaveAttribute('data-steht', 'true');
    // ERSETZT durch PR-06 (@AP-018): neben der angehaltenen Uhr steht „angehalten seit m:ss“ statt „Uhr steht“ (Zeit aus dem PAUSE-Ereignis)
    await expect(page.getByTestId('scoreboard-clock-label')).toContainText(/angehalten seit \d+:\d{2}/);
    await expect(page.getByTestId('scoreboard-rahmen')).toHaveAttribute('data-angehalten', 'true');
    expect(await hoehe()).toBe(laeuft);
    await page.getByRole('button', { name: 'Weiter' }).click();
    await expect(page.getByTestId('scoreboard-clock')).toHaveAttribute('data-steht', 'false');
    expect(await hoehe()).toBe(laeuft);
  });

  test('@SL-064 @OB-021 nichts liegt fest über Uhr, Stand oder Bedienelementen: keine schwebenden Hinweise', async ({ page }) => {
    await page.getByTestId('match-start-button').click();
    await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
    // der frühere schwebende Hinweis „Sound für Spielende“ gibt es nicht mehr
    await expect(page.getByText('Sound für Spielende')).toHaveCount(0);
    // Meldung („Spiel angepfiffen“) steht in der Tafel: am Handy im Fluss, am Laptop blendet sie sich über die Kopfzeile ein (@SL-183) und schiebt nichts
    const zeile = page.getByTestId('notice-line');
    await expect(zeile).toContainText('Spiel angepfiffen');
    const lage = await zeile.evaluate((el) => {
      for (let n: HTMLElement | null = el as HTMLElement; n; n = n.parentElement) {
        if (['fixed', 'absolute'].includes(getComputedStyle(n).position)) { return getComputedStyle(n).position; }
      }
      return 'im Fluss';
    });
    const amLaptop = (await page.getByTestId('scoreboard-kopf-text').count()) > 0;
    expect(lage).toBe(amLaptop ? 'absolute' : 'im Fluss');
    // die Tafel läuft nie über ihre Breite hinaus (auch nicht mit Meldung) und überlagert nichts seitlich
    const breite = await page.getByTestId('scoreboard').evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth, rechts: el.getBoundingClientRect().right, fenster: window.innerWidth }));
    expect(breite.scroll).toBeLessThanOrEqual(breite.client);
    expect(breite.rechts).toBeLessThanOrEqual(breite.fenster);
    // Uhr und Stand sind sichtbar und frei (nichts darüber)
    await page.getByTestId('scoreboard').scrollIntoViewIfNeeded();
    for (const id of ['scoreboard-clock', 'scoreboard-box-links', 'scoreboard-box-rechts']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box).not.toBeNull();
      const oben = await page.evaluate(([x, y, ziel]) => {
        const el = document.elementFromPoint(x, y);
        return !!el && !!el.closest(`[data-testid="${ziel}"]`);
      }, [box!.x + box!.width / 2, box!.y + box!.height / 2, id] as const);
      expect(oben, `${id} ist verdeckt`).toBe(true);
    }
  });

  test('@OB-065 Cockpit 360×640 und 1280×800: das Abzeichen „Live“ trägt den Puls-Punkt und bleibt im Kopf der Tafel', async ({ page }) => {
    await page.getByTestId('match-start-button').click();
    const abzeichen = page.getByTestId('scoreboard-abzeichen');
    await expect(abzeichen).toHaveAttribute('data-state', 'live');
    await expect(abzeichen).toHaveText('Live');
    await expect(abzeichen).toHaveAttribute('data-pulse', 'true');
    await expect(abzeichen.getByTestId('match-status-badge-dot')).toBeAttached();
    for (const fenster of [{ width: 360, height: 640 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(fenster);
      // Beim Wechsel der Fenstergröße tauscht das Cockpit die Tafel (Handy ↔ Laptop): erst messen, wenn die neue Tafel steht
      await expect(async () => {
        await expect(abzeichen).toBeVisible();
        const box = await abzeichen.boundingBox();
        expect(box, `Abzeichen bei ${fenster.width}×${fenster.height}`).not.toBeNull();
        expect(box!.height).toBeGreaterThan(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(fenster.width);
      }).toPass({ timeout: 5000 });
    }
  });

  test('@SL-009 @SL-073 nach dem Abpfiff steht „Ende“ im Abzeichen der Tafel (@OB-065), das Spiel bleibt stehen (B-10a)', async ({ page }) => {
    await page.getByTestId('match-start-button').click();
    await expect(page.getByTestId('match-pause-button')).toBeVisible();
    await page.getByTestId('match-pause-button').click();
    await expect(page.getByTestId('match-resume-button')).toBeVisible();
    await abpfiffHalten(page);
    await expect(page.getByRole('alertdialog')).toHaveCount(0); // die Rückfrage ist beantwortet
    // nicht mehr „Ende oder Anstoß“: das abgepfiffene Spiel bleibt mit dem Endstand stehen (Befund C-COCKPIT-ENDSTAND-NACH-AUTOENDE)
    await expect(page.getByTestId('scoreboard-state')).toContainText('Ende');
    // @SL-240: am Handy steht „gespielt …“ in der Quittungszeile
    await expect(page.getByTestId('scoreboard-quittung')).toHaveText((page.viewportSize()?.width ?? 1024) < 768 ? /^Abgepfiffen · \d+:\d+ gespeichert · gespielt \d+:\d{2}( von \d+:\d{2})?$/ : /^Abgepfiffen · \d+:\d+ gespeichert$/);
    await expect(page.getByTestId('scoreboard-clock')).not.toContainText('Anstoß');
  });
});

/** @SL-034: die Meldung zur Foul-Grenze gibt es nur mit eingeschalteter Grenze; die Vorgabe eines neuen Turniers ist aus (@SL-101), das Testturnier setzt 5 selbst. */
test.describe('Cockpit-Tafel: Foul-Grenze 5 eingeschaltet', () => {
  test.beforeEach(async ({ page, seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name.includes('iPhone'), 'Skipping on iPhone due to Safe Area emulation issues');
    await seedIndexedDB({ tournaments: [createTestTournament({ foulLimit: 5 })] });
    await expect(page.getByText('E2E Test Turnier')).toBeVisible({ timeout: 15000 });
    await page.getByText('E2E Test Turnier').click();
    await page.getByText('Live').first().click({ force: true });
    await expect(page.getByTestId('scoreboard')).toBeVisible({ timeout: 10000 });
  });

  test.afterEach(async ({ page }) => {
    try {
      await page.evaluate(() => { localStorage.removeItem('tournaments'); });
    } catch {
      // Ignore cleanup errors (e.g., when test was skipped and page is about:blank)
    }
  });

  test('N1 die Foul-Grenze „5. Foul in dieser Halbzeit“ steht in der Meldezeile vollständig, ohne „…“, und die Tafel wächst nicht', async ({ page }) => {
    await page.getByTestId('match-start-button').click();
    await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
    const hoehe = async () => Math.round((await page.getByTestId('scoreboard').boundingBox())!.height);
    const vorher = await hoehe();
    for (let i = 0; i < 5; i += 1) { await page.getByTestId('foul-button-home').click(); }
    const zeile = page.getByTestId('notice-line');
    await expect(zeile).toContainText('5. Foul in dieser Halbzeit');
    const abgeschnitten = await zeile.evaluate((el) => {
      const text = el.querySelector('span:last-of-type') ?? el;
      return { ellipse: getComputedStyle(text as HTMLElement).textOverflow === 'ellipsis' && text.scrollWidth > (text as HTMLElement).clientWidth, hoch: el.scrollHeight > el.clientHeight + 1 };
    });
    expect(abgeschnitten).toEqual({ ellipse: false, hoch: false });
    expect(await hoehe()).toBe(vorher);
  });
});
