/**
 * Vergleicht alle festen Playwright-Versionsangaben im Repo (Container-Tags in Workflows, Skript, Doku,
 * Kommentar) mit der installierten @playwright/test-Version aus package-lock.json.
 *
 * Plattform-Werkzeugkette (kein App-Verhalten). Reine Logik; Dateizugriff liegt in
 * `scripts/check-playwright-pins.ts`. Aufruf: `npx tsx scripts/check-playwright-pins.ts`.
 */

/** Dateien mit festen Versionsangaben. `digestPflicht`: jeder volle Image-Verweis muss `@sha256:<64 hex>` tragen. */
export const PIN_DATEIEN: ReadonlyArray<{ pfad: string; digestPflicht: boolean }> = [
  { pfad: '.github/workflows/ci.yml', digestPflicht: true },
  { pfad: '.github/workflows/visual.yml', digestPflicht: true },
  { pfad: 'scripts/visual-in-container.sh', digestPflicht: true },
  { pfad: 'docs/TESTUMGEBUNG.md', digestPflicht: true },
  { pfad: 'playwright.config.ts', digestPflicht: false },
];

export interface PinFund {
  pfad: string;
  zeile: number;
  meldung: string;
}

/** Eine Versionsangabe wie `v1.66.0-noble`, ggf. mit Bild-Verweis davor und Digest dahinter. */
const PIN_MUSTER = /(mcr\.microsoft\.com\/playwright:)?\bv(\d+\.\d+\.\d+)-([a-z]+)(@sha256:([0-9a-f]+))?/g;
const DIGEST_VOLL = /^[0-9a-f]{64}$/;

export function installierteVersion(lockText: string): string {
  const lock = JSON.parse(lockText) as { packages?: Record<string, { version?: string }> };
  const version = lock.packages?.['node_modules/@playwright/test']?.version;
  if (!version) throw new Error('package-lock.json enthält keinen Eintrag node_modules/@playwright/test');
  return version;
}

export function pruefePlaywrightPins(installiert: string, dateien: Readonly<Record<string, string>>): PinFund[] {
  const funde: PinFund[] = [];
  const digests = new Map<string, { pfad: string; zeile: number }>();
  for (const { pfad, digestPflicht } of PIN_DATEIEN) {
    const text = dateien[pfad];
    if (text === undefined) {
      funde.push({ pfad, zeile: 0, meldung: `${pfad}: Datei fehlt, Versionsangabe nicht prüfbar` });
      continue;
    }
    let gefunden = 0;
    text.split('\n').forEach((zeileText, i) => {
      for (const m of zeileText.matchAll(PIN_MUSTER)) {
        gefunden += 1;
        const zeile = i + 1;
        const [, bildVerweis, version, , , digest] = m;
        if (version !== installiert) {
          funde.push({ pfad, zeile, meldung: `${pfad}:${zeile}: Playwright-Version erwartet ${installiert} (installiert laut package-lock.json), gefunden ${version}` });
        }
        if (bildVerweis && digestPflicht && !(digest && DIGEST_VOLL.test(digest))) {
          funde.push({ pfad, zeile, meldung: `${pfad}:${zeile}: Container-Bild ohne Digest, erwartet \`...:v${version}-<variante>@sha256:<64 Hex-Zeichen>\`` });
        }
        if (digest) {
          const bekannt = digests.get(digest);
          if (!bekannt && digests.size > 0) {
            const [erster, ersteStelle] = digests.entries().next().value as [string, { pfad: string; zeile: number }];
            funde.push({ pfad, zeile, meldung: `${pfad}:${zeile}: Digest ${digest} weicht ab von ${erster} (${ersteStelle.pfad}:${ersteStelle.zeile})` });
          }
          if (!bekannt) digests.set(digest, { pfad, zeile });
        }
      }
    });
    if (gefunden === 0) funde.push({ pfad, zeile: 0, meldung: `${pfad}: keine Playwright-Versionsangabe (vX.Y.Z-<variante>) gefunden, Prüfung veraltet?` });
  }
  return funde;
}

/** Der gepinnte Digest (sha256:…) aus dem Text von scripts/visual-in-container.sh; gleiche Quelle wie die Prüfung. */
export function gepinnterDigest(skriptText: string): string | undefined {
  const m = /playwright:v\d+\.\d+\.\d+-[a-z]+@(sha256:[0-9a-f]{64})/.exec(skriptText);
  return m?.[1];
}
