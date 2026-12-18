/**
 * @SL-281 bis @SL-285 [Modell]: welche Taste im offenen Strafstoß-Dialog was auslöst (`strafstossTaste`).
 * Gherkin: docs/anforderungen/2026-10-02_spiel-leiten.md. Rein, ohne React.
 */
import { describe, it, expect } from 'vitest';
import { OEFFNEN_TASTE, oeffnenTaste, strafstossTaste, type StrafstossTastenLage } from '../model/strafstossTaste';
import type { TastenEreignis } from '../model/shortcutKey';

const taste = (key: string, extra: Partial<TastenEreignis> = {}): TastenEreignis => ({
  key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, isComposing: false, type: 'keydown', ...extra,
});
const lage = (extra: Partial<StrafstossTastenLage> = {}): StrafstossTastenLage => ({
  istEingabe: false, fremderKnopf: false, wartetNummer: false, entschieden: false, busy: false, kannKorrigieren: true, ...extra,
});
const O = OEFFNEN_TASTE.toLowerCase();
const aktion = (e: TastenEreignis, l: StrafstossTastenLage = lage()) => strafstossTaste(e, l).aktion;

describe('@SL-282 [Modell] Taste → Schuss', () => {
  it('@SL-282 Zeile „T“: ein Treffer', () => { expect(aktion(taste('t'))).toBe('tor'); expect(aktion(taste('T', { shiftKey: true }))).toBe('tor'); });
  it('@SL-282 Zeile „Enter“: ein Treffer', () => { expect(aktion(taste('Enter'))).toBe('tor'); });
  it('@SL-282 Zeile „D“: ein Fehlschuss', () => { expect(aktion(taste('d'))).toBe('daneben'); });
  it('@SL-282 Enter nach T und Nummer übernimmt den Schuss (auch im Feld der Nummer)', () => {
    expect(aktion(taste('Enter'), lage({ wartetNummer: true }))).toBe('uebernehmen');
    expect(aktion(taste('Enter'), lage({ wartetNummer: true, istEingabe: true }))).toBe('uebernehmen');
  });
});

describe('@SL-283 [Modell] leeres Enter bestätigt ohne Nummer', () => {
  it('@SL-283 wartet der Dialog auf die Nummer, ist auch ein Enter ohne Ziffer „übernehmen“', () => {
    expect(aktion(taste('Enter'), lage({ wartetNummer: true }))).toBe('uebernehmen');
  });
});

describe('@SL-284 [Modell] Strg/Cmd+Z', () => {
  it('@SL-284 Strg+Z und Cmd+Z nehmen den letzten Schuss zurück, der Browser behält die Taste nicht', () => {
    expect(strafstossTaste(taste('z', { ctrlKey: true }), lage())).toEqual({ aktion: 'rueckgaengig', verhindern: true });
    expect(aktion(taste('z', { metaKey: true }))).toBe('rueckgaengig');
  });
  it('@SL-284 Gegenbeispiel: ohne Schuss zum Korrigieren bleibt Strg+Z dem Browser', () => {
    expect(strafstossTaste(taste('z', { ctrlKey: true }), lage({ kannKorrigieren: false }))).toEqual({ aktion: null, verhindern: false });
  });
  it('@SL-284 Gegenbeispiel (wie @SL-144): im Feld der Nummer bleibt Strg+Z das Rückgängig des Browsers', () => {
    expect(strafstossTaste(taste('z', { ctrlKey: true }), lage({ istEingabe: true }))).toEqual({ aktion: null, verhindern: false });
  });
  it('@SL-284 Umschalt+Strg+Z und Strg+T bleiben dem Browser', () => {
    expect(aktion(taste('z', { ctrlKey: true, shiftKey: true }))).toBeNull();
    expect(aktion(taste('t', { ctrlKey: true }))).toBeNull();
  });
});

describe('@SL-282 [Modell] Eingabe per IME (N2)', () => {
  it('@SL-282 während einer Eingabe-Komposition (isComposing) löst keine Taste etwas aus', () => {
    expect(strafstossTaste(taste('t', { isComposing: true }), lage())).toEqual({ aktion: null, verhindern: false });
    expect(strafstossTaste(taste('Enter', { isComposing: true }), lage({ wartetNummer: true, istEingabe: true }))).toEqual({ aktion: null, verhindern: false });
    expect(oeffnenTaste(taste(O, { isComposing: true }), { istEingabe: false, dialogOffen: false })).toBe(false);
  });
});

