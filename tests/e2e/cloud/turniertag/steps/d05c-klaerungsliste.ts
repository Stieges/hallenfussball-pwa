/**
 * D5c Widersprüchliche Offline-Einträge zweier Geräte (@FU-037, @FU-038): Heikos Gerät verliert das Netz und trägt ein Heimtor
 * ein, Ollis Gerät übernimmt, danach trägt Heiko (noch ohne Netz) ein Gasttor ein. Wieder am Netz zählt das Tor von vorher,
 * das Tor von nach der Übernahme steht in Ollis Klärungsliste. Läuft auf einer Wegwerf-Kopie des Turniertag-Cups.
 * D5e (hf-l4sb): derselbe Ablauf, aber Heikos Netz fällt direkt nach der Antwort auf den Anpfiff aus – ohne dass sein Gerät
 * den Stand der Felder gelesen hat.
 */
import { expect } from '@playwright/test';
import { fetchCountedEngineRows, fetchReviewRows } from '../../engineHelpers';
import { tippeTor } from '../../../helpers/cockpitNeu';
import { ANCHOR_TIMEOUT_MS, getRows, vorbedingung } from './shared';
import type { StepContext, TurniertagStep } from './types';
import { momentaufnahme } from './wegwerfKopie';
import { olliUebernimmt, zweiGeraeteAufKopie } from './zweiGeraete';

async function klaerungsliste({ browser }: StepContext, zweck: string, standBleibtAus: boolean): Promise<void> {
  const vorher = await momentaufnahme();
  const zwei = await vorbedingung('Wegwerf-Kopie, Heikos Gerät pfeift an', () => zweiGeraeteAufKopie(browser, zweck, { standBleibtAus }));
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
    expect(await tore(), 'genau das Tor von vor der Übernahme zählt').toHaveLength(1);
    const gezaehlt = await getRows<{ team_id: string }>(`match_events?match_id=eq.${spiel.id}&type=eq.GOAL&event_format=not.is.null&review_state=is.null&select=team_id`, 'gezähltes Tor');
    expect(gezaehlt.map((tor) => tor.team_id), 'gezählt ist das Heimtor von vor der Übernahme').toEqual([spiel.team_a_id]);
    await expect(heiko.getByTestId('outbox-notice'), 'Heikos Gerät zeigt „wird geprüft“').toContainText('wird geprüft', { timeout: ANCHOR_TIMEOUT_MS });

    await olli.goto(`/#/tournament/${kopieId}/schedule`);
    await olli.getByTestId('offene-punkte-knopf').click();
    const liste = olli.getByTestId('klaerungsliste');
    await expect(liste).toContainText('1 Eintrag von Heiko Helfer nach Übernahme', { timeout: ANCHOR_TIMEOUT_MS });
    await expect(liste.getByRole('button', { name: 'Übernehmen', exact: true })).toBeVisible();
    await expect(liste.getByRole('button', { name: 'Verwerfen', exact: true })).toBeVisible();
    await expect(liste.getByTestId('klaerungsliste-hinweis')).toContainText(`1 Tor von Heiko Helfer (Feld ${spiel.field}) nachträglich eingefügt`);
  } finally {
    await zwei.ende();
  }
  expect(await momentaufnahme(), 'Turniertag-Cup unverändert').toEqual(vorher);
}

export const steps: readonly TurniertagStep[] = [
  {
    id: 'D5c', title: 'Widersprüchliche Offline-Einträge zweier Geräte: Klärungsliste', scenarios: ['@FU-037', '@FU-038'],
    befunde: ['C-KLAERUNGSLISTE-OHNE-PAKET'], owner: 'A-35/B-50', expectedFail: false, run: (ctx) => klaerungsliste(ctx, 'D5c', false),
  },
  {
    id: 'D5e', title: 'Netz weg direkt nach dem Anpfiff: das Tor vor der Übernahme zählt trotzdem', scenarios: ['@FU-037', '@FU-038'],
    befunde: ['C-STEUER-EPOCHE-UNBEKANNT-NACH-ANPFIFF'], owner: 'hf-l4sb', expectedFail: false, run: (ctx) => klaerungsliste(ctx, 'D5e', true),
  },
];
