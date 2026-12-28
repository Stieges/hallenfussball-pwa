/**
 * Die Felder der Festlegung in Zuschauer-Kopie, Sicherung und Wiederherstellen (hf-pt8f, @TM-113): Der Eintrag dieses Geräts
 * samt Grund verlässt das Gerät nie; die Festlegung selbst bleibt.
 */
import { describe, expect, it } from 'vitest';
import { toPublicCopy } from '../../../../public-view/publicStandStore';
import { buildBackup, withoutLocalAdvance } from '../backup/buildBackup';
import { keepResultsOnRestore } from '../restoreKeepingResults';
import { ADV, advancementTournament, matchById } from '../../../../../test/advancementKit';
import type { Match, Tournament } from '../../../../../types/tournament';

const LOCAL = { teamId: ADV.berg, reason: 'Grund-geheim', forfeitEventId: 'ev-1' };

const withFields = (patch: Partial<Match>): Tournament => {
  const t = advancementTournament();
  return { ...t, matches: t.matches.map((m) => (m.id === ADV.hf1 ? { ...m, ...patch } : m)) };
};

describe('Zuschauer-Kopie, Sicherung, Wiederherstellen', () => {
  const voll = withFields({ advanceTeamId: ADV.berg, advanceShared: true, localAdvance: LOCAL });

  it('@TM-113 die Zuschauer-Kopie trägt nie den Eintrag des Geräts', () => {
    expect(JSON.stringify(toPublicCopy(voll))).not.toContain('Grund-geheim');
    expect(matchById(toPublicCopy(voll), ADV.hf1).advanceTeamId).toBe(ADV.berg);
  });

  it('die Sicherung enthält die Festlegung, aber nicht den Grund', () => {
    const backup = buildBackup({ tournament: voll, source: 'device', copies: new Map(), reviews: [], exportedAt: new Date('2026-12-28T10:00:00Z') });
    expect(JSON.stringify(backup)).not.toContain('Grund-geheim');
    expect(matchById(backup.tournament, ADV.hf1)).toMatchObject({ advanceTeamId: ADV.berg, advanceShared: true });
    expect(matchById(voll, ADV.hf1).localAdvance).toEqual(LOCAL);
  });

  it('Wiederherstellen ohne Konto: der Eintrag auf diesem Gerät bleibt bei Spielen mit Einträgen', () => {
    const sicherung = JSON.parse(JSON.stringify(withFields({}))) as Tournament;
    const { restored } = keepResultsOnRestore(withFields({ localAdvance: LOCAL }), sicherung, { matches: [matchById(voll, ADV.hf1)], unreadable: false }, true);
    expect(matchById(restored, ADV.hf1).localAdvance).toEqual(LOCAL);
  });

  it('auch die Sicherung vor dem Wiederherstellen nutzt dieselbe Regel', () => {
    expect(JSON.stringify(withoutLocalAdvance(voll))).not.toContain('Grund-geheim');
  });
});
