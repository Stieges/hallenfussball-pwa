/**
 * Regeln "Aufbau nach Fenster" (reine Funktion, Ebene "Regel"), aus dem Gherkin von @AB-002 und @AB-013
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md), nicht aus dem Code abgelesen.
 *
 * @AB-002: Die drei Handy-Zeilen (Handy hoch 390, Handy hoch 360, Tablet hoch 768) verlangen den Handy-Aufbau, den es in
 * Scheibe 1 nicht gibt (Handy-Aufbau: Scheibe 3). Sie stehen als `it.fails`; der Hinweis ("hinweis") zaehlt NICHT als Erfuellung.
 */
import { describe, expect, it } from 'vitest';
import { aufbauFuer } from '../aufbauFuer';

const offen = { links: true, rechts: true };
const eingeklappt = { links: false, rechts: false };

describe('@AB-002 Der Aufbau folgt Breite und Drehung des Geräts [Regel]', () => {
  it('@AB-002 Zeile 4 [Regel] Tablet quer 1024 × 768: Laptop-Aufbau, beide Seitenleisten offen', () => {
    expect(aufbauFuer({ breite: 1024, hoehe: 768, quer: true })).toEqual({ aufbau: 'laptop', start: offen });
  });

  it('@AB-002 Zeile 5 [Regel] Tablet quer 768 × 540: Laptop-Aufbau, beide Seitenleisten zunächst eingeklappt', () => {
    expect(aufbauFuer({ breite: 768, hoehe: 540, quer: true })).toEqual({ aufbau: 'laptop', start: eingeklappt });
  });

  it('@AB-002 Zeile 6 [Regel] Handy quer 844 × 390: Laptop-Aufbau, beide Seitenleisten zunächst eingeklappt', () => {
    expect(aufbauFuer({ breite: 844, hoehe: 390, quer: true })).toEqual({ aufbau: 'laptop', start: eingeklappt });
  });

  it('@AB-002 Zeile 7 [Regel] Laptop 1440 × 900: Laptop-Aufbau, beide Seitenleisten offen', () => {
    expect(aufbauFuer({ breite: 1440, hoehe: 900, quer: true })).toEqual({ aufbau: 'laptop', start: offen });
  });

  // BEFRISTET (Scheibe 3, Handy-Aufbau; Befund C-ARBEITSPLATZ-HANDY-AUFBAU-FEHLT, Eintrag in BEFUNDE-HEUTIGER-CODE.md durch die Hauptsitzung): Scheibe 1 hat keinen Handy-Aufbau; der Hinweis ersetzt ihn und zaehlt nicht als Erfuellung.
  it.fails('@AB-002 Zeile 1 [Regel] Handy hoch 390 × 844: Handy-Aufbau (it.fails bis Scheibe 3, Handy-Aufbau, C-ARBEITSPLATZ-HANDY-AUFBAU-FEHLT)', () => {
    expect(aufbauFuer({ breite: 390, hoehe: 844, quer: false }).aufbau).toBe('handy');
  });

  it.fails('@AB-002 Zeile 2 [Regel] Handy hoch 360 × 640: Handy-Aufbau (it.fails bis Scheibe 3, Handy-Aufbau, C-ARBEITSPLATZ-HANDY-AUFBAU-FEHLT)', () => {
    expect(aufbauFuer({ breite: 360, hoehe: 640, quer: false }).aufbau).toBe('handy');
  });

  it.fails('@AB-002 Zeile 3 [Regel] Tablet hoch 768 × 1024: Handy-Aufbau (it.fails bis Scheibe 3, Handy-Aufbau, C-ARBEITSPLATZ-HANDY-AUFBAU-FEHLT)', () => {
    expect(aufbauFuer({ breite: 768, hoehe: 1024, quer: false }).aufbau).toBe('handy');
  });
});

describe('@AB-013 Bei wenig Platz starten beide Seitenleisten eingeklappt, bei viel Platz offen [Regel]', () => {
  it('@AB-013 Zeile 1 [Regel] 1440 × 900: beide offen', () => {
    expect(aufbauFuer({ breite: 1440, hoehe: 900, quer: true }).start).toEqual(offen);
  });

  it('@AB-013 Zeile 2 [Regel] 1024 × 768: beide offen', () => {
    expect(aufbauFuer({ breite: 1024, hoehe: 768, quer: true }).start).toEqual(offen);
  });

  it('@AB-013 Zeile 3 [Regel] 768 × 540 quer: beide eingeklappt (Mitte sonst unter 480 Bildpunkte schmal)', () => {
    expect(aufbauFuer({ breite: 768, hoehe: 540, quer: true }).start).toEqual(eingeklappt);
  });

  it('@AB-013 Zeile 4 [Regel] 1200 × 560: beide eingeklappt (Fenster niedriger als 600 Bildpunkte, Vorschlag im Record)', () => {
    expect(aufbauFuer({ breite: 1200, hoehe: 560, quer: true }).start).toEqual(eingeklappt);
  });
});

