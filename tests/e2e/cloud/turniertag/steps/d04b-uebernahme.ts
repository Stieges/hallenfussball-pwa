/**
 * D4b Übernahme mitten im Spiel durch ein zweites Gerät (@FU-027): Heikos Gerät steuert das Feld und hat eine Zeitstrafe
 * eingetragen, Ollis Gerät übernimmt. Ollis Gerät hat die Strafe nie selbst erfasst: ihre Restzeit kommt aus den Ereignissen
 * (C-ZEITSTRAFE-RESTZEIT-NUR-LOKAL). Läuft auf einer Wegwerf-Kopie des Turniertag-Cups. @SL-015 (Hinweis "Uhr prüfen") und
 * @FU-075 (Strafe übersteht Neuladen) prüft der Schritt nicht.
 */
import { expect, type Page } from '@playwright/test';
import { fetchEngineRows } from '../../engineHelpers';
import { tippeZeitstrafe } from '../../../helpers/cockpitNeu';
import { vorbedingung } from './shared';
import type { StepContext, TurniertagStep } from './types';
import { olliUebernimmt, zweiGeraeteAufKopie } from './zweiGeraete';

const karte = (page: Page, teil: 'titel' | 'rest') => page.locator(`[data-testid^="strafen-karte-"][data-testid$="-${teil}"]`);

/** Restzeit „m:ss“ in Sekunden. */
async function restSekunden(page: Page): Promise<number> {
  const [m, s] = (await karte(page, 'rest').innerText()).trim().split(':').map(Number);
  return m * 60 + s;
}

async function uebernahmeMitZeitstrafe({ browser }: StepContext): Promise<void> {
  const zwei = await vorbedingung('Wegwerf-Kopie, Heikos Gerät pfeift an', () => zweiGeraeteAufKopie(browser, 'D4b'));
  try {
    await vorbedingung('Heiko trägt eine Zeitstrafe ein, sie steht am Server', async () => {
      await tippeZeitstrafe(zwei.heiko, 'away');
      await expect(karte(zwei.heiko, 'titel')).toContainText(zwei.gastName);
      await expect.poll(async () => (await fetchEngineRows(zwei.spiel.id)).map((z) => z.type), { timeout: 15_000 }).toContain('TIME_PENALTY');
    });
    await olliUebernimmt(zwei);
    await expect.soft(karte(zwei.olli, 'titel'), 'laufende Zeitstrafe auf dem übernehmenden Gerät').not.toContainText(zwei.gastName, { timeout: 5000 });
    const [alt, neu] = await Promise.all([restSekunden(zwei.heiko), restSekunden(zwei.olli)]);
    expect(neu, 'Restzeit läuft (unter 2 Minuten, noch nicht abgelaufen)').toBeGreaterThan(30);
    expect(neu).toBeLessThanOrEqual(120);
    expect.soft(Math.abs(neu - alt), `beide Geräte zeigen dieselbe Restzeit (Heiko ${alt} s, Olli ${neu} s)`).not.toBeLessThanOrEqual(3);
    // @FU-027: Heikos Gerät erfährt die Übernahme und kann nicht mehr eintragen.
    await expect.soft(zwei.heiko.getByTestId('leiste-leitet')).not.toContainText('Die Spielleitung hat jetzt Olli', { timeout: 15_000 });
    await expect.soft(zwei.heiko.getByTestId('match-pause-button')).not.toHaveCount(0);
    await expect.soft(zwei.heiko.getByTestId('goal-button-home')).not.toHaveCount(0);
  } finally {
    await zwei.ende();
  }
}

export const steps: readonly TurniertagStep[] = [
  {
    id: 'D4b', title: 'Übernahme mitten im Spiel: zweites Gerät sieht die laufende Zeitstrafe', scenarios: ['@FU-027'],
    befunde: ['C-ZEITSTRAFE-RESTZEIT-NUR-LOKAL'], owner: 'ZA-1/2, A-34, B-49 (#272)', expectedFail: false, run: uebernahmeMitZeitstrafe,
  },
];
