/**
 * tests/e2e/cloud/endstand-gruppen-ohne-finalrunde.cloud.spec.ts – 2 × 4 Teams ohne Finalrunde mit Konto, der ganze Weg:
 * Gruppen abschließen → „Alles entschieden“ → Turnier abschließen → Endstand (@ET-061, @ET-067, @ET-080, @LZ-007).
 * Grundlage ist eine eigene Kopie der Vorlage „Weiterkommen“ ohne deren Finalspiele; beide Gruppen enden gleich, also
 * teilen sich die Gruppenersten Platz 1. Zweiter Durchgang: freiwilliges Strafstoßschießen um Platz 1 eintragen,
 * zurücknehmen, erneut eintragen, abschließen (@ET-068, @ET-082). Dritter: ein Gerät mit älterer Kopie (@FU-155). Läuft in der CI.
 */
import { test, expect } from './fixtures';
import { deleteCup, svc } from './coadminEinsatz';
import { newRoleContext } from './engineHelpers';
import { safeCleanup } from './helpers';
import { gespeicherterEndstand, gruppenSpielen, kopiere, lifecycle } from './weiterkommenHilfen';

const WARTEN = 30_000;

type Cup = Awaited<ReturnType<typeof kopiere>>;
type Page = Awaited<ReturnType<typeof newRoleContext>>['page'];

/** Kopie der Vorlage ohne Finalspiele, alle Gruppenspiele gespielt, beide Gruppen am Handy abgeschlossen. */
async function gruppenOhneFinalrundeAbschliessen(cup: Cup, page: Page): Promise<void> {
  await svc('DELETE', `/rest/v1/matches?tournament_id=eq.${cup.id}&phase=neq.groupStage`);
  await svc('PATCH', `/rest/v1/tournaments?id=eq.${cup.id}`, { finals_config: { preset: 'none' } });
  await gruppenSpielen(cup);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/#/tournament/${cup.id}/schedule`);
  for (const gruppe of ['A', 'B']) {
    await page.locator(`[data-testid="group-close-button-${gruppe}"]`).click({ timeout: WARTEN });
    const dialog = page.getByTestId('group-close-dialog');
    await dialog.getByTestId('group-close-confirm').click();
    await expect(dialog, `Gruppe ${gruppe} abgeschlossen`).toHaveCount(0, { timeout: WARTEN });
  }
}

test('@ET-061 @ET-067 @ET-080 zwei Gruppen ohne Finalrunde abschließen: beide Gruppenersten auf Platz 1', async ({ browser }) => {
  const cup = await kopiere();
  const { context, page } = await newRoleContext(browser, 'owner');
  try {
    await gruppenOhneFinalrundeAbschliessen(cup, page);

    await page.goto(`/#/tournament/${cup.id}/admin/dashboard`);
    await expect(page.getByTestId('finish-suggestion'), '„Alles entschieden“').toBeVisible({ timeout: WARTEN });
    await page.getByTestId('tournament-finish-open').click();
    const dialog = page.getByTestId('finish-dialog');
    await expect(dialog.getByTestId('finish-ready')).toBeVisible({ timeout: WARTEN });
    await expect(dialog.getByTestId('finish-winner')).toContainText('FC Nord');
    await expect(dialog.getByTestId('finish-winner')).toContainText('SV Süd');
    await dialog.getByTestId('tournament-finish-confirm').click();
    await expect.poll(() => lifecycle(cup), { timeout: WARTEN }).toBe('finished');
    expect((await gespeicherterEndstand(cup)).map((row) => row.platz)).toEqual([1, 1, 3, 3, 5, 5, 7, 7]);

    await page.goto(`/#/tournament/${cup.id}/standings?ansicht=endstand`);
    await expect(page.getByTestId('final-standing-row')).toHaveCount(8, { timeout: WARTEN });
    await expect(page.getByTestId('final-standing-row').nth(1)).toHaveAttribute('data-place', '1');
  } finally {
    await context.close();
    await safeCleanup('Kopie der Vorlage löschen', () => deleteCup(cup.id));
  }
});

