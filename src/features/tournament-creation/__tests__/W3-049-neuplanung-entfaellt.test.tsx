/**
 * @W3-049 „Entfallen beim Neuplanen Wahlen von Hand, sagt die App das vor dem Bestätigen“: festgelegtes Turnier mit
 * 2 Wahlen, Feldzahl geändert. Echte Neuplanung, echte Texte.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import type { Match, Tournament } from '../../../types/tournament';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../test/realDeI18n';

vi.mock('../../../components/dialogs/Dialog', () => ({
  Dialog: ({ children }: { children: React.ReactNode }) => <div role="dialog">{children}</div>,
}));

import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { generateFullSchedule } from '../../../core/generators';
import { ReplanPanel } from '../components/ReplanPanel';
import { buildReplanPreview } from '../utils/replan';

await initRealDeI18n();

/** Festgelegtes Turnier mit `wahlen` Wahlen von Hand (so speichert das Fertigstellen und der Spielplan). */
function festgelegt(wahlen: number): Tournament {
  const t = new TournamentCreationService({} as never).createDraft({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: 2, numberOfTeams: 6, groupSystem: 'roundRobin',
    refereeConfig: { mode: 'organizer', numberOfReferees: 4, maxConsecutiveMatches: 1 },
    teams: Array.from({ length: 6 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, name: `Team ${String(i + 1)}` })),
  });
  const matches: Match[] = generateFullSchedule(t).allMatches.map((m) => ({
    id: m.id, round: 1, field: m.field, slot: m.slot, slotA: m.slotA, slotB: m.slotB, phase: m.phase,
    scheduledTime: m.startTime, matchNumber: m.matchNumber, referee: m.referee,
  }));
  const manualAssignments = Object.fromEntries(matches.slice(0, wahlen).map((m) => [m.id, m.referee!]));
  return {
    ...t, matches, status: 'published', publishedAt: '2030-01-01T00:00:00.000Z',
    refereeConfig: { ...t.refereeConfig!, manualAssignments },
  };
}

function zeige(t: Tournament): string {
  cleanup();
  const preview = buildReplanPreview(t);
  if (preview.status !== 'preview') { throw new Error(preview.reasonKey); }
  render(<ReplanPanel isOpen preview={preview} previousMatches={t.matches} teams={t.teams} onConfirm={() => undefined} onCancel={() => undefined} />);
  return screen.queryByTestId('referee-hand-lost-hint')?.textContent ?? '';
}

describe('@W3-049 „Neuplanung prüfen“', () => {
  it('Feldzahl geändert: nennt 2 entfallende Wahlen samt Spielen, „Bestätigen“ bleibt möglich', () => {
    const t = festgelegt(2);
    const text = zeige({ ...t, numberOfFields: 3 });
    expect(text).toContain('2 Schiedsrichter-Wahlen von Hand entfallen. Bitte teile im Spielplan neu ein.');
    expect(text).toContain('Betrifft: Team');
    expect(screen.getByTestId('replan-confirm')).toBeEnabled();
  });

  it('Einzahl', () => {
    const t = festgelegt(1);
    expect(zeige({ ...t, numberOfFields: 3 })).toContain('1 Schiedsrichter-Wahl von Hand entfällt. Bitte teile im Spielplan neu ein.');
  });

  it('Schiedsrichter beim Neuplanen ausgeschaltet: nennt die Wahlen, verlangt aber kein Neueinteilen', () => {
    const t = festgelegt(2);
    const text = zeige({ ...t, refereeConfig: { ...t.refereeConfig!, mode: 'none' } });
    expect(text).toContain('2 Schiedsrichter-Wahlen von Hand entfallen.');
    expect(text).not.toContain('Bitte teile');
  });

  it('Gegenbeispiel: ohne Wahl von Hand kein Hinweis', () => {
    const t = festgelegt(0);
    expect(zeige({ ...t, numberOfFields: 3 })).toBe('');
  });

  it('ein behaltenes Spiel (mit Einträgen) behält seine Wahl und zählt nicht', () => {
    const t = festgelegt(2);
    const matches = t.matches.map((m, i) => (i === 0 ? { ...m, matchStatus: 'skipped' as const } : m));
    expect(zeige({ ...t, matches })).toContain('1 Schiedsrichter-Wahl von Hand entfällt.');
  });
});
