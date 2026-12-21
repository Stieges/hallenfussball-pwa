/**
 * E2E (offline, lokale Engine): K.-o.-Spiel endet im Cockpit unentschieden → Strafstoßschießen mit Eintragen der Schüsse → Sieger rückt weiter
 * (Befund C-KO-ENTSCHEIDUNG-HAENGT). Szenarien: @OB-009 (jeder angebotene Weg führt in die Entscheidung, Halbfinale 1 bleibt nicht hängen),
 * @SL-053 / @TM-051 Z2 (Strafstoßschießen beginnt, kein Endstand), @SL-103 (jeder Schuss als Treffer/Fehlschuss, Schützennummer, Eintragsliste),
 * @SL-104 (Sieger steht fest → kein weiterer Schuss, das Spiel endet von selbst).
 * Nicht Teil dieser Datei: das Weiterrücken in das Finale (@TM-052) – offline gibt es keine Weiterbesetzung, das macht der Server; Beleg ist der Cloud-Lauf d09-hf-elfmeter.
 */
import { test, expect } from '../helpers/test-fixtures';
import { wartePicker } from '../helpers/cockpitNeu';
import { abpfiffHalten } from '../helpers/abpfiff';
import { neuLaden } from '../helpers/neuLaden';

const NORD = '00000000-0000-4000-8000-0000000000c1';
const SUED = '00000000-0000-4000-8000-0000000000c2';
const WEST = '00000000-0000-4000-8000-0000000000c3';
const HF1 = '00000000-0000-4000-8000-0000000026a1';
const FINALE = '00000000-0000-4000-8000-0000000026a2';
const ID = 'e2e-ko-entscheidung';