describe('Festlegungen ohne Kennung zu @AB-002 und @AB-013 (Umbruchpunkte „ab 1024 oder ab 768 quer“, Record-Kommentar zu @AB-002) [Regel]', () => {
  it('Festlegung (ohne Kennung) [Regel] ein hohes Desktop-Fenster 1100 × 1200 bekommt den Laptop-Aufbau', () => {
    expect(aufbauFuer({ breite: 1100, hoehe: 1200, quer: false }).aufbau).toBe('laptop');
  });

  it('Festlegung (ohne Kennung) [Regel] 768 quer ist Laptop-Aufbau, 767 quer nicht', () => {
    expect(aufbauFuer({ breite: 768, hoehe: 500, quer: true }).aufbau).toBe('laptop');
    expect(aufbauFuer({ breite: 767, hoehe: 500, quer: true }).aufbau).toBe('hinweis');
  });

  it('Festlegung (ohne Kennung) [Regel] 1023 hoch ist Hinweis, 1024 hoch ist Laptop-Aufbau', () => {
    expect(aufbauFuer({ breite: 1023, hoehe: 1300, quer: false }).aufbau).toBe('hinweis');
    expect(aufbauFuer({ breite: 1024, hoehe: 1300, quer: false }).aufbau).toBe('laptop');
  });

  it('Festlegung (ohne Kennung) [Regel] beide Leisten starten offen ab Breite 1024 und Höhe 600, davor eingeklappt', () => {
    expect(aufbauFuer({ breite: 1024, hoehe: 600, quer: true }).start).toEqual(offen);
    expect(aufbauFuer({ breite: 1023, hoehe: 768, quer: true }).start).toEqual(eingeklappt);
    expect(aufbauFuer({ breite: 1024, hoehe: 599, quer: true }).start).toEqual(eingeklappt);
  });
});

describe('@AB-069 Ab 1024 Breite gilt der Laptop-Aufbau, auch hochkant; Tablets hochkant unter 1024 Breite bekommen den Handy-Aufbau [Regel]', () => {
  const eingeklapptStart = { links: false, rechts: false };

  it.each([
    ['Zeile 1', 'iPad Pro hoch 1024 × 1366', 1024, 1366, offen],
    ['Zeile 2', 'Fenster hoch 1100 × 1200', 1100, 1200, offen],
    ['Zeile 3', 'Bildschirm hochkant 1080 × 1920', 1080, 1920, offen],
    ['Zeile 7', 'Fenster hoch 1024 × 1400 (Grenze: genau 1024)', 1024, 1400, offen],
    ['Zeile 8', 'Tablet quer 1024 × 768', 1024, 768, offen],
  ] as const)('@AB-069 %s [Regel] %s: Laptop-Aufbau, beide Seitenleisten offen', (_zeile, _geraet, breite, hoehe, start) => {
    expect(aufbauFuer({ breite, hoehe, quer: breite > hoehe })).toEqual({ aufbau: 'laptop', start });
  });

  it('@AB-069 Zeile 9 [Regel] Tablet quer 768 × 540: Laptop-Aufbau, beide Seitenleisten zunächst eingeklappt (@AB-002)', () => {
    expect(aufbauFuer({ breite: 768, hoehe: 540, quer: true })).toEqual({ aufbau: 'laptop', start: eingeklapptStart });
  });

  // BEFRISTET (Scheibe 3, Handy-Aufbau; Befund C-ARBEITSPLATZ-HANDY-AUFBAU-FEHLT): Scheibe 1 hat keinen Handy-Aufbau, der Hinweis zählt nicht als Erfüllung.
  it.fails.each([
    ['Zeile 4', 'Tablet hoch 820 × 1180', 820, 1180],
    ['Zeile 5', 'Tablet hoch 768 × 1024', 768, 1024],
    ['Zeile 6', 'Fenster hoch 1023 × 1400 (Grenze: 1 Bildpunkt unter 1024)', 1023, 1400],
    ['Zeile 10', 'Handy hoch 390 × 844', 390, 844],
  ] as const)('@AB-069 %s [Regel] %s: Handy-Aufbau (it.fails bis Scheibe 3, C-ARBEITSPLATZ-HANDY-AUFBAU-FEHLT)', (_zeile, _geraet, breite, hoehe) => {
    expect(aufbauFuer({ breite, hoehe, quer: false }).aufbau).toBe('handy');
  });
});
