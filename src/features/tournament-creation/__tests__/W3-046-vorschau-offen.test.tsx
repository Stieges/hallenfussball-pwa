/**
 * @W3-046: Die Vorschau sagt, wie viele Spiele noch keinen Schiedsrichter haben – einmal, mit Ein- und Mehrzahl, bei 0
 * gar nicht. Fertigstellen bleibt möglich. Echter Spielplan-Erzeuger.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { Tournament } from '../../../types/tournament';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../test/realDeI18n';
import enWizard from '../../../i18n/locales/en/wizard.json';

vi.mock('../../../components/ScheduleDisplay', () => ({ ScheduleDisplay: () => null }));
vi.mock('../../../components/PreviewPdfButton', () => ({ PreviewPdfButton: () => null }));

import i18next from 'i18next';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { generateFullSchedule } from '../../../core/generators';
import { TournamentPreview } from '../TournamentPreview';

await initRealDeI18n();

const turnier = (teams: number, felder: number, sr: number, mode: 'organizer' | 'teams' | 'none' = 'organizer'): Tournament =>
  new TournamentCreationService({} as never).createDraft({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: felder, numberOfTeams: teams, groupSystem: 'roundRobin',
    refereeConfig: { mode, numberOfReferees: sr, maxConsecutiveMatches: 1 },
    teams: Array.from({ length: teams }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, name: `Team ${String(i + 1)}` })),
  });

const onPublish = vi.fn();
function zeige(t: Tournament): string[] {
  cleanup();
  render(<TournamentPreview tournament={t} schedule={generateFullSchedule(t)} onEdit={() => undefined} onPublish={onPublish} />);
  return screen.queryAllByText(/noch keinen Schiedsrichter|no referee yet/).map((e) => e.textContent ?? '');
}

describe('@W3-046 Vorschau', () => {
  it('nennt die Zahl der offenen Spiele genau einmal', () => {
    // 4 Teams, 2 Felder: 6 Spiele in 3 Zeitfenstern, je Fenster bleibt eines offen
    expect(zeige(turnier(4, 2, 1))).toEqual(['3 Spiele haben noch keinen Schiedsrichter']);
  });

  it('Einzahl bei genau einem offenen Spiel', () => {
    // der Plan bis auf das erste Spiel besetzt
    const t = turnier(4, 2, 1);
    const plan = generateFullSchedule(t).allMatches;
    const nurEines = { ...t, refereeConfig: { ...t.refereeConfig!, manualAssignments: {} } };
    render(<TournamentPreview tournament={nurEines} onEdit={() => undefined} onPublish={onPublish}
      schedule={{ ...generateFullSchedule(nurEines), allMatches: plan.map((m, i) => ({ ...m, referee: i === 0 ? undefined : 1 })) }} />);
    expect(screen.getByText('1 Spiel hat noch keinen Schiedsrichter')).toBeInTheDocument();
  });

  it('bei 0 steht nichts, ebenso ohne Schiedsrichter', () => {
    expect(zeige(turnier(4, 2, 2))).toEqual([]);
    expect(zeige(turnier(4, 2, 1, 'none'))).toEqual([]);
  });

  it('„Teams pfeifen“: kein Hinweis, obwohl das erste Spiel je Feld keinen hat', () => {
    const t = turnier(4, 2, 1, 'teams');
    expect(generateFullSchedule(t).allMatches.some((m) => m.referee === undefined)).toBe(true);
    expect(zeige(t)).toEqual([]);
  });

  it('Fertigstellen bleibt möglich', () => {
    zeige(turnier(4, 2, 1));
    fireEvent.click(screen.getByTestId('preview-publish'));
    expect(onPublish).toHaveBeenCalled();
  });

  it('englisch', async () => {
    i18next.addResourceBundle('en', 'wizard', enWizard);
    await i18next.changeLanguage('en');
    expect(zeige(turnier(4, 2, 1))).toEqual(['3 matches have no referee yet']);
    await i18next.changeLanguage('de');
  });
});
