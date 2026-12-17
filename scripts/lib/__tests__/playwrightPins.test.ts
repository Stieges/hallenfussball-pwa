// Plattform (Werkzeugkette): feste Playwright-Versionsangaben müssen zur installierten @playwright/test-Version passen.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { installierteVersion, PIN_DATEIEN, pruefePlaywrightPins } from '../playwrightPins';

const WURZEL = resolve(__dirname, '..', '..', '..');
const DIGEST = `sha256:${'a'.repeat(64)}`;
const BILD = (v: string, digest = DIGEST) => `mcr.microsoft.com/playwright:v${v}-noble@${digest}`;

function gueltigeDateien(v: string): Record<string, string> {
  return {
    '.github/workflows/ci.yml': `a\n  container: ${BILD(v)}\n`,
    '.github/workflows/visual.yml': `image: ${BILD(v)}\n# passend zu v${v}-noble\n`,
    'scripts/visual-in-container.sh': `PLAYWRIGHT_IMAGE="${BILD(v)}"\n`,
    'docs/TESTUMGEBUNG.md': `Bild \`${BILD(v)}\`\n`,
    'playwright.config.ts': `// Container (mcr.microsoft.com/playwright:v${v}-noble) -- ein\n`,
  };
}

describe('Playwright-Pins [Prüfung]', () => {
  it('stimmige Angaben ergeben keinen Fund', () => {
    expect(pruefePlaywrightPins('1.66.0', gueltigeDateien('1.66.0'))).toEqual([]);
  });

  it('Gegenbeispiel: absichtlich falsche Version in einer Datei ist rot, mit Datei:Zeile, erwartet und gefunden', () => {
    const dateien = { ...gueltigeDateien('1.66.0'), 'scripts/visual-in-container.sh': `PLAYWRIGHT_IMAGE="${BILD('1.65.0')}"\n` };
    const funde = pruefePlaywrightPins('1.66.0', dateien);
    expect(funde).toHaveLength(1);
    expect(funde[0].meldung).toBe('scripts/visual-in-container.sh:1: Playwright-Version erwartet 1.66.0 (installiert laut package-lock.json), gefunden 1.65.0');
  });

  it('Gegenbeispiel: falsche Version nur im Kommentar (ohne Bild-Verweis) wird erkannt', () => {
    const dateien = { ...gueltigeDateien('1.66.0'), '.github/workflows/visual.yml': `image: ${BILD('1.66.0')}\n# passend zu v1.60.0-noble\n` };
    const funde = pruefePlaywrightPins('1.66.0', dateien);
    expect(funde.map((f) => `${f.pfad}:${f.zeile}`)).toEqual(['.github/workflows/visual.yml:2']);
  });

  it('Gegenbeispiel: Container-Bild ohne Digest ist rot', () => {
    const dateien = { ...gueltigeDateien('1.66.0'), '.github/workflows/ci.yml': 'a\n  container: mcr.microsoft.com/playwright:v1.66.0-noble\n' };
    const funde = pruefePlaywrightPins('1.66.0', dateien);
    expect(funde).toHaveLength(1);
    expect(funde[0].meldung).toContain('.github/workflows/ci.yml:2: Container-Bild ohne Digest');
  });

  it('Gegenbeispiel: abweichender Digest zwischen zwei Dateien ist rot', () => {
    const dateien = { ...gueltigeDateien('1.66.0'), 'docs/TESTUMGEBUNG.md': `Bild \`${BILD('1.66.0', `sha256:${'b'.repeat(64)}`)}\`\n` };
    const funde = pruefePlaywrightPins('1.66.0', dateien);
    expect(funde).toHaveLength(1);
    expect(funde[0].meldung).toContain('docs/TESTUMGEBUNG.md:1: Digest');
  });

  it('fehlende Datei und Datei ohne Versionsangabe sind rot', () => {
    const dateien = gueltigeDateien('1.66.0');
    delete dateien['docs/TESTUMGEBUNG.md'];
    dateien['playwright.config.ts'] = '// nichts\n';
    const meldungen = pruefePlaywrightPins('1.66.0', dateien).map((f) => f.meldung);
    expect(meldungen).toHaveLength(2);
    expect(meldungen[0]).toContain('Datei fehlt');
    expect(meldungen[1]).toContain('keine Playwright-Versionsangabe');
  });

  it('liest die Version aus package-lock.json; ohne Eintrag Fehler', () => {
    expect(installierteVersion(JSON.stringify({ packages: { 'node_modules/@playwright/test': { version: '1.2.3' } } }))).toBe('1.2.3');
    expect(() => installierteVersion('{"packages":{}}')).toThrow(/@playwright\/test/);
  });

  it('echtes Repo: alle Angaben passen zur installierten Version', () => {
    const lock = readFileSync(join(WURZEL, 'package-lock.json'), 'utf8');
    const dateien = Object.fromEntries(PIN_DATEIEN.map(({ pfad }) => [pfad, readFileSync(join(WURZEL, pfad), 'utf8')]));
    expect(pruefePlaywrightPins(installierteVersion(lock), dateien)).toEqual([]);
  });
});
