/**
 * tests/e2e/cloud/endstand-gruppen-ohne-finalrunde.cloud.spec.ts – 2 × 4 Teams ohne Finalrunde mit Konto, der ganze Weg:
 * Gruppen abschließen → „Alles entschieden“ → Turnier abschließen → Endstand (@ET-061, @ET-067, @ET-080, @LZ-007).
 * Grundlage ist eine eigene Kopie der Vorlage „Weiterkommen“ ohne deren Finalspiele; beide Gruppen enden gleich, also
 * teilen sich die Gruppenersten Platz 1. Läuft in der CI auf `cloud-desktop`.
 */
import { test, expect } from './fixtures';
import { deleteCup, svc } from './coadminEinsatz';
import { newRoleContext } from './engineHelpers';
import { safeCleanup } from './helpers';
import { gespeicherterEndstand, gruppenSpielen, kopiere, lifecycle } from './weiterkommenHilfen';

const WARTEN = 30_000;

test('@ET-061 @ET-067 @ET-080 zwei Gruppen ohne Finalrunde abschließen: beide Gruppenersten auf Platz 1', async ({ browser }) => {
  const cup = await kopiere();
  const { context, page } = await newRoleContext(browser, 'owner');
  try {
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
