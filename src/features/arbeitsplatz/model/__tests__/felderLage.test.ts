/**
 * Regeln „Lage der Felder“ (reine Funktion, Ebene „Regel“), Grundlage von @AB-036 (Feld beim Öffnen) und @AB-070 (Feld fertig, anderes läuft).
 */
import { describe, expect, it } from 'vitest';
import { teamSlot } from '../../../../core/models/matchSlot';
import type { Match } from '../../../../types/tournament';
import { anpfiffMsVon, felderLage, felderMitLaufendemSpiel } from '../felderLage';

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const spiel = (id: string, field: number, nummer: number, extra: Partial<Match> = {}): Match => ({
  id, field, round: 1, matchNumber: nummer, slotA: teamSlot(A), slotB: teamSlot(B), matchStatus: 'scheduled',
  scheduledTime: new Date(2026, 11, 12, 9, nummer), ...extra,
});

describe('Zusatz (ohne Kennung) zu @AB-070 und @AB-036: Lage der Felder [Regel]', () => {
  it('Zusatz (ohne Kennung) [Regel] Ein Spiel mit Engine-Stand „läuft“ macht sein Feld zum laufenden', () => {
    const lage = felderLage([spiel('a', 1, 1), spiel('b', 2, 2)], 2, (id) => (id === 'b' ? 'RUNNING' : undefined));
    expect(felderMitLaufendemSpiel(lage)).toEqual([2]);
    expect(lage[1]?.laufend?.nummer).toBe(2);
  });

  it('Zusatz (ohne Kennung) [Regel] Ein angehaltenes Spiel zählt als laufend', () => {
    const lage = felderLage([spiel('a', 1, 1, { matchStatus: 'paused' })], 1, () => undefined);
    expect(lage[0]?.laufend?.nummer).toBe(1);
  });

  it('Zusatz (ohne Kennung) [Regel] Beendete Spiele zählen nicht als offen, auch wenn nur die Engine „beendet“ sagt', () => {
    const lage = felderLage([spiel('a', 1, 1), spiel('b', 1, 2)], 1, (id) => (id === 'a' ? 'FINISHED' : undefined));
    expect(lage[0]?.offen).toBe(1);
    expect(lage[0]?.laufend).toBeNull();
  });

  it('Zusatz (ohne Kennung) [Regel] Felder ohne Spiele erscheinen mit offen 0', () => {
    expect(felderLage([], 3, () => undefined).map((f) => f.offen)).toEqual([0, 0, 0]);
  });
});

describe('@AB-072 „Läuft am längsten“ zählt ab dem Anpfiff, nicht ab dem geplanten Anstoß [Regel]', () => {
  it('@AB-072 [Regel] ein verspätet angepfiffenes Spiel (geplant 14:00, angepfiffen 14:25) läuft kürzer als ein pünktliches (geplant 14:10, angepfiffen 14:11)', () => {
    const verspaetet = spiel('a', 1, 18, { matchStatus: 'running', scheduledTime: new Date(2026, 11, 12, 14, 0), actualStart: new Date(2026, 11, 12, 14, 25).toISOString() });
    const puenktlich = spiel('b', 3, 20, { matchStatus: 'running', scheduledTime: new Date(2026, 11, 12, 14, 10), actualStart: new Date(2026, 11, 12, 14, 11).toISOString() });
    const lage = felderLage([verspaetet, puenktlich], 3, () => undefined);
    expect(lage[0]?.laufend?.anpfiffMs).toBeGreaterThan(lage[2]?.laufend?.anpfiffMs ?? 0);
  });

  it('Zusatz (ohne Kennung) [Regel] ohne tatsächlichen Anpfiff gilt der Zeitgeber, danach der geplante Anstoß', () => {
    const geplant = new Date(2026, 11, 12, 9, 0);
    expect(anpfiffMsVon({ scheduledTime: geplant })).toBe(geplant.getTime());
    expect(anpfiffMsVon({ scheduledTime: geplant, timerStartTime: '2026-12-12T09:05:00.000Z' })).toBe(Date.parse('2026-12-12T09:05:00.000Z'));
    expect(anpfiffMsVon({ scheduledTime: geplant, timerStartTime: '2026-12-12T09:05:00.000Z', actualStart: '2026-12-12T09:07:00.000Z' })).toBe(Date.parse('2026-12-12T09:07:00.000Z'));
  });
});
