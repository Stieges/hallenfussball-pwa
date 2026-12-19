/**
 * D13 Zeitplan verschieben. Besitzer: B-26 (gebaut).
 * Die Turnierleitung verschiebt im Spielplan-Reiter über „Zeiten verschieben“ (`schedule-shift-button`) ab dem nächsten
 * geplanten Spiel um 10 Minuten nach hinten: ab dem ersten Anpfiff mit Vorschau und Bestätigung (@ZP-012, @ZP-017).
 * Danach tragen die verschobenen Spiele „(war hh:mm)“, auch nach dem Neuladen (lokaler Stand). Erst wenn der Server die Verschiebung hat und die Warteschlange leer ist,
 * endet der Schritt (die Fixture schließt danach den Browser-Kontext).
 */
import { expect } from '@playwright/test';
import { expectPageAnchor, expectSollMarker, getRows, openTurniertagPath, TURNIERTAG_ID } from './shared';
import type { StepContext, TurniertagStep } from './types';
import { neuLaden } from '../../../helpers/neuLaden';
import { fetchFailedMutationTypes, fetchQueuedMutationTypes } from '../../helpers';
import { fetchUserIdByEmail } from '../../engineHelpers';
import { E2E_USERS } from '../../testData';

/** Speichern geht über die Cloud (Warteschlange): großzügiger als der Soll-Marker. */
const SPEICHERN_MS = 15_000;

async function zeitplanVerschieben({ asRole }: StepContext): Promise<void> {
  const ownerPage = await asRole('owner');
  await openTurniertagPath(ownerPage, '/schedule');
  await expectPageAnchor(ownerPage.locator('[data-testid="filter-phase"]'), 'Spielplan der Turnierleitung');
  await expectSollMarker(ownerPage, 'schedule-shift-button');
  const ursprunglich = ownerPage.locator('[data-testid^="match-original-"]:visible');
  await expect(ursprunglich, 'vor dem Verschieben steht nirgends „(war …)“').toHaveCount(0);
  await ownerPage.getByTestId('schedule-shift-button').click();
  const weiter = ownerPage.getByTestId('time-shift-proceed');
  const mitVorschau = (await weiter.innerText()).includes('Vorschau');
  await weiter.click();
  if (mitVorschau) {
    await expect(ownerPage.getByTestId('time-shift-preview')).toContainText('Noch nichts geändert');
    await ownerPage.getByTestId('time-shift-confirm').click();
  }
  await expect(ownerPage.getByTestId('time-shift-strip')).toContainText('Zeiten um 10 Minuten verschoben', { timeout: SPEICHERN_MS });
  await expect(ursprunglich.first(), 'verschobene Spiele tragen „(war hh:mm)“').toHaveText(/^\(war \d{2}:\d{2}\)$/, { timeout: SPEICHERN_MS });
  await expect.poll(async () => {
    await neuLaden(ownerPage);
    await expectPageAnchor(ownerPage.locator('[data-testid="filter-phase"]'), 'Spielplan der Turnierleitung');
    return ursprunglich.count();
  }, { message: 'nach dem Neuladen (lokaler Stand nach dem Neuladen) bleibt die Verschiebung', timeout: SPEICHERN_MS * 2 }).toBeGreaterThan(0);

  // Erst wenn der Server die Verschiebung hat und die Warteschlange leer ist, darf der Kontext schließen (fixtures.ts schließt ihn).
  const ownerId = await fetchUserIdByEmail(E2E_USERS.owner.email);
  await expect.poll(async () => (await getRows<{ id: string }>(
    `matches?tournament_id=eq.${TURNIERTAG_ID}&original_start=not.is.null&select=id`, 'verschobene Spiele')).length,
  { message: 'die Verschiebung steht am Server (matches.original_start)', timeout: 30_000 }).toBeGreaterThan(0);
  await expect.poll(() => fetchQueuedMutationTypes(ownerPage, ownerId), { message: 'Warteschlange leer', timeout: SPEICHERN_MS }).toEqual([]);
  expect(await fetchFailedMutationTypes(ownerPage, ownerId), 'nichts abgelegt (kein falscher Konflikt, @FU-140)').toEqual([]);
}

export const steps: readonly TurniertagStep[] = [
  { id: 'D13', title: 'Zeitplan verschieben', scenarios: ['@ZP-012', '@ZP-017'], owner: 'B-26', expectedFail: false, run: zeitplanVerschieben },
];
