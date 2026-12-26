/**
 * B1.4 – Übergabe: Nur das Erzeugen verlangt die Prüfungen für neue Pläne (`generated: true`), der Lesepfad alter
 * Turniere nie (Record Turniermodi, „Bestand“; @TM-181). Am Ergebnis ist das nicht zu sehen, deshalb wird die
 * übergebene Option aufgezeichnet.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const recorded = vi.hoisted(() => ({ options: [] as Array<{ generated?: boolean } | undefined> }));
vi.mock('../validateFinalsPlan', async (importOriginal) => {
  const real = await importOriginal<typeof import('../validateFinalsPlan')>();
  const validateFinalsPlan: typeof real.validateFinalsPlan = (matches, groups, options) => {
    recorded.options.push(options);
    return real.validateFinalsPlan(matches, groups, options);
  };
  return { ...real, validateFinalsPlan };
});

import { generateFullSchedule } from '../scheduleGenerator';
import { createMockTournament } from '../../../test/factories';
import type { Match } from '../../../types/tournament';
import { teamsOfGroups } from './finalsSetzregelKit';

const teams = teamsOfGroups(['A', 'B'], 4);
const cup = (matches: Match[] = []) => createMockTournament({
  teams, numberOfTeams: teams.length, numberOfGroups: 2, groupSystem: 'groupsAndFinals', finalsConfig: { preset: 'top-4' }, matches,
});

beforeEach(() => { recorded.options.length = 0; });

describe('Erzeugen und Lesen übergeben `generated` ausdrücklich', () => {
  it('Erzeugen: generated = true', () => {
    generateFullSchedule(cup());

    expect(recorded.options.map((o) => o?.generated)).toEqual([true]);
  });

  it('Lesepfad (nur Gruppenspiele gespeichert): nicht generated', () => {
    const groupStage = generateFullSchedule({ ...cup(), finalsConfig: { preset: 'none' } }).allMatches;
    const stored: Match[] = groupStage.map((m) => ({
      id: m.id, round: m.slot === undefined ? 1 : m.slot + 1, slot: m.slot, field: m.field, group: m.group,
      slotA: m.slotA, slotB: m.slotB, isFinal: false, phase: 'groupStage', matchNumber: m.matchNumber,
    }));
    recorded.options.length = 0;

    const schedule = generateFullSchedule(cup(stored));

    expect(schedule.allMatches.length).toBeGreaterThan(stored.length);
    expect(recorded.options.map((o) => o?.generated === true)).toEqual([false]);
  });
});
