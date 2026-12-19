/**
 * Kennung des gewünschten Endstands (Weg 3 PR 4, Plan 3.2 „Fingerprint“; @FU-140, @FU-142, Gegenprobe @FU-126).
 * Ebene [Fingerprint]: die reine Berechnung. Gleicher Endstand → gleiche Kennung (das macht `already_applied` möglich, @FU-142),
 * anderer Inhalt oder andere Basis → andere Kennung (eine Fremdänderung bleibt ein Konflikt, @FU-126).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { computeSaveFingerprint, stableStringify } from '../saveFingerprint';

const zeile = { id: 'm1', field: 1, scheduled_start: '14:10:00', original_start: '14:00:00', slot_a_source: null };
const eingabe = { base: 7, tournamentRow: { id: 't', title: 'Cup', config: { a: 1, b: [1, 2] } }, teamRows: [{ id: 'a', name: 'FC Nord' }], matchRows: [zeile] };

afterEach(() => { vi.unstubAllGlobals(); });

describe('@FU-140 [Fingerprint] stabile Kennung des Endstands', () => {
  it('@FU-142 [Fingerprint] gleicher Endstand → gleiche Kennung (64 Hex-Zeichen), auch bei anderer Reihenfolge der Schlüssel', async () => {
    const umgestellt = { matchRows: [{ slot_a_source: null, original_start: '14:00:00', scheduled_start: '14:10:00', field: 1, id: 'm1' }], teamRows: [{ name: 'FC Nord', id: 'a' }], tournamentRow: { config: { b: [1, 2], a: 1 }, title: 'Cup', id: 't' }, base: 7 };
    const a = await computeSaveFingerprint(eingabe);
    const b = await computeSaveFingerprint(umgestellt);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(b).toBe(a);
  });

  it('@FU-142 [Fingerprint] nach dem Neuladen (Zeilen als JSON-Text gelesen, Datum als Text) dieselbe Kennung', async () => {
    const mitDatum = { ...eingabe, tournamentRow: { ...eingabe.tournamentRow, publishedAt: new Date('2026-12-07T10:00:00.000Z'), nichts: undefined } };
    const nachNeuladen = JSON.parse(JSON.stringify(mitDatum)) as typeof mitDatum;
    expect(await computeSaveFingerprint(nachNeuladen)).toBe(await computeSaveFingerprint(mitDatum));
  });

  it('@FU-126 [Fingerprint] anderer Inhalt (eine Uhrzeit weicht ab) → andere Kennung', async () => {
    const anders = { ...eingabe, matchRows: [{ ...zeile, scheduled_start: '14:15:00' }] };
    expect(await computeSaveFingerprint(anders)).not.toBe(await computeSaveFingerprint(eingabe));
  });

  it('@FU-126 [Fingerprint] andere Basis → andere Kennung (derselbe Inhalt auf n+1 ist ein anderer Versuch)', async () => {
    expect(await computeSaveFingerprint({ ...eingabe, base: 8 })).not.toBe(await computeSaveFingerprint(eingabe));
  });

  it('@FU-140 [Fingerprint] ohne crypto.subtle (unsicherer http-Ursprung) → null, der Aufrufer nimmt den alten Weg', async () => {
    vi.stubGlobal('crypto', {});
    expect(await computeSaveFingerprint(eingabe)).toBeNull();
  });

  it('@FU-140 [Fingerprint] stableStringify: Schlüssel sortiert, undefined entfällt, Datum als Text, Listen behalten die Reihenfolge', () => {
    expect(stableStringify({ b: 1, a: [2, undefined, { d: null, c: new Date('2026-01-01T00:00:00.000Z') }], x: undefined }))
      .toBe('{"a":[2,null,{"c":"2026-01-01T00:00:00.000Z","d":null}],"b":1}');
  });
});
