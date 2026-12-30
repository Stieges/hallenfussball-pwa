/**
 * E2E (PR A „Folgenwarnung“, Regel T2-UI), offline (Gast = Turnierleitung, Wegwerf-Turnier im lokalen Speicher, ohne Server).
 * Spielplan → „Ergebnis korrigieren“ am beendeten Halbfinale 1 (2:1) → neu 2:3: der Sieger kippt (SV Süd statt FC Nord).
 * - @EK-015 Zeilen „laufen“ / „sind beendet“: der Dialog warnt vor dem Speichern (Finale und Spiel um Platz 3, je mit Team neu statt bisher),
 *   Speichern bleibt möglich und speichert die Korrektur.
 * - @EK-015 / @TM-070 Gegenbeispiel: sind Finale und Spiel um Platz 3 nicht angepfiffen, steht keine Warnung im Dialog (die Marke „neu besetzt“
 *   folgt nach dem Speichern, PR B).
 * - @EK-017 Gegenbeispiel: 2:1 → 3:1 (Sieger bleibt) → keine Warnung (hier zusätzlich mit laufenden Folgespielen, das prüft den Filter schärfer als das Gherkin mit nicht angepfiffenem Finale).
 * - Nach dem Speichern (@EK-015): Halbfinale 1 steht auf 2:3, die Paarungen von Finale und Spiel um Platz 3 bleiben unverändert.
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { cup, ID, NAMEN, TEAMS } from '../helpers/laptopCup';

const HF1 = '00000000-0000-4000-8000-000000000b01';
const FINALE = '00000000-0000-4000-8000-000000000b02';
const PLATZ_3 = '00000000-0000-4000-8000-000000000b03';

type Folgestand = 'scheduled' | 'running' | 'finished';

/** Vier Teams, Gruppenspiele (geplant) und Finalrunde: Halbfinale 1 (FC Nord – SV Süd) beendet 2:1; Finale „Sieger HF 1 – TSV Ost“ und Spiel um Platz 3 „Verlierer HF 1 – FC West“. */
function turnierMitFolgespielen(folge: Folgestand): Record<string, unknown> {
  const basis = cup();
  const date = (basis as { date: string }).date;
  const sieger = { kind: 'matchResult', matchId: HF1, role: 'winner' };
  const verlierer = { kind: 'matchResult', matchId: HF1, role: 'loser' };
  const stand = folge === 'scheduled' ? {} : folge === 'running' ? { scoreA: 0, scoreB: 0 } : { scoreA: 1, scoreB: 0 };
  const spiel = (id: string, nr: number, label: string, finalType: string, quelle: Record<string, unknown>, team: string, zeit: string) => ({
    id, matchNumber: nr, round: nr, field: 1, phase: 'final', isFinal: true, finalType, label, teamA: 'TBD', teamB: team,
    slotA: { kind: 'pending', source: quelle }, originA: quelle, slotB: { kind: 'team', teamId: team },
    matchStatus: folge, scheduledTime: `${date}T${zeit}:00.000Z`, time: zeit, ...stand,
  });
  return {
    ...basis,
    groupSystem: 'groupsAndFinals', finals: { enabled: true }, finalsConfig: { preset: 'top-4', tiebreaker: 'shootout' },
    matches: [
      ...(basis as { matches: unknown[] }).matches,
      {
        id: HF1, matchNumber: 7, round: 7, field: 1, phase: 'semifinal', isFinal: true, label: 'Halbfinale 1', teamA: TEAMS[0], teamB: TEAMS[1],
        slotA: { kind: 'team', teamId: TEAMS[0] }, slotB: { kind: 'team', teamId: TEAMS[1] },
        scheduledTime: `${date}T12:00:00.000Z`, time: '12:00', matchStatus: 'scheduled',
      },
      spiel(PLATZ_3, 8, 'Spiel um Platz 3', 'thirdPlace', verlierer, TEAMS[3], '12:12'),
      spiel(FINALE, 9, 'Finale', 'final', sieger, TEAMS[2], '12:24'),
    ],
  };
}

const folgeZeile = (page: Page, id: string) => page.locator(`[data-testid="final-row-${id}"]:visible, [data-testid="final-card-${id}"]:visible`).first();

/**
 * Die Paarung eines Folgespiels: die beiden Teamnamen. Nicht der ganze Zeilentext – bei laufenden Spielen gehört die Restzeit
 * dazu, die später erscheint und weiterläuft.
 */
async function paarung(page: Page, id: string): Promise<string[]> {
  const namen = folgeZeile(page, id).locator('[data-teamname]');
  await expect(namen).toHaveCount(2);
  return namen.allInnerTexts();
}

