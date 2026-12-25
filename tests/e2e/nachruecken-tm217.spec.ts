/**
 * @TM-217 „Nachrücken statt doppelt“ im Browser. (1) Gast ohne Server: Halbfinale 1 läuft, Gruppe B wurde korrigiert – der
 * Dialog „Gruppe abschließen“ nennt den Nachrücker, danach steht kein Team doppelt im Spielplan. (2) Prüfstand
 * `offene-punkte.html?szene=nachruecken`: die Hinweise in der Liste. Handy und Laptop, hell und dunkel, HART-Messung.
 * Bilder: Ordner aus NACHRUECKEN_BILDER (sonst Testausgabe). NACHRUECKEN_VORHER=1 nimmt nur Bilder auf (alter Stand).
 */
import { test, expect } from './helpers/test-fixtures';
import { GERAETE, hartBefunde, speichereBild } from './helpers/hallentonPruefstand';
import { buildVisualTournament } from './visual/helpers';

const ID = 'tm217-nachruecken';
const VORHER = process.env.NACHRUECKEN_VORHER === '1';
const T = (n: number): string => `00000000-0000-4000-8000-0000000021${String(n).padStart(2, '0')}`;
const NAMEN = ['FC Nord', 'SV Süd', 'TSV West', 'SC Ost', 'SG Mitte', 'DJK Berg', 'VfB Ufer', 'TuS Tal'];
const [NORD, SUED, WEST, OST, MITTE, BERG, UFER, TAL] = NAMEN.map((_, i) => T(i + 1));
const ZEIT = '2026-03-14T09:00:00.000Z';

const gruppenspiel = (n: number, group: string, a: string, b: string) => ({
  id: `tm217-g${String(n)}`, round: n, field: 1, group, isFinal: false, phase: 'groupStage',
  slotA: { kind: 'team', teamId: a }, slotB: { kind: 'team', teamId: b },
  matchStatus: 'finished', status: 'FINISHED', scoreA: 2, scoreB: 1, scheduledTime: ZEIT, time: '09:00', finishedAt: '2026-03-14T10:00:00.000Z',
});
/** Jede Gruppe in der Reihenfolge der Liste: wer weiter vorne steht, gewinnt. */
const gruppe = (start: number, group: string, rang: string[]) =>
  rang.flatMap((a, i) => rang.slice(i + 1).map((b, j) => gruppenspiel(start + i * 4 + j, group, a, b)));

const rang = (group: string, r: number) => ({ kind: 'groupRank', group, rank: r });
const halbfinale = (n: 1 | 2, a: [string, string, number], b: [string, string, number], running: boolean) => ({
  id: `tm217-hf${String(n)}`, round: 20, field: n, isFinal: true, phase: 'semifinal', label: `${String(n)}. Halbfinale`,
  slotA: { kind: 'team', teamId: a[0], resolvedFrom: rang(a[1], a[2]) }, slotB: { kind: 'team', teamId: b[0], resolvedFrom: rang(b[1], b[2]) },
  originA: rang(a[1], a[2]), originB: rang(b[1], b[2]),
  matchStatus: running ? 'running' : 'scheduled', scheduledTime: ZEIT, time: '10:00',
});

/** Halbfinals wie vor der Korrektur besetzt (B: Berg vor Ufer), Gruppe B wieder geöffnet; ihre Ergebnisse sagen jetzt: Ufer vor Berg. */
function turnier(): Record<string, unknown> {
  return buildVisualTournament({
    id: ID,
    title: 'Hallencup Nord',
    extra: {
      groupSystem: 'groupsAndFinals',
      numberOfTeams: 8,
      numberOfGroups: 2,
      groups: [{ id: 'A', customName: 'Gruppe A' }, { id: 'B', customName: 'Gruppe B' }],
      teams: NAMEN.map((name, i) => ({ id: T(i + 1), name, group: i < 4 ? 'A' : 'B' })),
      placementsToPlayOut: [1, 2],
      placementLogic: [{ id: 'points', enabled: true }, { id: 'directComparison', enabled: true }, { id: 'goalDifference', enabled: true }, { id: 'goalsFor', enabled: true }],
      groupCompletions: [
        { groupId: 'A', ranking: [NORD, SUED, WEST, OST], openRanks: [], stale: false },
        { groupId: 'B', ranking: [BERG, UFER, MITTE, TAL], openRanks: [], stale: false, reopenedAt: ZEIT },
      ],
      matches: [
        ...gruppe(1, 'A', [NORD, SUED, WEST, OST]),
        ...gruppe(30, 'B', [UFER, BERG, MITTE, TAL]),
        halbfinale(1, [NORD, 'A', 1], [UFER, 'B', 2], true),
        halbfinale(2, [BERG, 'B', 1], [SUED, 'A', 2], false),
      ],
    },
  });
}

for (const g of GERAETE) {
  for (const thema of ['light', 'dark'] as const) {
    test.describe(`@TM-217 Nachrücken ${g.name}, ${thema}`, () => {
      test.use({ viewport: { width: g.width, height: g.height } });
      test.beforeEach(async ({ page, browserName }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
        await page.emulateMedia({ colorScheme: thema, reducedMotion: 'reduce' });
      });

      test('Dialog nennt den Nachrücker, danach kein Team doppelt', async ({ page, seedIndexedDB }, testInfo) => {
        const bild = (name: string, ganz = false) => speichereBild(page, testInfo.outputDir, 'NACHRUECKEN_BILDER', `${name}-${g.name}-${thema}`, ganz);
        await seedIndexedDB({ tournaments: [turnier()] });
        await page.goto(`/#/tournament/${ID}/standings`);
        await page.getByTestId('group-close-button-B').click();
        const dialog = page.getByTestId('group-close-dialog');
        await expect(dialog).toBeVisible();
        await page.waitForTimeout(400);
        await bild('dialog');
        const wirkung = dialog.getByTestId('group-close-effect');
        if (!VORHER) {
          await expect(wirkung).toContainText('Halbfinale 2 Heim DJK Berg');
          await expect(wirkung).toContainText('Halbfinale 1 Gast VfB Ufer');
          expect(await hartBefunde(page, g.art)).toEqual([]);
        }
        await wirkung.scrollIntoViewIfNeeded();
        await bild('dialog-wirkung');
        await dialog.getByTestId('group-close-confirm').click();
        await expect(page.getByTestId('group-state-B')).toHaveText('abgeschlossen');
        await page.goto(`/#/tournament/${ID}/schedule`);
        await expect(page.locator('body')).toContainText('TuS Tal', { timeout: 15_000 });
        await page.waitForTimeout(600);
        await bild('spielplan', true);
      });

      test('Hinweise in der Liste', async ({ page }, testInfo) => {
        test.skip(!!process.env.CI_E2E_USE_PREVIEW, 'Prüfstand nur am Dev-Server');
        await page.goto('/tests/e2e/harness/offene-punkte.html?szene=nachruecken');
        const ansicht = page.getByTestId('offene-punkte-ansicht');
        await expect(ansicht).toBeVisible({ timeout: 15_000 });
        await page.waitForTimeout(400);
        await speichereBild(page, testInfo.outputDir, 'NACHRUECKEN_BILDER', `hinweise-${g.name}-${thema}`, false);
        if (!VORHER) {
          await expect(ansicht).toContainText('VfB Ufer spielt in dieser Runde schon, DJK Berg rückt nach.');
          await expect(ansicht).toContainText('Nach der Korrektur käme DJK Berg');
          expect(await hartBefunde(page, g.art)).toEqual([]);
        }
      });
    });
  }
}
