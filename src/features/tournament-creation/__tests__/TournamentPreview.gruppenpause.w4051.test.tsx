/**
 * @W4-051: Die Vorschau zeigt bei „Ende ca.“ das Ende des Plans mit den erhaltenen Pausen der Gruppenphase.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// Die Test-Übersetzung liefert sonst nur Schlüssel; hier muss die Uhrzeit sichtbar sein.
vi.mock('react-i18next', () => ({
  useTranslation: (ns?: string) => ({
    t: (key: string, opts?: { time?: string }) => `${ns ?? ''}:${key}${opts?.time ? ` ${opts.time}` : ''}`,
    i18n: { language: 'de', on: vi.fn(), off: vi.fn() },
  }),
  Trans: ({ children }: { children: React.ReactNode }) => children,
  initReactI18next: { type: '3rdParty', init: vi.fn() },
}));
vi.mock('../../../hooks/useLiveMatches', () => ({ useLiveMatches: () => ({ liveMatches: new Map() }) }));

import { generateFullSchedule } from '../../../core/generators';
import { createMockTournament, createMockTeams } from '../../../test/factories';
import { ToastProvider } from '../../../components/ui/Toast';
import { TournamentPreview } from '../TournamentPreview';

describe('@W4-051:teil Vorschau beim Anlegen', () => {
  it('@W4-051 „Ende ca.“ zeigt das spätere Ende (10:58 statt 10:34)', () => {
    const tournament = createMockTournament({
      date: '2026-11-14', timeSlot: '10:00', teams: createMockTeams(6, 2), numberOfTeams: 6, numberOfGroups: 2, numberOfFields: 2,
      groupSystem: 'groupsAndFinals', groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, minRestSlots: 1,
      finalsConfig: { preset: 'none' }, finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false },
    });
    render(<ToastProvider><TournamentPreview tournament={tournament} schedule={generateFullSchedule(tournament)} onEdit={() => undefined} onPublish={() => undefined} /></ToastProvider>);

    const ende = screen.getByText('tournament:header.endTimeApprox:').parentElement;
    expect(ende?.textContent).toContain('10:58');
  });
});
