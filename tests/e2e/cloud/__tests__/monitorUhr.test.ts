/**
 * Test-Hilfe `stelleMonitorUhr` (turniertag/steps/monitorUhr.ts), Befund C-TEST-MONITORUHR-ROUTE-NACH-SCHLUSS: Der Monitor
 * fragt dauernd ab; schließt Seite oder Kontext während einer Abfrage, darf die Hilfe nicht werfen (sonst ist der Lauf rot,
 * obwohl alle Tests bestehen). Bei offener Seite muss jeder Fehler weiter werfen. Meldungen und Zustände wie nachgestellt
 * mit Playwright 1.66.1.
 */
import type { Page, Route } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { stelleMonitorUhr } from '../turniertag/steps/monitorUhr';

interface Lage { seiteZu?: boolean; kontextZu?: boolean; holen?: Error; lesen?: Error }

/** Ruft den von der Hilfe angemeldeten Handler einmal auf; liefert, was er beantwortet hat. */
async function abfrage(lage: Lage): Promise<unknown[]> {
  let handler: ((route: Route) => Promise<void>) | undefined;
  const page = {
    route: async (_muster: string, h: (route: Route) => Promise<void>) => { handler = h; },
    isClosed: () => lage.seiteZu ?? false,
    context: () => ({ isClosed: () => lage.kontextZu ?? false }),
  } as unknown as Page;
  const beantwortet: unknown[] = [];
  const route = {
    fetch: async () => {
      if (lage.holen) { throw lage.holen; }
      return { json: async () => { if (lage.lesen) { throw lage.lesen; } return { server_now: 1 }; } };
    },
    fulfill: async (antwort: { json: unknown }) => { beantwortet.push(antwort.json); },
  } as unknown as Route;
  await stelleMonitorUhr(page, 5_000_000);
  await handler!(route);
  return beantwortet;
}

const KEIN_KONTEXT = new Error('route.fetch: Protocol error (Storage.getCookies): Failed to find browser context for id X');
const VERWORFEN = new Error('apiResponse.json: Response has been disposed');
const NETZ = new Error('route.fetch: connect ECONNREFUSED 127.0.0.1:54321');

describe('Test-Hilfe stellt die Monitor-Uhr (C-TEST-MONITORUHR-ROUTE-NACH-SCHLUSS)', () => {
  it('ersetzt server_now durch die gestellte Uhrzeit', async () => {
    const [inhalt] = (await abfrage({})) as Array<{ server_now: number }>;
    expect(inhalt.server_now).toBeGreaterThanOrEqual(5_000_000);
  });

  it('Seite während der Abfrage geschlossen (Kontext meldet es noch nicht): kein Fehler', async () => {
    await expect(abfrage({ seiteZu: true, holen: KEIN_KONTEXT })).resolves.toEqual([]);
  });

  it('Kontext schließt während des Lesens der Antwort (Seite meldet es noch nicht): kein Fehler', async () => {
    await expect(abfrage({ kontextZu: true, lesen: VERWORFEN })).resolves.toEqual([]);
  });

  it('Gegenbeispiel: bei offener Seite wirft ein Fehler beim Holen weiter', async () => {
    await expect(abfrage({ holen: NETZ })).rejects.toBe(NETZ);
    await expect(abfrage({ holen: KEIN_KONTEXT })).rejects.toBe(KEIN_KONTEXT);
  });

  it('Gegenbeispiel: bei offener Seite wirft eine unlesbare Antwort weiter', async () => {
    const kaputt = new SyntaxError('Unexpected token < in JSON at position 0');
    await expect(abfrage({ lesen: kaputt })).rejects.toBe(kaputt);
  });
});