test('@ET-068 @ET-082 Strafstoßschießen um Platz 1: eintragen, zurücknehmen, erneut eintragen, abschließen', async ({ browser }) => {
  const cup = await kopiere();
  const { context, page } = await newRoleContext(browser, 'owner');
  try {
    await gruppenOhneFinalrundeAbschliessen(cup, page);

    await page.goto(`/#/tournament/${cup.id}/standings?ansicht=endstand`);
    const kasten = page.getByTestId('cross-tie');
    await expect(kasten).toContainText('teilen sich Platz 1.', { timeout: WARTEN });
    const eintragen = async (): Promise<void> => {
      await page.getByTestId('cross-tie-decide').click();
      const dialog = page.getByTestId('tie-decision-dialog');
      await dialog.getByLabel(/SV Süd/).fill('4');
      await dialog.getByLabel(/FC Nord/).fill('3');
      await dialog.getByTestId('tie-decision-save').click();
      await expect(dialog).toHaveCount(0, { timeout: WARTEN });
      await expect(kasten).toContainText('Strafstoßschießen 4:3 für SV Süd', { timeout: WARTEN });
    };
    await eintragen();
    await page.getByTestId('tie-accept-withdraw').click();
    await expect(page.getByTestId('cross-tie-decide')).toBeVisible({ timeout: WARTEN });
    await expect(page.getByTestId('final-standing-row').nth(1)).toHaveAttribute('data-place', '1');
    await eintragen();
    await expect(page.getByTestId('final-standing-row').nth(0)).toContainText('SV Süd');
    await expect(page.getByTestId('final-standing-row').nth(1)).toHaveAttribute('data-place', '2');

    await page.goto(`/#/tournament/${cup.id}/admin/dashboard`);
    await page.getByTestId('tournament-finish-open').click({ timeout: WARTEN });
    const dialog = page.getByTestId('finish-dialog');
    await expect(dialog.getByTestId('finish-winner')).toContainText('SV Süd', { timeout: WARTEN });
    await expect(dialog.getByTestId('finish-winner')).toContainText('4:3');
    await dialog.getByTestId('tournament-finish-confirm').click();
    await expect.poll(() => lifecycle(cup), { timeout: WARTEN }).toBe('finished');
    expect((await gespeicherterEndstand(cup)).map((row) => row.platz)).toEqual([1, 2, 3, 3, 5, 5, 7, 7]);

    await page.goto(`/#/tournament/${cup.id}/standings?ansicht=endstand`);
    await expect(page.getByTestId('final-standing-row')).toHaveCount(8, { timeout: WARTEN });
    await expect(page.getByTestId('cross-tie'), 'nach dem Abschluss keine Taste').toHaveCount(0);
  } finally {
    await context.close();
    await safeCleanup('Kopie der Vorlage löschen', () => deleteCup(cup.id));
  }
});

test('@FU-155 älterer Laptop öffnet nach dem Abschluss am Handy die Tabellen: Endstand ohne „vorläufig“', async ({ browser }) => {
  const cup = await kopiere();
  const laptop = await newRoleContext(browser, 'owner');
  const handy = await newRoleContext(browser, 'owner');
  try {
    await gruppenOhneFinalrundeAbschliessen(cup, handy.page);

    // Der Laptop bekommt seine Kopie, solange das Turnier läuft, und wird dann zugeklappt.
    const endstand = `/#/tournament/${cup.id}/standings?ansicht=endstand`;
    await laptop.page.goto(endstand);
    await expect(laptop.page.getByTestId('final-standing-row')).toHaveCount(8, { timeout: WARTEN });
    await laptop.page.close();

    await handy.page.goto(`/#/tournament/${cup.id}/admin/dashboard`);
    await handy.page.getByTestId('tournament-finish-open').click({ timeout: WARTEN });
    const dialog = handy.page.getByTestId('finish-dialog');
    await dialog.getByTestId('tournament-finish-confirm').click({ timeout: WARTEN });
    await expect.poll(() => lifecycle(cup), { timeout: WARTEN }).toBe('finished');

    // Der Server antwortet dem Laptop erst, nachdem er seine alte Kopie gezeigt hat (der Weg, der vorher liegen blieb).
    let freigeben = (): void => undefined;
    const tor = new Promise<void>((resolve) => { freigeben = resolve; });
    await laptop.context.route('**/rest/v1/tournaments?*', async (route) => { await tor; await route.continue(); });
    const page = await laptop.context.newPage();
    await page.goto(endstand);
    await expect(page.getByText('vorläufig', { exact: true }), 'alte Kopie vom Gerät').toBeVisible({ timeout: WARTEN });
    freigeben();

    await expect(page.getByText(/vorläufig/i), 'gespeicherter Endstand ohne Neuladen').toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId('final-standing-row')).toHaveCount(8);
  } finally {
    await handy.context.close();
    await laptop.context.close();
    await safeCleanup('Kopie der Vorlage löschen', () => deleteCup(cup.id));
  }
});
