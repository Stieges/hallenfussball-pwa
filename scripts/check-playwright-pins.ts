/**
 * Scheitert, wenn eine feste Playwright-Versionsangabe (Container-Tag in Workflows, Skript, Doku, Kommentar)
 * von der installierten @playwright/test-Version in package-lock.json abweicht oder ein Container-Bild
 * ohne Digest angegeben ist. Logik und Dateiliste: `scripts/lib/playwrightPins.ts`.
 * Aufruf: `npx tsx scripts/check-playwright-pins.ts`
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installierteVersion, PIN_DATEIEN, pruefePlaywrightPins } from './lib/playwrightPins';

const wurzel = join(dirname(fileURLToPath(import.meta.url)), '..');
const lesen = (pfad: string): string | undefined => {
  try {
    return readFileSync(join(wurzel, pfad), 'utf8');
  } catch {
    return undefined;
  }
};

const installiert = installierteVersion(readFileSync(join(wurzel, 'package-lock.json'), 'utf8'));
const dateien: Record<string, string> = {};
for (const { pfad } of PIN_DATEIEN) {
  const text = lesen(pfad);
  if (text !== undefined) dateien[pfad] = text;
}
const funde = pruefePlaywrightPins(installiert, dateien);
if (funde.length > 0) {
  for (const fund of funde) process.stderr.write(`${fund.meldung}\n`);
  process.stderr.write(`Playwright-Pins: ${funde.length} Abweichung(en). Alle Stellen im selben PR anheben (Tag und Digest, Digest per \`docker buildx imagetools inspect\`).\n`);
  process.exit(1);
}
process.stdout.write(`Playwright-Pins: alle Angaben stimmen mit @playwright/test ${installiert} überein.\n`);
