/**
 * Wann gilt eine Festlegung am Gerät? (hf-pt8f, @TM-231, @TM-234, @TM-235.) Ohne Konto gilt der auf dem Gerät gespeicherte
 * Eintrag, solange er zur geltenden Wertung gehört; mit Konto gilt der Wert des Servers, solange beide nicht angetreten sind
 * und kein Eintrag dieses Spiels auf das Senden wartet. Eingabe ist immer die gespeicherte Zeile, nie ein früheres Ergebnis
 * der Überlagerung.
 */
import { describe, expect, it } from 'vitest';
import { applyEngineOverlay, withAdvancement, type EngineOverlayFields } from '../applyEngineOverlay';
import { ADV, CTX_HF1, CTX_PLATZ5, advancementTournament, engineEvent, fieldsFrom, forfeit, matchById } from '../../../../test/advancementKit';
import type { Match } from '../../../../types/tournament';

const beide = () => forfeit(CTX_HF1, 'both');
const hf1 = (patch: Partial<Match>): Match => ({ ...matchById(advancementTournament(), ADV.hf1), ...patch });

function ergebnis(raw: Match, fields: EngineOverlayFields, ohneKonto: boolean, base: Match = raw): Match {
  const overlays = new Map([[raw.id, withAdvancement(fields, raw, ohneKonto)]]);
  return applyEngineOverlay({ matches: [base] }, overlays).matches[0];
}

describe('Festlegung in der Überlagerung: ohne Konto', () => {
  const log = [beide()];
  const eintrag = { teamId: ADV.berg, reason: 'Los', forfeitEventId: log[0].id };

  it('@TM-231 Eintrag zur geltenden Wertung → das Team gilt; die Wertung bleibt „beide nicht angetreten“', () => {
    const match = ergebnis(hf1({ localAdvance: eintrag }), fieldsFrom(CTX_HF1, log), true);
    expect(match).toMatchObject({ advanceTeamId: ADV.berg, decidedBy: 'forfeit', forfeitAbsent: 'both' });
  });

  it('@TM-231 ohne Konto zählt ein Server-Wert in der Zeile nicht', () => {
    expect(ergebnis(hf1({ advanceTeamId: ADV.berg }), fieldsFrom(CTX_HF1, log), true).advanceTeamId).toBeUndefined();
  });

  it('@TM-234 Wertung zurückgenommen → Festlegung gilt nicht mehr', () => {
    const match = ergebnis(hf1({ localAdvance: eintrag }), fieldsFrom(CTX_HF1, [...log, engineEvent('REOPEN')]), true);
    expect(match.advanceTeamId).toBeUndefined();
  });

  it('@TM-234 zurückgenommen und erneut „beide“ → die Festlegung wird neu verlangt', () => {
    const neu = [...log, engineEvent('REOPEN'), beide()];
    expect(ergebnis(hf1({ localAdvance: eintrag }), fieldsFrom(CTX_HF1, neu), true).advanceTeamId).toBeUndefined();
  });

  it('@TM-234 Korrektur auf 2:1 → die Festlegung gilt nicht', () => {
    const korrigiert = [...log, engineEvent('CORRECTION', { scores: { [ADV.nord]: 2, [ADV.berg]: 1 }, reason: 'input_error', basedOn: log[0].id })];
    const match = ergebnis(hf1({ localAdvance: eintrag }), fieldsFrom(CTX_HF1, korrigiert), true);
    expect(match.advanceTeamId).toBeUndefined();
    expect(match.scoreA).toBe(2);
  });

  it('@TM-234 das festgelegte Team steht nicht mehr in diesem Spiel → gilt nicht', () => {
    const raw = hf1({ localAdvance: { ...eintrag, teamId: ADV.ost } });
    expect(ergebnis(raw, fieldsFrom(CTX_HF1, log), true).advanceTeamId).toBeUndefined();
  });

  it('@ET-004 geteilt gilt nur im Platzierungsspiel', () => {
    const wertung = [forfeit(CTX_PLATZ5, 'both')];
    const geteilt = { shared: true as const, reason: 'abgereist', forfeitEventId: wertung[0].id };
    const platz5 = { ...matchById(advancementTournament(), ADV.platz5), localAdvance: geteilt };
    expect(ergebnis(platz5, fieldsFrom(CTX_PLATZ5, wertung), true).advanceShared).toBe(true);
    const halbfinale = hf1({ localAdvance: { ...geteilt, forfeitEventId: log[0].id } });
    expect(ergebnis(halbfinale, fieldsFrom(CTX_HF1, log), true).advanceShared).toBeUndefined();
  });
});

describe('Festlegung in der Überlagerung: mit Konto', () => {
  const log = [beide()];
  const zeile = hf1({ matchStatus: 'finished', scoreA: 0, scoreB: 0, decidedBy: 'forfeit', forfeitAbsent: 'both', advanceTeamId: ADV.berg });

  it('@TM-231 alle Einträge bestätigt → der Wert des Servers gilt', () => {
    expect(ergebnis(zeile, fieldsFrom(CTX_HF1, log), false).advanceTeamId).toBe(ADV.berg);
  });

  it('@TM-235 ein Eintrag wartet auf das Senden → die Festlegung ist ausgeblendet', () => {
    expect(ergebnis(zeile, fieldsFrom(CTX_HF1, log, 0), false).advanceTeamId).toBeUndefined();
  });

  it('@TM-234 Wertung zurückgenommen (bestätigt) → gilt nicht, auch wenn die Zeile den Wert noch trägt', () => {
    expect(ergebnis(zeile, fieldsFrom(CTX_HF1, [...log, engineEvent('REOPEN')]), false).advanceTeamId).toBeUndefined();
  });

  it('die Eingabe ist die gespeicherte Zeile: nach der Bestätigung kommt der Wert zurück, obwohl er vorher ausgeblendet war', () => {
    const ausgeblendet = ergebnis(zeile, fieldsFrom(CTX_HF1, log, 0), false);
    expect(ergebnis(zeile, fieldsFrom(CTX_HF1, log), false, ausgeblendet).advanceTeamId).toBe(ADV.berg);
  });

  it('gleiches Ergebnis → dasselbe Objekt', () => {
    const felder = withAdvancement(fieldsFrom(CTX_HF1, log), zeile, false);
    const erst = applyEngineOverlay({ matches: [zeile] }, new Map([[zeile.id, felder]]));
    expect(applyEngineOverlay(erst, new Map([[zeile.id, felder]]))).toBe(erst);
  });

  it('die Rechenfelder landen nicht im Spiel', () => {
    const match = ergebnis(zeile, fieldsFrom(CTX_HF1, log, 0), false);
    expect(match).not.toHaveProperty('doubleForfeitId');
    expect(match).not.toHaveProperty('unsent');
    expect(match).not.toHaveProperty('advancement');
  });
});
