/**
 * @W3-046: „Neuplanung prüfen“ ersetzt für gespeicherte Turniere die Vorschau und sagt deshalb wie sie, wie viele Spiele
 * noch keinen Schiedsrichter haben – gezählt an dem Stand, den „Bestätigen“ übernimmt. Echte Neuplanung, echte Texte.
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
import { ReplanPanel } from '../components/ReplanPanel';
import { applyReplan, buildReplanPreview } from '../utils/replan';

await initRealDeI18n();

const turnier = (felder: number, sr: number, mode: 'organizer' | 'teams' = 'organizer'): Tournament =>
  new TournamentCreationService({} as never).createDraft({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: felder, numberOfTeams: 4, groupSystem: 'roundRobin',
    refereeConfig: { mode, numberOfReferees: sr, maxConsecutiveMatches: 1 },
    teams: Array.from({ length: 4 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, name: `Team ${String(i + 1)}` })),
  });

function plane(t: Tournament) {
  const preview = buildReplanPreview(t);
  if (preview.status !== 'preview') { throw new Error(preview.reasonKey); }
  return preview;
}

function zeige(t: Tournament): { texte: string[]; bestaetigt: Match[] } {
  cleanup();
  const preview = plane(t);
  render(<ReplanPanel isOpen preview={preview} previousMatches={t.matches} teams={t.teams} onConfirm={() => undefined} onCancel={() => undefined} />);
  return {
    texte: screen.queryAllByText(/noch keinen Schiedsrichter/).map((e) => e.textContent ?? ''),
    bestaetigt: applyReplan(t, preview).matches,
  };
}

const offen = (matches: Match[]): number => matches.filter((m) => m.referee === undefined).length;

describe('@W3-046 „Neuplanung prüfen“', () => {
  it('nennt die Zahl der offenen Spiele genau einmal, „Bestätigen“ bleibt möglich', () => {
    const { texte, bestaetigt } = zeige(turnier(2, 1));
    expect(offen(bestaetigt)).toBe(3);
    expect(texte).toEqual(['3 Spiele haben noch keinen Schiedsrichter']);
    expect(screen.getByTestId('replan-confirm')).toBeEnabled();
  });

  it('zählt ein behaltenes Spiel mit seinem eigenen Schiedsrichter', () => {
    const t = turnier(2, 1);
    const vorlage = applyReplan(t, plane(t)).matches;
    const offenesSpiel = vorlage.find((m) => m.referee === undefined)!;
    const behalten: Match = { ...offenesSpiel, matchStatus: 'skipped', referee: 1 };
    const { texte, bestaetigt } = zeige({ ...t, matches: vorlage.map((m) => (m.id === behalten.id ? behalten : m)) });
    expect(offen(bestaetigt)).toBe(2);
    expect(texte).toEqual(['2 Spiele haben noch keinen Schiedsrichter']);
  });

  it('bei 0 steht nichts', () => {
    expect(zeige(turnier(2, 2)).texte).toEqual([]);
  });

  it('@W3-010 „Teams pfeifen“: die Zahl der offenen Spiele steht da', () => {
    const teams = zeige(turnier(2, 2, 'teams'));
    const n = offen(teams.bestaetigt);
    expect(n).toBeGreaterThan(1);
    expect(teams.texte).toEqual([`${String(n)} Spiele haben noch keinen Schiedsrichter`]);
  });
});
