/**
 * @TM-183: eine unbekannte Seite ist nie besetzbar – kein Gerät füllt, leert oder ordnet sie neu. Bekannte Seiten
 * werden weiter besetzt.
 */
import { describe, expect, it } from 'vitest';
import { placeFollowUps } from '../followUpPlacement';
import { completionEffect } from '../groupCompletionPlan';
import { slotUpdatesAfterResult } from '../koSlotUpdates';
import { validateFinalsPlan } from '../../generators/validateFinalsPlan';
import { parseFileSource } from '../../../utils/importFinalsPlan';
import { HC, matchLabelled, tournamentFromFixture } from '../../standings/__tests__/groupCompletionKit';
import { slotTeamId } from '../../models/matchSlot';
import type { Match, Tournament } from '../../../types/tournament';
import type { ImportValidationError } from '../../../types/tournament';
import { ZUKUNFT_RAW, zukunftsQuelle } from '../../../test/unbekannteHerkunftFixtures';

const RANG = [HC.nord, HC.sued, HC.west, HC.ost];

/** Hallencup: die Gastseite von Halbfinale 1 hat eine Herkunft, die diese Fassung nicht kennt. */
function mitUnbekannterSeite(): Tournament {
  const tournament = tournamentFromFixture('hallencup');
  const hf1 = matchLabelled(tournament, '1. Halbfinale');
  const matches = tournament.matches.map((m): Match => (m.id === hf1.id
    ? { ...m, slotB: { kind: 'pending', source: zukunftsQuelle() }, originB: zukunftsQuelle() }
    : m));
  return { ...tournament, matches };
}

describe('@TM-183 Gruppe abschließen mit einer unbekannten Seite', () => {
  it('@TM-183 bekannte Seiten werden besetzt, die unbekannte bleibt', () => {
    const { tournament, changed } = placeFollowUps(mitUnbekannterSeite(), 'A', RANG);
    expect(slotTeamId(matchLabelled(tournament, '1. Halbfinale').slotA)).toBe(HC.nord);
    expect(slotTeamId(matchLabelled(tournament, '2. Halbfinale').slotB)).toBe(HC.sued);
    expect(matchLabelled(tournament, '1. Halbfinale').slotB).toEqual({ kind: 'pending', source: zukunftsQuelle() });
    expect(changed).toHaveLength(2);
    expect(completionEffect(mitUnbekannterSeite(), 'A', RANG, [])).toHaveLength(2);
  });

  it('@TM-183 nach einem Ergebnis schreibt das Gerät für die unbekannte Seite nichts', () => {
    const tournament = mitUnbekannterSeite();
    expect(slotUpdatesAfterResult(tournament)).toEqual([]);
    expect(matchLabelled(tournament, '1. Halbfinale').slotB).toEqual({ kind: 'pending', source: zukunftsQuelle() });
  });

  it('@TM-183 die Prüfung der Finalrunde überspringt die unbekannte Seite', () => {
    const { matches } = mitUnbekannterSeite();
    const finals = matches.filter((m) => m.isFinal === true);
    const doppelt = finals.map((m): Match => ({ ...m, originA: zukunftsQuelle(), originB: zukunftsQuelle() }));
    expect(validateFinalsPlan(doppelt, [{ id: 'A', teamCount: 4 }, { id: 'B', teamCount: 4 }])).toEqual({ ok: true });
  });

  it('@TM-183 Gegenbeispiel Import: eine unbekannte Art in einer Datei bleibt ein Importfehler', () => {
    for (const raw of [{ ...ZUKUNFT_RAW }, { kind: 'unknown', raw: { kind: 'groupRank', group: 'A', rank: 1 } }]) {
      const errors: ImportValidationError[] = [];
      expect(parseFileSource(raw, new Map(), { index: 0, side: 'B' }, errors)).toBeUndefined();
      expect(errors.map((e) => e.code)).toEqual(['INVALID_SOURCE']);
    }
  });
});
