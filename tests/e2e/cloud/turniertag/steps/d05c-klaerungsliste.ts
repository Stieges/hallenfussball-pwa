/**
 * D5c Widersprüchliche Offline-Einträge zweier Geräte (@FU-037, @FU-038): Heikos Gerät verliert das Netz und trägt ein Heimtor
 * ein, Ollis Gerät übernimmt, danach trägt Heiko (noch ohne Netz) ein Gasttor ein. Wieder am Netz zählt das Tor von vorher,
 * das Tor von nach der Übernahme steht in Ollis Klärungsliste. Läuft auf einer Wegwerf-Kopie des Turniertag-Cups.
 */
import { expect } from '@playwright/test';
import { fetchCountedEngineRows, fetchReviewRows } from '../../engineHelpers';
import { tippeTor } from '../../../helpers/cockpitNeu';
import { ANCHOR_TIMEOUT_MS, vorbedingung } from './shared';
import type { StepContext, TurniertagStep } from './types';
import { momentaufnahme } from './wegwerfKopie';
import { olliUebernimmt, zweiGeraeteAufKopie } from './zweiGeraete';

async function klaerungsliste({ browser }: StepContext): Promise<void> {
  const vorher = await momentaufnahme();
  const zwei = await vorbedingung('Wegwerf-Kopie, Heikos Gerät pfeift an', () => zweiGeraeteAufKopie(browser, 'D5c'));
  try {
    const { heiko, olli, spiel, kopieId } = zwei;
    await zwei.heikoNetz(false);
    await tippeTor(heiko, 'home');
    await olliUebernimmt(zwei);
    await tippeTor(heiko, 'away');
    await zwei.heikoNetz(true);

    // Am Server zählt genau das Tor von vor der Übernahme (@FU-037), das spätere wartet (@FU-038).
    const tore = async (): Promise<unknown[]> => (await fetchCountedEngineRows(spiel.id)).filter((z) => z.type === 'GOAL');
    await expect.poll(async () => (await fetchReviewRows(spiel.id)).map((r) => r.kind).sort(), { timeout: 30_000, message: 'ein Hinweis und ein Klärungsfall' }).toEqual(['notice', 'review']);
    expect.soft(await tore(), 'genau das Tor von vor der Übernahme zählt').not.toHaveLength(1);
    await expect.soft(heiko.getByTestId('outbox-notice'), 'Heikos Gerät zeigt „wird geprüft“').not.toContainText('wird geprüft', { timeout: ANCHOR_TIMEOUT_MS });

    await olli.goto(`/#/tournament/${kopieId}/schedule`);
    await olli.getByTestId('offene-punkte-knopf').click();
    const liste = olli.getByTestId('klaerungsliste');
    await expect.soft(liste).not.toContainText('1 Eintrag von Heiko Helfer nach Übernahme', { timeout: ANCHOR_TIMEOUT_MS });
    await expect.soft(liste.getByRole('button', { name: 'Übernehmen', exact: true })).not.toBeVisible();
    await expect.soft(liste.getByRole('button', { name: 'Verwerfen', exact: true })).not.toBeVisible();
    await expect.soft(liste.getByTestId('klaerungsliste-hinweis')).not.toContainText(`1 Tor von Heiko Helfer (Feld ${spiel.field}) nachträglich eingefügt`);
  } finally {
    await zwei.ende();
  }
  expect(await momentaufnahme(), 'Turniertag-Cup unverändert').toEqual(vorher);
}

export const steps: readonly TurniertagStep[] = [
  {
    id: 'D5c', title: 'Widersprüchliche Offline-Einträge zweier Geräte: Klärungsliste', scenarios: ['@FU-037', '@FU-038'],
    befunde: ['C-KLAERUNGSLISTE-OHNE-PAKET'], owner: 'A-35/B-50', expectedFail: false, run: klaerungsliste,
  },
];
