/**
 * Plan „Spiel fortsetzen“, PR-4 (Review #641 K2, K6, K7): Die Texte des Fortsetzens heißen in beiden Sprachen „fortsetzen“ / „continue“ und nie
 * „Rückgängig“ / „Undo“ / „Resume“ (@SL-269, @AP-015); „Nächstes Spiel“ / „Next match“ ist die Taste daneben; die Meldung nach dem Abpfiff hat einen
 * eigenen Schlüssel; der alte Block `footer` (Altlast `resumeMatchAria`) ist weg.
 * Geprüft wird der ausgelieferte Wortlaut der Übersetzungsdateien, nicht der Code.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Json = string | { [key: string]: Json };
const lade = (lang: 'de' | 'en'): { [key: string]: Json } => JSON.parse(readFileSync(join(__dirname, '..', 'locales', lang, 'cockpit.json'), 'utf8')) as { [key: string]: Json };
function wert(lang: 'de' | 'en', schluessel: string): string {
  const treffer = schluessel.split('.').reduce<Json | undefined>((knoten, teil) => (typeof knoten === 'object' ? knoten[teil] : undefined), lade(lang));
  if (typeof treffer !== 'string') { throw new Error(`Schlüssel fehlt: ${lang} ${schluessel}`); }
  return treffer;
}

const FORTSETZEN_SCHLUESSEL = ['leiste.fortsetzen', 'leiste.fortsetzenRest', 'fortsetzenZeile.ende', 'fortsetzenZeile.taste', 'meldung.fortgesetztNachAbpfiff', 'fortsetzen.titel', 'fortsetzen.fortsetzen'];

describe('Fortsetzen-Texte (K2, K6, K7)', () => {
  it.each(FORTSETZEN_SCHLUESSEL)('[Text] @SL-269 K2 %s enthält weder „Rückgängig“ noch „Undo“ noch „Resume“', (schluessel) => {
    expect(wert('de', schluessel)).not.toMatch(/rückgängig/i);
    expect(wert('en', schluessel)).not.toMatch(/undo|resume/i);
  });

  it.each(['leiste.fortsetzen', 'fortsetzenZeile.taste', 'meldung.fortgesetztNachAbpfiff', 'fortsetzen.titel', 'fortsetzen.fortsetzen'])('[Text] @SL-269 K2 %s sagt „fortsetz…“ (DE) und „continue…“ (EN)', (schluessel) => {
    expect(wert('de', schluessel)).toMatch(/fortgesetzt|fortsetzen/i);
    expect(wert('en', schluessel)).toMatch(/continue/i);
  });

  it('[Text] @SL-269 Die Taste neben der Zeile heißt „Nächstes Spiel“ / „Next match“', () => {
    expect(wert('de', 'leiste.weiterNaechstes')).toBe('Nächstes Spiel');
    expect(wert('en', 'leiste.weiterNaechstes')).toBe('Next match');
  });

  it('[Text] K6 die Meldung nach dem Fortsetzen hat einen eigenen Schlüssel und trägt in beiden Sprachen einen Text', () => {
    expect(wert('de', 'meldung.fortgesetztNachAbpfiff')).toBe('Spiel fortgesetzt');
    expect(wert('en', 'meldung.fortgesetztNachAbpfiff')).toBe('Match continued');
  });

  it('[Text] K7 der Altlast-Block `footer` (resumeMatchAria) ist in beiden Sprachen entfernt', () => {
    expect(lade('de').footer).toBeUndefined();
    expect(lade('en').footer).toBeUndefined();
  });
});
