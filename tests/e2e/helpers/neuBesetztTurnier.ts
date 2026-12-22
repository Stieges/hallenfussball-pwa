/**
 * Turnier für die Marke „neu besetzt“ (@TM-165): Probe `marke-neu-besetzt-tm165.spec.ts` und Saat für `visual:metrics`
 * (`scripts/visual-metrics/saat/erzeuge-neu-besetzt.ts`) mit denselben Daten. Testdaten, kein Produktivcode.
 */
import { buildVisualTournament } from '../visual/helpers';

export const ID = 'tm165-neu-besetzt';
export const CODE = 'NEU165';
const T = (n: number): string => `00000000-0000-4000-8000-0000000000a${String(n)}`;
export const HF1 = '00000000-0000-4000-8000-000000165001';
export const HF2 = '00000000-0000-4000-8000-000000165002';
export const FINALE = '00000000-0000-4000-8000-000000165003';
export const PLATZ3 = '00000000-0000-4000-8000-000000165004';

/** Zeitpunkte der Spiele; der Aufrufer wählt feste ISO-Zeiten (Probe, Uhr eingefroren) oder Marken der Saat (`@jetzt+300s`, relativ zu „jetzt“). */
export interface NeuBesetztZeiten { date: string; semis: string; finale: string; platz3: string; gesetzt: string }

export const FESTE_ZEITEN: NeuBesetztZeiten = {
  date: '2026-03-14', semis: '2026-03-14T09:00:00.000Z', finale: '2026-03-14T09:40:00.000Z', platz3: '2026-03-14T09:20:00.000Z', gesetzt: '2026-03-14T09:10:00.000Z',
};

const team = (n: number) => ({ kind: 'team', teamId: T(n) });
const halbfinale = (id: string, nr: number, a: number, b: number, toreA: number, toreB: number, z: NeuBesetztZeiten) => ({
  id, round: nr, field: 1, isFinal: true, phase: 'semifinal', label: `${String(nr - 9)}. Halbfinale`, matchNumber: nr,
  slotA: team(a), slotB: team(b), scheduledTime: z.semis, time: '10:00',
  matchStatus: 'finished', status: 'FINISHED', scoreA: toreA, scoreB: toreB, finishedAt: z.semis,
});

/**
 * Halbfinale 1 wurde nach einer Korrektur auf 1:2 geändert: FC Nordstadt (1) verliert, SV Südpark (2) steht im Finale und spielt gegen TSV Westtal (Sieger Halbfinale 2).
 * Finale und Spiel um Platz 3 wurden dabei neu besetzt (Server: reassigned_at) und sind noch nicht angepfiffen.
 */
export function neuBesetztTurnier(z: NeuBesetztZeiten = FESTE_ZEITEN): Record<string, unknown> {
  const finale = {
    id: FINALE, round: 12, field: 1, isFinal: true, phase: 'final', label: 'Finale', matchNumber: 13, scheduledTime: z.finale, time: '10:40',
    matchStatus: 'scheduled', status: 'SCHEDULED', slotA: team(2), slotB: team(3), reassignedAt: z.gesetzt,
  };
  const platz3 = {
    id: PLATZ3, round: 12, field: 1, isFinal: true, finalType: 'thirdPlace', phase: 'final', label: 'Spiel um Platz 3', matchNumber: 12, scheduledTime: z.platz3, time: '10:20',
    matchStatus: 'scheduled', status: 'SCHEDULED', slotA: team(1), slotB: team(4), reassignedAt: z.gesetzt,
  };
  return buildVisualTournament({
    id: ID, title: 'Hallencup Nord',
    extra: {
      groupSystem: 'groupsAndFinals', numberOfTeams: 4, finals: { enabled: true }, isPublic: true, shareCode: CODE, date: z.date,
      matches: [halbfinale(HF1, 10, 1, 2, 1, 2, z), halbfinale(HF2, 11, 3, 4, 2, 1, z), platz3, finale],
    },
  });
}
