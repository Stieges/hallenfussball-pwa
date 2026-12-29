/**
 * Gemeinsamer Aufbau der `ManagementTab`-Tests zu Feldbindung und hängendem Spiel (@SL-275, @SL-264, @SL-276): Plan mit Spielen auf zwei Feldern,
 * Engine-Zustand je Spiel (Anpfiffzeit, beendet) und `zeige`. Die `vi.mock`-Aufrufe stehen in den Testdateien selbst (sie werden dort hochgezogen).
 */
import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import type { Tournament } from '../../../types/tournament';
import type { GeneratedSchedule } from '../../../core/generators';
import { testTeamSlot } from '../../../test/matchSlotFixtures';
import { MatchEngineContext, type MatchEngineContextValue } from '../../match-engine/matchEngineContextInstance';
import { ManagementTab } from '../ManagementTab';
import { RouterWrapper } from './routerWrapper';

export const HOME = { id: 'team-a', name: 'FC Alpha' };
export const AWAY = { id: 'team-b', name: 'SV Beta' };
/** „Jetzt“ der Tests: 15:30 an einem Tag, damit „vor Spiel 11“ und „nach Spiel 9“ rechenbar sind. */
export const T0 = Date.UTC(2026, 11, 9, 15, 30, 0);
export const min = (m: number): number => T0 - m * 60_000;

/** Spiel des Turniers, wie die Kopie es kennt (Status und Anpfiff laut Server). */
export interface KopieSpiel { id: string; matchStatus?: string; actualStart?: string; finishedAt?: string }
export const turnier = (felder = 1, kopien: readonly KopieSpiel[] = []): Tournament => ({ id: 'tournament-1', title: 'Test-Turnier', numberOfFields: felder, teams: [], matches: kopien.map((k) => ({ slotA: { kind: 'team', teamId: 'team-a' }, slotB: { kind: 'team', teamId: 'team-b' }, ...k })) } as unknown as Tournament);

export const spiel = (nr: number, feld = 1, ergebnis = false) => ({
  id: `m${String(nr).padStart(2, '0')}`, matchNumber: nr, time: `10:${nr}0`, field: feld, slot: nr, homeTeam: HOME.name, awayTeam: AWAY.name,
  originalTeamA: HOME.id, originalTeamB: AWAY.id, slotA: testTeamSlot(HOME.id), slotB: testTeamSlot(AWAY.id),
  phase: 'groupStage', label: 'Gruppenphase', duration: 10, ...(ergebnis ? { scoreA: 2, scoreB: 1 } : {}),
});
export const plan = (...spiele: ReturnType<typeof spiel>[]): GeneratedSchedule => ({
  tournament: { id: 'tournament-1', title: 'Test-Turnier' }, teams: [HOME, AWAY], phases: [], allMatches: spiele,
} as unknown as GeneratedSchedule);

/** Engine-Zustand eines Spiels (Abpfiff fest bei T0 − `beendetVorMs`: Vorspulen der Uhr ändert die Restfrist): angepfiffen um `anpfiffAt`; `beendetVorMs` gesetzt = beendet (Abpfiff vor so vielen ms). */
export interface EngineSpiel { anpfiffAt: number; beendetVorMs?: number }
export function engineKontext(spiele: Record<string, EngineSpiel>): MatchEngineContextValue {
  return {
    engine: {
      view: (id: string) => {
        const e = spiele[id];
        if (e === undefined) { return null; }
        const accepted = { s1: { id: 's1', type: 'MATCH_START', at: e.anpfiffAt } };
        const state = e.beendetVorMs === undefined
          ? { status: 'running', accepted, retracted: [] }
          : {
            // von selbst beendet (eine Halbzeit zu 10 Minuten): Regeln, Uhr und Korrekturen braucht die Sperre „Spiel fortsetzen“ (PR-4)
            status: 'finished', finishedAt: T0 - e.beendetVorMs, baseDecidedBy: 'regular', accepted, retracted: [], overrides: [], phase: 'regular', sectionStartMs: 0, undo: { reopensBeforeStart: 0 },
            rules: { sections: 1, sectionSeconds: 600, breakSeconds: 0, knockout: false, tiebreak: null, overtimeSeconds: 0, shootersPerTeam: 5, suddenDeathAfter: 6, penaltySeconds: 120 },
            clock: { running: false, elapsedMs: 600_000, anchorAt: null },
          };
        return { result: { state } };
      },
      serverNow: () => Date.now(),
      subscribe: () => () => undefined,
    },
  } as unknown as MatchEngineContextValue;
}

export function zeige(p: GeneratedSchedule, engineSpiele: Record<string, EngineSpiel>, felder = 1, initialMatchId?: string, kopien: readonly KopieSpiel[] = []) {
  const baum = () => (
    <MatchEngineContext.Provider value={engineKontext(engineSpiele)}>
      <ManagementTab tournament={turnier(felder, kopien)} schedule={p} onTournamentUpdate={vi.fn()} onLocalTournamentUpdate={vi.fn()} initialMatchId={initialMatchId} />
    </MatchEngineContext.Provider>
  );
  const r = render(baum(), { wrapper: RouterWrapper });
  return { ...r, neuLaden: () => { r.unmount(); return render(baum(), { wrapper: RouterWrapper }); }, nochmal: () => r.rerender(baum()) };
}

const stub = (): HTMLElement => screen.getByTestId('cockpit-stub');
export const zeigt = (): string | null => stub().getAttribute('data-zeigt');
/** Kennungen der hängenden Spiele, deren Zeile das Cockpit bekommt (kommagetrennt, leer = keine Zeile). */
export const haengend = (): string | null => stub().getAttribute('data-haengend');
/** Spielnummer der Rückweg-Zeile („Spiel 11 läuft – zurück“, @SL-277); leer = keine Zeile. */
export const rueckweg = (): string | null => stub().getAttribute('data-rueckweg');
export const endstandSteht = (): string | null => stub().getAttribute('data-endstand-steht');
export const folgespiel = (): string | null => stub().getAttribute('data-folgespiel');
