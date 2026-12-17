/**
 * @RE-002 Fehlerberichte ohne IP-Adresse, ohne persönliche Daten, ohne Sitzungsaufzeichnung – Beleg gegen das echte Paket.
 * Szenario: docs/anforderungen/2026-10-03_recht-impressum-datenschutz.md – „Fehlerberichte laufen ohne Einwilligung, ohne
 * IP-Adresse und lassen sich abschalten“. Seit @sentry/react 11 ersetzt `dataCollection` die Option `sendDefaultPii`, und die
 * Standardwerte erheben mehr (Nutzer-IP, Cookies, Kopfzeilen, Anfragekörper). Die Tests prüfen
 *  1. die übergebenen Optionen (alle Kategorien ausdrücklich aus),
 *  2. den echten Weg: das echte SDK läuft mit einem Fang-Transport, es verlässt nichts das Gerät; im Umschlag steht, was ankäme.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ErrorEvent, EventHint } from '@sentry/react';

const { init } = vi.hoisted(() => ({ init: vi.fn() }));
const gefangen: unknown[] = [];

vi.mock('@sentry/react', async (importOriginal) => {
  const echt = await importOriginal<typeof import('@sentry/react')>();
  return {
    ...echt,
    init: (optionen: Parameters<typeof echt.init>[0]) => {
      init(optionen);
      return echt.init({
        ...optionen,
        transport: () => ({
          send: async (umschlag) => {
            gefangen.push(umschlag);
            return {};
          },
          flush: async () => true,
        }),
      });
    },
  };
});

interface InitOptionen {
  sendDefaultPii?: unknown;
  integrations?: unknown[];
  dataCollection?: Record<string, unknown>;
  beforeSend: (event: ErrorEvent, hint: EventHint) => ErrorEvent | null;
  beforeSendSpan?: (span: { name: string; attributes: Record<string, unknown>; is_segment?: boolean }) => unknown;
}

function speicher(): Storage {
  const daten = new Map<string, string>();
  return {
    get length() { return daten.size; }, clear: () => daten.clear(), getItem: (k) => daten.get(k) ?? null,
    key: (i) => [...daten.keys()][i] ?? null, removeItem: (k) => { daten.delete(k); }, setItem: (k, v) => { daten.set(k, String(v)); },
  };
}

async function starte() {
  vi.resetModules();
  init.mockClear();
  gefangen.length = 0;
  vi.stubGlobal('localStorage', speicher());
  vi.stubEnv('PROD', true);
  vi.stubEnv('DEV', false);
  vi.stubEnv('VITE_SENTRY_DSN', 'https://key@o0.ingest.de.example/1');
  const modul = await import('../sentry');
  modul.initSentry();
  return modul;
}

beforeEach(() => { vi.stubGlobal('__BUILD_HASH__', 'testhash'); });
afterEach(async () => {
  const { Sentry } = await import('../sentry');
  Sentry.setUser(null);
  await Sentry.close();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('@RE-002 Standarderhebung des SDK ist ausdrücklich abgeschaltet', () => {
  it('Optionen: jede Kategorie von dataCollection steht ausdrücklich auf aus, kein veraltetes sendDefaultPii', async () => {
    await starte();
    const optionen = init.mock.calls[0][0] as InitOptionen;
    expect(optionen.dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: { request: false, response: false },
      httpBodies: [],
      urlQueryParams: true,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      frameContextLines: 5,
    });
    expect('sendDefaultPii' in optionen).toBe(false);
  });

  it('Optionen: weiterhin keine Replay-Integration', async () => {
    await starte();
    expect((init.mock.calls[0][0] as InitOptionen).integrations ?? []).toEqual([]);
  });
});

describe('@RE-002 Gegenbeispiel: was das echte SDK sendet, enthält keine persönlichen Daten', () => {
  it('Fehler mit E-Mail, Name, IP, Einladungs-Token und Helfer-Code kommt geschwärzt im Umschlag an', async () => {
    const { Sentry } = await starte();
    Sentry.setUser({ id: 'u-1', email: 'petra@example.org', username: 'Petra', ip_address: '203.0.113.7' });
    Sentry.addBreadcrumb({ category: 'navigation', message: 'öffne /join/ABCDEFGH23', data: { to: '/invite?token=geheim123' } });
    Sentry.captureException(new Error('kaputt'), { extra: { hinweis: 'x' } });
    await Sentry.flush(2000);

    const roh = JSON.stringify(gefangen);
    expect(gefangen.length).toBeGreaterThan(0);
    expect(roh).toContain('kaputt');
    expect(roh).toContain('u-1');
    expect(roh).toContain('"infer_ip":"never"');
    for (const verboten of ['petra@example.org', 'Petra', '203.0.113.7', 'geheim123', 'ABCDEFGH23', 'ip_address', '"cookies"']) {
      expect(roh).not.toContain(verboten);
    }
  });

  it('Fehler ohne gesetzten Nutzer: im Umschlag steht keine Nutzer-IP und kein automatischer Nutzereintrag', async () => {
    const { Sentry } = await starte();
    Sentry.captureException(new Error('ohne Nutzer'));
    await Sentry.flush(2000);
    const roh = JSON.stringify(gefangen);
    expect(roh).toContain('ohne Nutzer');
    expect(roh).toContain('"infer_ip":"never"');
    expect(roh).not.toMatch(/ip_address|\{\{auto\}\}|"user"/);
  });
});

describe('@RE-002 Span-Schwärzung (Spans werden seit 11 einzeln gestreamt, beforeSendTransaction greift nicht mehr)', () => {
  it('beforeSendSpan kürzt Helfer-Code und token= in Name und Attributen', async () => {
    await starte();
    const { beforeSendSpan } = init.mock.calls[0][0] as InitOptionen;
    expect(beforeSendSpan).toBeTypeOf('function');
    const span = {
      name: '/join/ABCDEFGH23',
      is_segment: true,
      attributes: { 'url.full': 'https://app.example/#/invite?token=geheim123', 'http.response.status_code': 200 },
    };
    const aus = beforeSendSpan?.(span) as typeof span;
    expect(aus.name).toBe('/join/***');
    expect(aus.attributes['url.full']).toBe('https://app.example/#/invite?token=***');
    expect(aus.attributes['http.response.status_code']).toBe(200);
  });
});
