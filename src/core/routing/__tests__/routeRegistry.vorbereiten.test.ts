/**
 * Route „Was fehlt noch“ (Vorbereiten V1, PR-2) hinter dem Schalter `VORBEREITEN_ROUTE_AN` (Stand aus). Zweig N10 des Plans:
 * Schalter aus (Prod-Build) und dreiteilige Adresse = keine Route, App.tsx zeigt „Seite nicht gefunden“ statt einer leeren Seite.
 * Ebene [Kern], ohne eigene Kennung (Schalter-Test; die Seite selbst deckt @VS-028 bis @VS-036 ab).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { vorbereitenRouten, istVorbereitenAdresse, VORBEREITEN_ROUTE_AN } from '../routeRegistry';

const ADRESSE = '/tournament/abc-1/vorbereiten/was-fehlt-noch';

describe('Route „Was fehlt noch“ hinter dem Schalter', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('[Kern] Schalter aus: die Route ist nicht registriert (Vorgabe des Plans)', () => {
    expect(VORBEREITEN_ROUTE_AN).toBe(false);
    expect(vorbereitenRouten(false)).toEqual([]);
  });

  it('[Kern] Schalter an: die Route ist registriert und liefert die Turnier-Kennung', () => {
    const [route] = vorbereitenRouten(true);
    expect(route.name).toBe('vorbereitenWasFehltNoch');
    expect(route.pattern.exec(ADRESSE)?.[1]).toBe('abc-1');
  });

  it('[Kern] Prod-Build mit Schalter aus: die Adresse trifft keine Route, bleibt aber als Vorbereiten-Adresse erkennbar (N10)', async () => {
    vi.stubEnv('DEV', false);
    vi.resetModules();
    const { matchRoute, istVorbereitenAdresse: erkenne } = await import('../routeRegistry');
    expect(matchRoute(ADRESSE)).toBeNull();
    expect(erkenne(ADRESSE)).toBe(true);
  });

  it('[Kern] Entwicklungs-Build: die Seite ist sichtbar', async () => {
    vi.stubEnv('DEV', true);
    vi.resetModules();
    const { matchRoute } = await import('../routeRegistry');
    expect(matchRoute(ADRESSE)).toEqual({ name: 'vorbereitenWasFehltNoch', params: { tournamentId: 'abc-1' } });
  });

  it('[Kern] fremde Adressen sind keine Vorbereiten-Adressen', () => {
    expect(istVorbereitenAdresse('/tournament/abc-1/admin')).toBe(false);
  });
});
