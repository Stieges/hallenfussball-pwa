/**
 * @SL-295: Der Anpfiff von Spiel 9 kam erst an, nachdem Spiel 11 lief (Spiel 9 war längst abgepfiffen). Das Cockpit (Gast, lokaler Speicher) bleibt bei
 * Spiel 11 und zeigt keine Zeile „Spiel 11 ist noch offen“. Saat: `haengend-laeuft`, Spiel 9 auf „beendet, Ankunft eben“ umgestellt.
 */
import { test, expect } from '@playwright/test';
// @ts-expect-error – .mjs ohne Typen; derselbe Lader wie bei `npm run visual:metrics --saat`
import { installiereSaat, leseSaat } from '../../scripts/visual-metrics/saat/lader.mjs';

interface SaatSpiel { matchNumber: number; id: string; [feld: string]: unknown }
interface Saat { datenbanken: { store: string; eintraege: Record<string, unknown> }[] }

test('@SL-295 verspätet angekommener Anpfiff: das Cockpit bleibt beim laufenden Spiel 11', async ({ page }) => {
  const saat = (leseSaat as (name: string) => Saat)('haengend-laeuft');
  const cache = saat.datenbanken.find((d) => d.store === 'cache');
  const turnier = (cache?.eintraege.tournaments as { matches: SaatSpiel[] }[])[0];
  const neun = turnier.matches.find((m) => m.matchNumber === 9);
  if (!neun) { throw new Error('Saat ohne Spiel 9'); }
  Object.assign(neun, { matchStatus: 'finished', actualStart: '@jetzt-10s', finishedAt: '@jetzt-900s', liveState: undefined, timerStartTime: undefined });
  // Toms Gerät kennt von Spiel 9 nur die Turnierkopie, keine eigenen Einträge
  for (const db of saat.datenbanken) {
    db.eintraege = Object.fromEntries(Object.entries(db.eintraege).filter(([schluessel]) => !schluessel.endsWith(neun.id)));
  }
  await (installiereSaat as (...args: unknown[]) => Promise<void>)(page.context(), saat, { nurErstesLaden: true });

  await page.goto('/#/tournament/haengend-laeuft/live');
  // Spiel 11 läuft (Pause-Taste, Gastmannschaft aus Spiel 11; die Spielnummer steht auf dem Handy nicht an der laufenden Tafel)
  await expect(page.getByTestId('match-pause-button')).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('TSV Westtal').first()).toBeVisible();
  await expect(page.getByTestId('match-hanging-row')).toHaveCount(0);
});
