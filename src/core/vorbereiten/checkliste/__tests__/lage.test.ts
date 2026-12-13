import { describe, expect, it } from 'vitest';
import { anzeigeFuerLage, bestimmeLage, zaehlbeginn } from '../lage';
import { DATUM, JETZT, turnier } from './fixtures';

const lageVon = (t: Parameters<typeof turnier>[0]) => bestimmeLage(turnier(t), JETZT, 'Europe/Berlin');

describe('Lage und Zählbeginn', () => {
  it('@VS-035 Z1 [Kern] Konto, fertiggestellt, Turniertag in 5 Tagen: Helfer-Zeilen zählen, Geräte-Zeilen nur als Hinweis', () => {
    const lage = lageVon({ datum: DATUM.in5Tagen });
    expect(lage).toBe('fertigVorTag');
    expect(zaehlbeginn('feldOhneHelfer', lage, false)).toBe('zaehlt');
    expect(zaehlbeginn('anfrageWartet', lage, false)).toBe('zaehlt');
  });

  it('@VS-035 Z2 [Kern] Konto, noch ein Entwurf: Feld ohne Helfer und Anfrage stehen noch nicht da', () => {
    const lage = lageVon({ fertiggestellt: false });
    expect(lage).toBe('entwurf');
    expect(zaehlbeginn('feldOhneHelfer', lage, false)).toBe('keine');
    expect(zaehlbeginn('anfrageWartet', lage, false)).toBe('keine');
  });

  it('@VS-035 Z3 [Kern] Turniertag in 5 Tagen: Bildschirm, Lautsprecher, Helfer-Handy nur als Hinweis, zählen nicht', () => {
    const lage = lageVon({ datum: DATUM.in5Tagen });
    for (const art of ['bildschirm', 'lautsprecher', 'helferHandy'] as const) {
      expect(zaehlbeginn(art, lage, false)).toBe('hinweis');
    }
  });

  it('@VS-035 Z4 [Kern] heute ist Turniertag: die drei Geräte-Zeilen zählen mit', () => {
    const lage = lageVon({ datum: DATUM.heute });
    expect(lage).toBe('turniertag');
    for (const art of ['bildschirm', 'lautsprecher', 'helferHandy'] as const) {
      expect(zaehlbeginn(art, lage, false)).toBe('zaehlt');
    }
  });

  it('@VS-035 Gegenbeispiel [Kern] Gast: keine Helfer- und keine Geräte-Zeilen, „nicht online geteilt“ nur als Hinweis', () => {
    for (const lage of ['fertigVorTag', 'vortag', 'turniertag'] as const) {
      for (const art of ['feldOhneHelfer', 'anfrageWartet', 'bildschirm', 'lautsprecher', 'helferHandy', 'testton'] as const) {
        expect(zaehlbeginn(art, lage, true)).toBe('keine');
      }
      expect(zaehlbeginn('onlineGeteilt', lage, true)).toBe('hinweis');
    }
  });

  it('@VS-029 [Kern] Lage aus Datum und Stand: Vortag ist der Tag vor dem Turniertag, beendet ist vorbei', () => {
    expect(lageVon({ datum: DATUM.morgen })).toBe('vortag');
    expect(lageVon({ datum: DATUM.heute })).toBe('turniertag');
    expect(lageVon({ datum: DATUM.heute, beendet: true })).toBe('vorbei');
  });

  it('@VS-029 [Kern] die Lage rechnet in Turnier-Ortszeit, nicht in UTC', () => {
    const spaetAmAbend = new Date('2026-12-10T23:30:00Z'); // 11.12., 00:30 in Berlin
    expect(bestimmeLage(turnier({ datum: DATUM.morgen }), spaetAmAbend, 'Europe/Berlin')).toBe('turniertag');
  });

  it('@VS-029 [Kern] Karte und Zahl oben je Lage: Karte bis zum Vortag, Zahl oben am Vortag, am Turniertag keine Karte', () => {
    expect(anzeigeFuerLage('entwurf')).toEqual({ karte: true, zahlOben: false });
    expect(anzeigeFuerLage('fertigVorTag')).toEqual({ karte: true, zahlOben: false });
    expect(anzeigeFuerLage('vortag')).toEqual({ karte: true, zahlOben: true });
    expect(anzeigeFuerLage('turniertag')).toEqual({ karte: false, zahlOben: false });
  });
});
