/**
 * Anzeige einer Zeile (Hilfstest der Hülle, PR-2, ohne eigene Kennung): stützt @VS-025 („nicht prüfbar, kein Netz“ mit letztem Wert und Zeit)
 * und @VS-030 (Gast: Satz statt Mangel). Ebene [Kern]: reine Funktion mit echten deutschen Texten.
 */
import { describe, it, expect, vi } from 'vitest';
import i18next from 'i18next';
import { initRealDeI18n } from '../../../test/realDeI18n';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

import type { ChecklistenZeile } from '../../../core/vorbereiten/checkliste/zeile';
import { zeilenAnzeige } from '../model/zeilenAnzeige';
import { sprungPfad, wasFehltNochPfad } from '../model/sprungZiel';

const t = i18next.getFixedT('de', 'vorbereiten');
const um = new Date('2026-12-13T10:00:00Z');
const zeit = (): string => '11:00';
const zeile = (ueber: Partial<ChecklistenZeile>): ChecklistenZeile => ({
  schluessel: 'x', art: 'teamname', herkunft: 'V1', stand: 'offen', sichtbarFuer: 'berechtigte', ziel: { punkt: 'teams' }, parameter: {}, abhakbar: false, ...ueber,
});

describe('zeilenAnzeige', () => {
  it('[Kern] offener Teamname: Titel im Plural und fester Zusatz', () => {
    const a = zeilenAnzeige(zeile({ parameter: { anzahl: 2 } }), t, zeit);
    expect(a).toMatchObject({ titel: '2 Teamnamen fehlen', standWort: 'offen', ziel: 'Teams' });
  });

  it('[Kern] nicht prüfbar ohne Netz nennt den Grund und den Zeitpunkt der letzten Messung', () => {
    const a = zeilenAnzeige(zeile({ art: 'onlineGeteilt', stand: 'nichtPruefbar', parameter: { grund: 'keinNetz' }, messung: { wert: 'ja', gemessenUm: um } }), t, zeit);
    expect(a.standWort).toBe('nicht prüfbar');
    expect(a.text).toContain('Kein Netz');
    expect(a.text).toContain('11:00');
  });

  it('[Kern] Gast-Turnier: „Nur auf diesem Gerät“ mit dem Satz „wende dich an ihn“', () => {
    const a = zeilenAnzeige(zeile({ art: 'onlineGeteilt', stand: 'hinweis', parameter: { gast: 1 } }), t, zeit);
    expect(a.titel).toBe('Nur auf diesem Gerät');
    expect(a.text).toContain('wende dich an ihn');
  });
});

describe('sprungPfad', () => {
  it('[Kern] jede Zeile springt zu einer Bestandsadresse des Turniers und trägt den Rückweg', () => {
    for (const punkt of ['grunddaten', 'teams', 'spielplan', 'regelnUndZeiten', 'sichtbarkeit', 'erscheinungUndSponsoren', 'personen', 'gefahrenbereich', 'turniertagBildschirme', 'turniertagTon', 'turniertagHelfer', 'geraet'] as const) {
      const pfad = sprungPfad({ punkt }, 'abc-1');
      expect(pfad).toMatch(/^\/tournament\/abc-1\//);
      expect(pfad.endsWith('?von=was-fehlt-noch')).toBe(true);
    }
    expect(wasFehltNochPfad('abc-1')).toBe('/tournament/abc-1/vorbereiten/was-fehlt-noch');
  });
});