describe('@SL-287 [Modell] Esc bei wartender Nummer', () => {
  it('@SL-287 Esc mit wartender Nummer (auch im Nummernfeld): Schuss ohne Nummer, die Taste bleibt dem Dialog verwehrt', () => {
    expect(strafstossTaste(taste('Escape'), lage({ wartetNummer: true, istEingabe: true }))).toEqual({ aktion: 'ohneNummer', verhindern: true });
    expect(strafstossTaste(taste('Escape'), lage({ wartetNummer: true }))).toEqual({ aktion: 'ohneNummer', verhindern: true });
  });
  it('@SL-287 Gegenbeispiel (@SL-281): ohne wartende Nummer gehört Esc dem Dialog (schließt)', () => {
    expect(strafstossTaste(taste('Escape'), lage())).toEqual({ aktion: null, verhindern: false });
  });
});

describe('@SL-285 [Modell] im Dialog wirken nur seine eigenen Tasten', () => {
  it.each(['1', '2', 'f', 'j', 'F', ' ', 'v', O, '?'])('@SL-285 Taste „%s“ löst nichts aus und bleibt unberührt', (k) => {
    expect(strafstossTaste(taste(k), lage())).toEqual({ aktion: null, verhindern: false });
  });
  it('@SL-285 in Eingabefeldern löst nur Enter (mit wartender Nummer) etwas aus', () => {
    expect(aktion(taste('t'), lage({ istEingabe: true }))).toBeNull();
    expect(aktion(taste('d'), lage({ istEingabe: true }))).toBeNull();
    expect(aktion(taste('Enter'), lage({ istEingabe: true }))).toBeNull();
  });
  it('@SL-285 auf einem anderen Knopf (z. B. „Abbrechen“) gehört Enter dem Knopf', () => {
    expect(strafstossTaste(taste('Enter'), lage({ fremderKnopf: true }))).toEqual({ aktion: null, verhindern: false });
  });
  it('@SL-285 steht der Sieger fest oder ist ein Schuss unterwegs, erfasst keine Taste einen weiteren Schuss', () => {
    expect(aktion(taste('t'), lage({ entschieden: true }))).toBeNull();
    expect(aktion(taste('t'), lage({ busy: true }))).toBeNull();
    expect(strafstossTaste(taste('Enter'), lage({ busy: true })).verhindern).toBe(true); // kein Klick auf den gesperrten Knopf
  });
  it('@SL-285 gehaltene Taste und keyup erfassen keinen zweiten Schuss', () => {
    expect(aktion(taste('t', { repeat: true }))).toBeNull();
    expect(aktion(taste('t', { type: 'keyup' }))).toBeNull();
    expect(strafstossTaste(taste('Enter', { repeat: true }), lage()).verhindern).toBe(true);
  });
});

describe('@SL-281 [Modell] die Öffnen-Taste öffnet den zugeklappten Dialog', () => {
  const frei = { istEingabe: false, dialogOffen: false };
  it('@SL-281 Öffnen-Taste und Umschalt+Öffnen-Taste öffnen', () => { expect(oeffnenTaste(taste(OEFFNEN_TASTE.toLowerCase()), frei)).toBe(true); expect(oeffnenTaste(taste(OEFFNEN_TASTE, { shiftKey: true }), frei)).toBe(true); });
  it('@SL-281 Gegenbeispiele: im Eingabefeld, bei offenem Dialog, mit Strg/Cmd/Alt, gehalten und andere Tasten öffnen nichts', () => {
    expect(oeffnenTaste(taste(O), { istEingabe: true, dialogOffen: false })).toBe(false);
    expect(oeffnenTaste(taste(O), { istEingabe: false, dialogOffen: true })).toBe(false);
    expect(oeffnenTaste(taste(O, { ctrlKey: true }), frei)).toBe(false);
    expect(oeffnenTaste(taste(O, { metaKey: true }), frei)).toBe(false);
    expect(oeffnenTaste(taste(O, { altKey: true }), frei)).toBe(false);
    expect(oeffnenTaste(taste(O, { repeat: true }), frei)).toBe(false);
    expect(oeffnenTaste(taste('t'), frei)).toBe(false);
  });
});
