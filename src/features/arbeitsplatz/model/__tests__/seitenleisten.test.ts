/**
 * Regeln der Seitenleisten (reine Funktion, Ebene "Regel"), aus dem Gherkin von @AB-011, @AB-012 und @AB-013
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md). Das Merken je Gerät (Neuladen) prüft
 * hooks/__tests__/useSeitenleistenZustand.test.tsx (Ebene "Hook").
 */
import { describe, expect, it } from 'vitest';
import { seitenleistenNach, type SeitenleistenAktion, type SeitenleistenZustand } from '../seitenleisten';

const beideOffen: SeitenleistenZustand = { links: true, rechts: true };
const beideZu: SeitenleistenZustand = { links: false, rechts: false };
const nurLinksOffen: SeitenleistenZustand = { links: true, rechts: false };

describe('@AB-011 Eine Seitenleiste klappt nie von selbst auf [Regel]', () => {
  const ereignisse: ReadonlyArray<readonly [number, string, SeitenleistenAktion]> = [
    [1, 'eine neue Helfer-Anfrage eintrifft', { art: 'helferAnfrage' }],
    [2, 'ein Bildschirm die Verbindung verliert', { art: 'bildschirmVerbindungVerloren' }],
    [3, 'auf einem zweiten Gerät ein Tor eingetragen wird', { art: 'torAufZweitemGeraet' }],
    [4, 'Spiel 11 abgepfiffen wird', { art: 'spielAbgepfiffen' }],
  ];

  it.each(ereignisse)('@AB-011 Zeile %i [Regel] wenn %s, bleibt die rechte Spalte eingeklappt', (_zeile, _titel, aktion) => {
    const vorher = { links: true, rechts: false };
    const nachher = seitenleistenNach(vorher, aktion);
    expect(nachher.rechts).toBe(false);
    expect(nachher).toBe(vorher); // gleicher Zustand, nichts wird angefasst
  });
});

describe('@AB-012 "Vollbild" klappt beide Seitenleisten weg und wieder auf [Regel]', () => {
  it('@AB-012 Schritt 1 [Regel] "Vollbild" tippen: beide Seitenleisten sind eingeklappt', () => {
    expect(seitenleistenNach(beideOffen, { art: 'vollbild' })).toEqual(beideZu);
  });

  it('@AB-012 Schritt 4 [Regel] ein zweiter Tipp auf "Vollbild" klappt beide Seitenleisten wieder auf', () => {
    expect(seitenleistenNach(seitenleistenNach(beideOffen, { art: 'vollbild' }), { art: 'vollbild' })).toEqual(beideOffen);
  });
});

describe('@AB-013 Eine aufgeklappte Seitenleiste bleibt offen, bis sie wieder eingeklappt wird [Regel]', () => {
  it('@AB-013 Schritt "klappt Olli eine auf, bleibt sie offen" [Regel] kein anderes Ereignis schließt sie', () => {
    let zustand = seitenleistenNach(beideZu, { art: 'linksUmklappen' });
    expect(zustand).toEqual(nurLinksOffen);
    for (const art of ['helferAnfrage', 'bildschirmVerbindungVerloren', 'torAufZweitemGeraet', 'spielAbgepfiffen'] as const) {
      zustand = seitenleistenNach(zustand, { art });
    }
    expect(zustand.links).toBe(true);
    expect(seitenleistenNach(zustand, { art: 'linksUmklappen' })).toEqual(beideZu);
  });
});

describe('Festlegung ohne Kennung zu @AB-012 [Regel]', () => {
  it('Festlegung (ohne Kennung) [Regel] „Vollbild“ klappt bei nur einer offenen Leiste beide ein (Mockup 3f)', () => {
    expect(seitenleistenNach(nurLinksOffen, { art: 'vollbild' })).toEqual(beideZu);
    expect(seitenleistenNach({ links: false, rechts: true }, { art: 'vollbild' })).toEqual(beideZu);
  });
});
