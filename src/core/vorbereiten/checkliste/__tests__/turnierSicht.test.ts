/**
 * Brücke vom echten Turnier zur Sicht des Rechenkerns (Hilfstests der Hülle von „Was fehlt noch“, PR-2, ohne eigene Kennung):
 * stützen @VS-022 (Teams, Spielplan, Fertigstellen) und @VS-025 (Felder ohne Helfer). Ebene [Kern].
 */
import { describe, it, expect } from 'vitest';
import { createMockTeams, createMockTournament } from '../../../../test/factories';
import { felderOhneHelfer, turnierSichtVon } from '../turnierSicht';

const mitglied = (feld: number | null, ueber: Partial<{ controls: number[]; revokedAt: string | null; mode: string }> = {}) =>
  ({ field: feld, controls: [], revokedAt: null, mode: 'scorer', ...ueber });

describe('turnierSichtVon', () => {
  it('[Kern] Entwurf ohne Spielplan: nicht fertiggestellt, nicht beendet, Spielplan nicht erzeugt', () => {
    const sicht = turnierSichtVon(createMockTournament({ status: 'draft', matches: [] }), false);
    expect(sicht).toMatchObject({ fertiggestellt: false, beendet: false, spielplanErzeugt: false, gast: false });
  });

  it('[Kern] festgelegtes Turnier ist fertiggestellt; abgeschlossenes zählt als beendet', () => {
    expect(turnierSichtVon(createMockTournament({ status: 'published' }), false).fertiggestellt).toBe(true);
    const fertig = turnierSichtVon(createMockTournament({ status: 'published', lifecycleStatus: 'finished' }), false);
    expect(fertig).toMatchObject({ fertiggestellt: true, beendet: true });
  });

  it('[Kern] entfernte Teams zählen nicht; Datum und Startzeit werden aus den Turnierfeldern gelesen', () => {
    const teams = createMockTeams(4);
    teams[3] = { ...teams[3], isRemoved: true };
    const sicht = turnierSichtVon(createMockTournament({ teams, startDate: '2026-12-20', startTime: '09:30' }), true);
    expect(sicht.teams).toHaveLength(3);
    expect(sicht).toMatchObject({ datum: '2026-12-20', startzeit: '09:30', gast: true });
  });
});

describe('felderOhneHelfer', () => {
  it('[Kern] ohne Helfer fehlt jedes Feld', () => {
    expect(felderOhneHelfer({ requests: [], members: [] }, 2)).toEqual([1, 2]);
  });

  it('[Kern] ein zugeteiltes Feld oder ein gesteuertes Feld ist besetzt', () => {
    expect(felderOhneHelfer({ requests: [], members: [mitglied(1), mitglied(null, { controls: [3] })] }, 3)).toEqual([2]);
  });

  it('[Kern] ein entzogener Helfer und ein Zuschauer besetzen kein Feld', () => {
    const antwort = { requests: [], members: [mitglied(1, { revokedAt: '2026-12-01T10:00:00Z' }), mitglied(2, { mode: 'viewer' })] };
    expect(felderOhneHelfer(antwort, 2)).toEqual([1, 2]);
  });
});