async function korrigiereHalbfinale1(page: Page, heim: number, gast: number): Promise<void> {
  await page.goto(`/#/tournament/${ID}/schedule`);
  const zeile = page.locator(`[data-testid="final-row-${HF1}"]:visible, [data-testid="final-card-${HF1}"]:visible`).first();
  await expect(zeile).toBeVisible({ timeout: 15_000 });
  // Ausgangslage über den echten Weg: Halbfinale 1 wird im Spielplan mit 2:1 eingetragen (danach ist es in der Engine beendet)
  const felder = zeile.locator('[data-testid^="match-score-input-"], [data-testid^="final-score-input-"]');
  await felder.nth(0).fill('2');
  await felder.nth(1).fill('1');
  await zeile.getByRole('button', { name: 'Ergebnis speichern' }).click();
  await expect(page.getByTestId(`final-goals-${HF1}-home`).or(zeile.getByText(/2\s?:\s?1/)).first()).toBeVisible({ timeout: 10_000 });
  await zeile.getByText(NAMEN[0]).first().click();
  await page.getByTestId('match-action-correct').click();
  await expect(page.getByTestId('cockpit-korrektur-dialog')).toBeVisible();
  await page.getByTestId('cockpit-korrektur-home').fill(String(heim));
  await page.getByTestId('cockpit-korrektur-away').fill(String(gast));
  await page.getByTestId('cockpit-korrektur-weiter').click();
  await expect(page.getByTestId('result-entry-reason-dialog')).toBeVisible();
}

test.describe('@EK-015 Korrektur-Dialog: Folgenwarnung (offline, Gast = Turnierleitung)', () => {
  for (const [stand, hinweis] of [['running', 'Spiele, die bereits laufen, werden nicht automatisch geändert.'], ['finished', 'Spiele, die gespielt sind, werden nicht automatisch geändert.']] as const) {
    test(`@EK-015 Folgespiele ${stand === 'running' ? 'laufen' : 'sind beendet'}: 2:1 → 2:3 warnt vor dem Speichern (Finale und Spiel um Platz 3), Speichern geht trotzdem`, async ({ page, seedIndexedDB }) => {
      await seedIndexedDB({ tournaments: [turnierMitFolgespielen(stand)] });
      await korrigiereHalbfinale1(page, 2, 3);
      // Paarungen von Finale und Spiel um Platz 3 vor der Korrektur (nach dem Eintrag 2:1)
      const paarungenVorher = [await paarung(page, FINALE), await paarung(page, PLATZ_3)];

      const warnung = page.getByTestId('result-entry-folgen');
      await expect(warnung).toBeVisible();
      const zeilen = page.getByTestId('result-entry-folgen-zeile');
      await expect(zeilen).toHaveCount(2);
      await expect(zeilen.filter({ hasText: 'Finale (Spiel 9)' })).toContainText(`${NAMEN[1]} käme statt ${NAMEN[0]}`);
      await expect(zeilen.filter({ hasText: 'Spiel um Platz 3 (Spiel 8)' })).toContainText(`${NAMEN[0]} käme statt ${NAMEN[1]}`);
      await expect(warnung).toContainText(hinweis);
      await expect(warnung).toContainText('Speichern ist trotzdem möglich.');
      await test.info().attach(`warnung-${stand}`, { body: await page.screenshot(), contentType: 'image/png' });

      await page.getByTestId('result-entry-reason').selectOption('input_error');
      await page.getByTestId('result-entry-save').click();
      await expect(page.getByTestId('result-entry-reason-dialog')).toHaveCount(0);
      await expect(page.getByTestId('cockpit-korrektur-dialog')).toHaveCount(0);

      // @EK-015 „Und danach steht Halbfinale 1 mit 2:3, die Paarungen von Finale und Spiel um Platz 3 bleiben unverändert“
      if ((page.viewportSize()?.width ?? 0) <= 768) {
        await expect(page.getByTestId(`final-goals-${HF1}-home`)).toHaveText('2', { timeout: 10_000 });
        await expect(page.getByTestId(`final-goals-${HF1}-away`)).toHaveText('3');
      } else {
        await expect(folgeZeile(page, HF1).getByText(/2\s?:\s?3/)).toBeVisible({ timeout: 10_000 });
      }
      expect([await paarung(page, FINALE), await paarung(page, PLATZ_3)]).toEqual(paarungenVorher);
    });
  }

  test('@EK-015 @TM-070 Gegenbeispiel: Folgespiele nicht angepfiffen → der Dialog nennt keine Folgen', async ({ page, seedIndexedDB }) => {
    await seedIndexedDB({ tournaments: [turnierMitFolgespielen('scheduled')] });
    await korrigiereHalbfinale1(page, 2, 3);
    await expect(page.getByTestId('result-entry-folgen')).toHaveCount(0);
  });

  test('@EK-017 Gegenbeispiel: 2:1 → 3:1 (Sieger bleibt), Folgespiele laufen → keine Warnung', async ({ page, seedIndexedDB }) => {
    await seedIndexedDB({ tournaments: [turnierMitFolgespielen('running')] });
    await korrigiereHalbfinale1(page, 3, 1);
    await expect(page.getByTestId('result-entry-folgen')).toHaveCount(0);
  });
});
