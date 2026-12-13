import { describe, expect, it } from 'vitest';
import { anzeigeFuerLage, bestimmeLage, zaehlbeginn } from '../lage';
import { DATUM, JETZT, turnier } from './fixtures';

const lageVon = (t: Parameters<typeof turnier>[0]) => bestimmeLage(turnier(t), JETZT, 'Europe/Berlin');

describe('Zählbeginn-Tabelle (@VS-035 Z3, Z4; Z1, Z2 und Gast prüft berechne.test.ts)', () => {
  it('@VS-035 Z3 [Kern] Turniertag in 5 Tagen: Bildschirm, Lautsprecher, Helfer-Handy nur als Hinweis, zählen nicht (Tabelle; PR-3 stellt auf berechneZeilen um)', () => {
    const lage = lageVon({ datum: DATUM.in5Tagen });
    for (const art of ['bildschirm', 'lautsprecher', 'helferHandy'] as const) {
      expect(zaehlbeginn(art, lage, false)).toBe('hinweis');
    }
  });

  it('@VS-035 Z4 [Kern] heute ist Turniertag: die drei Geräte-Zeilen zählen mit (Tabelle; PR-3 stellt auf berechneZeilen um)', () => {
    const lage = lageVon({ datum: DATUM.heute });
    expect(lage.tag).toBe('turniertag');
    for (const art of ['bildschirm', 'lautsprecher', 'helferHandy'] as const) {
      expect(zaehlbeginn(art, lage, false)).toBe('zaehlt');
    }
  });

  it('Zählbeginn-Tabelle (Vorarbeit): Geräte hängen nur am Tag, Helfer-Zuteilung am Status', () => {
    expect(zaehlbeginn('bildschirm', lageVon({ fertiggestellt: false, datum: DATUM.heute }), false)).toBe('zaehlt');
    expect(zaehlbeginn('feldOhneHelfer', lageVon({ fertiggestellt: false, datum: DATUM.heute }), false)).toBe('keine');
    expect(zaehlbeginn('feldOhneHelfer', lageVon({ datum: DATUM.heute }), false)).toBe('zaehlt');
  });

  it('Zählbeginn-Tabelle (Vorarbeit): Gast hat nie Helfer- und Geräte-Zeilen', () => {
    for (const t of [{ fertiggestellt: false }, { datum: DATUM.in5Tagen }, { datum: DATUM.heute }]) {
      const lage = lageVon(t);
      for (const art of ['feldOhneHelfer', 'anfrageWartet', 'bildschirm', 'lautsprecher', 'helferHandy', 'testton'] as const) {
        expect(zaehlbeginn(art, lage, true)).toBe('keine');
      }
    }
  });

  it('Zählbeginn-Tabelle (Vorarbeit): „unversendet“ bleibt auch bei beendet und nach dem Turniertag sichtbar (H3)', () => {
    expect(zaehlbeginn('unversendet', lageVon({ beendet: true }), false)).toBe('zaehlt');
    expect(zaehlbeginn('unversendet', lageVon({ datum: '2026-12-09' }), false)).toBe('zaehlt');
    expect(zaehlbeginn('teamname', lageVon({ beendet: true }), false)).toBe('keine');
  });
});

describe('Lage aus Status und Tag (H1, Hilfstests ohne Kennung)', () => {
  it('Status und Tag sind getrennt: ein Entwurf kennt den Vortag und den Turniertag', () => {
    expect(lageVon({ fertiggestellt: false, datum: DATUM.morgen })).toEqual({ status: 'entwurf', tag: 'vortag' });
    expect(lageVon({ fertiggestellt: false, datum: DATUM.heute })).toEqual({ status: 'entwurf', tag: 'turniertag' });
  });

  it('Lage aus Datum und Stand: Vortag, Turniertag, beendet, Tag vorbei', () => {
    expect(lageVon({ datum: DATUM.in5Tagen })).toEqual({ status: 'fertig', tag: 'vorher' });
    expect(lageVon({ datum: DATUM.morgen }).tag).toBe('vortag');
    expect(lageVon({ datum: DATUM.heute, beendet: true })).toEqual({ status: 'beendet', tag: 'turniertag' });
    expect(lageVon({ datum: '2026-12-09' }).tag).toBe('danach');
    expect(lageVon({ datum: null }).tag).toBe('vorher');
  });

  it('die Lage rechnet in Turnier-Ortszeit, nicht in UTC', () => {
    const spaetAmAbend = new Date('2026-12-10T23:30:00Z'); // 11.12., 00:30 in Berlin
    expect(bestimmeLage(turnier({ datum: DATUM.morgen }), spaetAmAbend, 'Europe/Berlin').tag).toBe('turniertag');
  });

  it('Karte und Zahl oben hängen nur am Tag, auch im Entwurf', () => {
    expect(anzeigeFuerLage(lageVon({ fertiggestellt: false, datum: DATUM.in5Tagen }))).toEqual({ karte: true, zahlOben: false });
    expect(anzeigeFuerLage(lageVon({ fertiggestellt: false, datum: DATUM.morgen }))).toEqual({ karte: true, zahlOben: true });
    expect(anzeigeFuerLage(lageVon({ fertiggestellt: false, datum: DATUM.heute }))).toEqual({ karte: false, zahlOben: false });
  });
});
