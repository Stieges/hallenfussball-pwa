/**
 * @W4-001 / @W4-051: Die Vorschau zeigt im farbigen Kopf das voraussichtliche Ende – auf jeder Breite, mit demselben
 * Wert wie der Turnierkopf, und nach einer Änderung in der Vorschau mit dem Ende des neuen Plans.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

// Die Test-Übersetzung liefert sonst nur Schlüssel; hier muss die Uhrzeit sichtbar sein.
vi.mock('react-i18next', () => ({
  useTranslation: (ns?: string) => ({
    t: (key: string, opts?: { time?: string }) =>
      `${key.includes(':') || !ns ? '' : `${ns}:`}${key}${opts?.time ? ` ${opts.time}` : ''}`,
    i18n: { language: 'de', on: vi.fn(), off: vi.fn() },
  }),
  Trans: ({ children }: { children: React.ReactNode }) => children,
  initReactI18next: { type: '3rdParty', init: vi.fn() },
}));
vi.mock('../../../hooks/useLiveMatches', () => ({ useLiveMatches: () => ({ liveMatches: new Map() }) }));

import { formatTime, generateFullSchedule, type GeneratedSchedule } from '../../../core/generators';
import { createMockTournament, createMockTeams } from '../../../test/factories';
import { ToastProvider } from '../../../components/ui/Toast';
import type { Tournament } from '../../../types/tournament';
import { TournamentPreview } from '../TournamentPreview';

const zweiGruppen = (): Tournament => createMockTournament({
  date: '2026-11-14', timeSlot: '10:00', teams: createMockTeams(6, 2), numberOfTeams: 6, numberOfGroups: 2, numberOfFields: 2,
  groupSystem: 'groupsAndFinals', groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, minRestSlots: 1,
  finalRoundGameDuration: 10, finalRoundBreakDuration: 2, breakBetweenPhases: 5,
  finalsConfig: { preset: 'top-4' }, finals: { final: true, thirdPlace: true, fifthSixth: false, seventhEighth: false },
});

const jederGegenJeden = (): Tournament => createMockTournament({
  date: '2026-11-14', timeSlot: '10:00', teams: createMockTeams(6), numberOfTeams: 6, numberOfGroups: 1, numberOfFields: 2,
  groupSystem: 'roundRobin', groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, minRestSlots: 1,
  finalsConfig: { preset: 'none' }, finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false },
});

const zeige = (tournament: Tournament, schedule: GeneratedSchedule) =>
  render(<ToastProvider><TournamentPreview tournament={tournament} schedule={schedule} onEdit={() => undefined} onPublish={() => undefined} /></ToastProvider>);

/** Uhrzeit im Feld des farbigen Kopfs bzw. im Turnierkopf (den es nur in der schmalen Ansicht gibt). */
const imVorschauKopf = (): string | undefined => screen.getByTestId('preview-end-time').textContent?.match(/\d\d:\d\d/)?.[0];
const imTurnierkopf = (): string | undefined =>
  screen.getByText('tournament:header.endTimeApprox:').parentElement?.textContent?.match(/\d\d:\d\d/)?.[0];

describe('@W4-001:teil Vorschau zeigt das voraussichtliche Ende', () => {
  it('@W4-051 zwei Gruppen mit Halbfinale und Finale: „Ende (ca.)“ 11:58, wie im Turnierkopf', () => {
    const tournament = zweiGruppen();
    zeige(tournament, generateFullSchedule(tournament));

    expect(screen.getByTestId('preview-end-time')).toHaveTextContent('tournament:header.endTimeApprox');
    expect(imVorschauKopf()).toBe('11:58'); // @W4-026: 14 statt 5 Minuten vor der Finalrunde
    expect(imTurnierkopf()).toBe('11:58');
    expect(screen.getByTestId('preview-end-time').closest('.tournament-preview-header')).not.toBeNull();
  });

  it('@W4-001 jeder gegen jeden: das Ende ist das des erzeugten Plans', () => {
    const tournament = jederGegenJeden();
    const schedule = generateFullSchedule(tournament);
    const letztesSpiel = new Date(Math.max(...schedule.allMatches.map((match) => match.endTime.getTime())));
    zeige(tournament, schedule);

    expect(imVorschauKopf()).toBe(formatTime(letztesSpiel));
    expect(imTurnierkopf()).toBe(formatTime(letztesSpiel));
  });

  it('@W4-001 nach einer Änderung in der Vorschau gilt das Ende des neuen Plans', () => {
    const tournament = zweiGruppen();
    zeige(tournament, generateFullSchedule(tournament));
    const vorher = imVorschauKopf();
    const neu = generateFullSchedule({ ...tournament, finalsConfig: { preset: 'top-4', parallelSemifinals: false } });
    expect(formatTime(neu.endTime)).not.toBe(vorher);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Halbfinale gleichzeitig austragen' }));

    expect(imVorschauKopf()).toBe(formatTime(neu.endTime));
    expect(imTurnierkopf()).toBe(formatTime(neu.endTime));
  });

  it('@W4-001 ohne Endzeit entfällt das Feld samt Beschriftung', () => {
    const tournament = jederGegenJeden();
    zeige(tournament, { ...generateFullSchedule(tournament), endTime: new Date(Number.NaN) });

    expect(screen.queryByTestId('preview-end-time')).toBeNull();
    expect(screen.queryByText('tournament:header.endTimeApprox')).toBeNull();
  });
});