function turnier(): Record<string, unknown> {
  const date = new Date(Date.now() + 86_400_000).toISOString().split('T')[0];
  const sieger = { kind: 'matchResult', matchId: HF1, role: 'winner' };
  return {
    id: ID, status: 'published', publishedAt: new Date().toISOString(), sport: 'football', sportId: 'football-indoor', tournamentType: 'classic', mode: 'classic',
    numberOfFields: 1, numberOfTeams: 3, numberOfGroups: 1, groupSystem: 'groupsAndFinals',
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gameDuration: 10, breakDuration: 2, gamePeriods: 2, halftimeBreak: 1,
    placementLogic: ['points', 'goalDifference', 'goalsFor'], finals: { enabled: true }, finalsConfig: { preset: 'top-4', tiebreaker: 'shootout' },
    // @W2A-012: Vorgabe ist seit 18.12. 5; dieser Ablauf (Sieger nach 2:2 Schüssen, Sudden Death nach 3:3) ist mit ausdrücklich 3 Schützen aufgebaut
    matchCockpitSettings: { penaltyShootersPerTeam: 3 },
    isKidsTournament: false, hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'KO-Entscheidung-Cup', ageClass: 'U12', date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00', location: { name: 'Halle Nord' },
    teams: [{ id: NORD, name: 'FC Nord' }, { id: SUED, name: 'SC Ost' }, { id: WEST, name: 'TSV West' }],
    matches: [
      {
        id: HF1, matchNumber: 1, round: 1, field: 1, phase: 'semifinal', isFinal: true, label: 'Halbfinale 1', teamA: NORD, teamB: SUED,
        slotA: { kind: 'team', teamId: NORD }, slotB: { kind: 'team', teamId: SUED }, matchStatus: 'scheduled', scheduledTime: `${date}T10:00:00.000Z`, time: '10:00',
      },
      {
        id: FINALE, matchNumber: 2, round: 2, field: 1, phase: 'final', isFinal: true, label: 'Finale', teamA: 'TBD', teamB: WEST,
        slotA: { kind: 'pending', source: sieger }, originA: sieger, slotB: { kind: 'team', teamId: WEST }, matchStatus: 'scheduled', scheduledTime: `${date}T10:30:00.000Z`, time: '10:30',
      },
    ],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

/** Bilder für die Bildseite nur, wenn KO_ENTSCHEIDUNG_BILDER gesetzt ist (Muster wie B10A_BILDER). */
async function bild(page: import('@playwright/test').Page, name: string): Promise<void> {
  const ordner = process.env.KO_ENTSCHEIDUNG_BILDER;
  if (ordner) { await page.screenshot({ path: `${ordner}/${name}-${page.viewportSize()?.width ?? 0}.png`, animations: 'disabled' }); } // ohne Einblend-Animation des Dialogs
}

/** Halbfinale 1 anpfeifen, je ein Tor, von Hand abpfeifen: 1:1 → das Strafstoßschießen beginnt. */
async function bisStrafstoss(page: import('@playwright/test').Page, groesse?: { width: number; height: number }): Promise<void> {
  const breite = Number(process.env.KO_ENTSCHEIDUNG_BREITE ?? 0); // nur für die Bildseite: 390 (Handy) bzw. 1440 (Laptop)
  if (groesse) { await page.setViewportSize(groesse); }
  else if (breite > 0) { await page.setViewportSize({ width: breite, height: breite < 768 ? 844 : 900 }); }
  await page.goto(`/#/tournament/${ID}/live`);
  await page.getByTestId('match-start-button').click({ timeout: 15000 });
  await expect(page.getByTestId('match-pause-button')).toBeVisible();
  for (const seite of ['home', 'away'] as const) {
    await page.getByTestId(`goal-button-${seite}`).click();
    await wartePicker(page);
    await page.keyboard.press('Escape');
  }
  await expect(page.getByTestId('scoreboard-score')).toHaveText('1:1');
  await abpfiffHalten(page);
}

/** @SL-289: fachlich getrennte Schüsse liegen mehr als die Doppeltipp-Sperre auseinander (1 s), ein schnellerer Tipp zählt nicht. */
const SPERRE_MS = 1000;
const naechsterSchuss = async (page: import('@playwright/test').Page): Promise<void> => { await page.waitForTimeout(SPERRE_MS + 100); };

test.describe('Cockpit: K.-o.-Entscheidung im Strafstoßschießen (C-KO-ENTSCHEIDUNG-HAENGT)', () => {
  test.beforeEach(async ({ seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name.includes('iPhone'), 'Safe-Area-Emulation verdeckt Tasten (wie cockpit-endstand.spec.ts)');
    await seedIndexedDB({ tournaments: [turnier()] });
  });

  test('@OB-009 @SL-053 @SL-103 @SL-104 Halbfinale 1:1 → Strafstoßschießen im Cockpit erfassen → Sieger steht fest → das Spiel endet von selbst', async ({ page }, testInfo) => {
    await bisStrafstoss(page);

    // @SL-053 / @TM-051 Z2: das Strafstoßschießen beginnt, kein Endstand mit „Nächstes Spiel“
    const dialog = page.getByTestId('penalty-shootout-dialog');
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('match-next-button')).toHaveCount(0);
    await bild(page, 'nachher-1-beginn');
    // Ersatzmessung für visual:metrics (wie spielplan-strafstoss.spec.ts): Schusstasten ≥ 56 px, übrige Tasten ≥ 44 px, kein waagerechtes Scrollen
    const hoehe = async (id: string): Promise<number> => (await dialog.getByTestId(id).boundingBox())?.height ?? 0;
    expect(await hoehe('penalty-shot-scored')).toBeGreaterThanOrEqual(56);
    expect(await hoehe('penalty-shot-missed')).toBeGreaterThanOrEqual(56);
    expect(await hoehe('penalty-cancel')).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // @SL-103: FC Nord trifft mit der Nummer 7, SC Ost verschießt ohne Nummer – Stand 1:0, die Liste zeigt beide Einträge, FC Nord ist wieder am Schuss
    await dialog.getByTestId('penalty-shooter-number').fill('7');
    await dialog.getByTestId('penalty-shot-scored').click();
    await expect(dialog.getByTestId('penalty-score-home')).toHaveText('1');
    await naechsterSchuss(page);
    await dialog.getByTestId('penalty-shot-missed').click();
    await expect(dialog.getByTestId('penalty-score-away')).toHaveText('0');
    await expect(dialog.getByTestId('penalty-shot-1-away')).toHaveAttribute('data-state', 'missed'); // erst wenn die Engine den Schuss angenommen hat, nicht nur geklickt
    await expect(dialog.getByTestId('penalty-shot-1-home')).toHaveAccessibleName('Treffer FC Nord, #7');
    await expect(dialog.getByTestId('penalty-shot-1-home-nr')).toHaveText('7'); // Schützennummer klein unter dem Punkt
    await expect(dialog.getByTestId('penalty-shot-1-away')).toHaveAccessibleName('Fehlschuss SC Ost');
    await expect(dialog.getByTestId('penalty-log')).toHaveCount(0); // kein Verlaufskasten
    await expect(dialog.locator('strong', { hasText: 'FC Nord' })).toBeVisible();
    await bild(page, 'nachher-2-schuesse');
    // Reload hält den Stand (die Schüsse stehen in der Engine, nicht nur im Dialog)
    await neuLaden(page);
    await expect(page.getByTestId('penalty-shootout-dialog').getByTestId('penalty-score-home')).toHaveText('1', { timeout: 10_000 });
    // @SL-104: drei Schützen je Team (eingestellt): Nord trifft, Ost daneben → nach 2:2 Schüssen steht es 2:0, Ost kann mit dem letzten Schuss nicht mehr aufholen
    const d2 = page.getByTestId('penalty-shootout-dialog');
    await expect(d2.getByTestId('penalty-shot-1-away')).toHaveAttribute('data-state', 'missed');
    await d2.getByTestId('penalty-shot-scored').click(); // Nord
    await expect(d2.getByTestId('penalty-shot-2-home')).toHaveAttribute('data-state', 'scored');
    // Schließen-X: Dialog zu, Stand und „Schüsse erfassen“ bleiben; „Schüsse erfassen“ öffnet den Dialog mit allen Schüssen wieder
    await d2.getByTestId('penalty-close').click();
    await expect(page.getByTestId('penalty-shootout-dialog')).toHaveCount(0);
    await expect(page.getByTestId('strafstoss-flaeche')).toContainText('2 : 0');
    await page.getByTestId('penalty-open').click();
    await expect(d2.getByTestId('penalty-shot-1-home')).toHaveAttribute('data-state', 'scored');
    await expect(d2.getByTestId('penalty-shot-1-away')).toHaveAttribute('data-state', 'missed');
    await expect(d2.getByTestId('penalty-shot-2-home')).toHaveAttribute('data-state', 'scored');
    await naechsterSchuss(page);
    await d2.getByTestId('penalty-shot-missed').click(); // Ost
    // Kein Warten auf „penalty-shot-2-away“: nach diesem Schuss steht der Sieger fest und der Dialog verschwindet sofort von selbst.
    // @SL-104 (Präzisierung 18.10.): Der Sieger steht fest, das Spiel endet sofort von selbst – kein Tipp auf „beenden“.
    // Der Dialog mit feststehendem Sieger ist nur einen Augenblick zu sehen (Test dazu: LiveCockpit.strafstossErfassen.test.tsx);
    // die 30 Sekunden Endstand nach dem Ende belegt cockpit-endstand.spec.ts (@SL-152).
    // Halbfinale 1 ist beendet (kein Strafstoß-Dialog mehr, Endstand 1:1 mit Strafstoßschießen) und bleibt nicht in der Entscheidung hängen
    await expect(page.getByTestId('penalty-shootout-dialog')).toHaveCount(0);
    await expect(page.getByTestId('scoreboard-state')).toContainText('Ende', { timeout: 10_000 });
    await bild(page, 'nachher-3-ende');

    // Ergebnis wie über den Spielplan: Halbfinale 1 steht dort als beendet mit 1:1 und dem Strafstoßschießen
    await page.goto(`/#/tournament/${ID}/schedule`);
    const spiel = page.locator(`[data-testid="final-row-${HF1}"], [data-testid="final-card-${HF1}"]`).filter({ visible: true });
    await expect(spiel).toHaveCount(1, { timeout: 10_000 });
    await spiel.scrollIntoViewIfNeeded();
    await expect(spiel).toContainText('Halbfinale 1');
    // Endstand 1:1 mit Strafstoßschießen 2:0: Zeile (Laptop) „1:1 (2:0 i. E.)“, Karte (Handy) „FC Nord 1 (2) · SC Ost 1 (0)“
    await expect(spiel).toContainText(/1:1 \(2:0 i\. E\.\)|FC Nord\s*1\s*\(2\)\s*SC Ost\s*1\s*\(0\)/);
    await bild(page, 'nachher-4-spielplan');
    await testInfo.attach('spielplan-nach-strafstoss', { body: await page.screenshot(), contentType: 'image/png' });
  });

  // VISUAL-DESIGN § 6 (hart) und @SL-061: die Haupttaste „Treffer“ liegt ohne Scrollen im Bild und nicht unter der Fußleiste
  for (const groesse of [{ width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 360, height: 640 }]) {
    test(`@SL-103 @SL-061 Strafstoßschießen ${groesse.width}×${groesse.height}: „Treffer“ ist nach 2 Schüssen und in der Sudden-Death-Runde ohne Scrollen erreichbar`, async ({ page }) => {
      await bisStrafstoss(page, groesse);
      const dialog = page.getByTestId('penalty-shootout-dialog');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      const pruefe = async (): Promise<void> => {
        const taste = await dialog.getByTestId('penalty-shot-scored').boundingBox();
        const fuss = await dialog.getByTestId('dialog-surface-footer').boundingBox();
        expect(taste, 'Taste „Treffer“ da').not.toBeNull();
        expect(fuss, 'Fußleiste da').not.toBeNull();
        expect(taste!.y + taste!.height, 'Unterkante im Fenster').toBeLessThanOrEqual(groesse.height);
        expect(taste!.y + taste!.height, 'endet an der Oberkante der Fußleiste').toBeLessThanOrEqual(fuss!.y + 1);
        expect(taste!.y, 'Oberkante im Fenster').toBeGreaterThanOrEqual(0);
      };
      await pruefe(); // 0:0
      // alle treffen: 3 Schützen je Team → nach 6 Schüssen 3:3, dann Sudden Death
      const schiesse = async (runde: number): Promise<void> => {
        await naechsterSchuss(page);
        await dialog.getByTestId('penalty-shot-scored').click();
        await expect(dialog.getByTestId(`penalty-shot-${runde}-home`)).toHaveAttribute('data-state', 'scored');
        await naechsterSchuss(page);
        await dialog.getByTestId('penalty-shot-scored').click();
        await expect(dialog.getByTestId(`penalty-shot-${runde}-away`)).toHaveAttribute('data-state', 'scored');
      };
      await schiesse(1);
      await pruefe(); // nach 2 Schüssen
      await bild(page, 'nachher-5-ohne-scrollen');
      await schiesse(2);
      await schiesse(3);
      await pruefe(); // 3:3, Sudden Death Runde 4 beginnt
      await schiesse(4);
      await pruefe(); // nach einer Sudden-Death-Runde (Runde 5)
      await bild(page, 'nachher-6-sudden-death');
    });
  }
});
