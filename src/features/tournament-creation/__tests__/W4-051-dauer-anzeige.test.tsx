/**
 * @W4-051: Anzeige der Dauer – eingestellte Spielzeit bei Halbzeiten, Dauerwarnung aus derselben Dauer wie die
 * Schätzung, kurze Schreibweise mit Phasenpause und verzögerter erster Aufruf.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { DurationEstimate } from '../components/DurationEstimate';
import { ValidationWarnings } from '../components/ValidationWarnings';
import { ScheduleListHead } from '../../../components/schedule/ScheduleListHead';
import { TournamentHeader } from '../../../components/schedule/TournamentHeader';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { generateFullSchedule } from '../../../core/generators';
import type { ITournamentRepository } from '../../../core/repositories';
import type { Tournament } from '../../../types/tournament';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import deSport from '../../../i18n/locales/de/sport.json';
import enSport from '../../../i18n/locales/en/sport.json';
import deTournament from '../../../i18n/locales/de/tournament.json';
import enTournament from '../../../i18n/locales/en/tournament.json';
import deWizard from '../../../i18n/locales/de/wizard.json';
import enWizard from '../../../i18n/locales/en/wizard.json';

vi.unmock('i18next');
vi.unmock('react-i18next');

const repository = { get: () => Promise.resolve(null), save: () => Promise.resolve() } as unknown as ITournamentRepository;
const service = new TournamentCreationService(repository);

const eingabe = (extra: Partial<Tournament> = {}): Partial<Tournament> => ({
  ...service.createNewTournament(),
  title: 'Mustercup', date: '2030-01-07', timeSlot: '09:00',
  groupSystem: 'groupsAndFinals', numberOfGroups: 2, numberOfTeams: 6, numberOfFields: 2,
  groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, finalRoundGameDuration: 10, finalRoundBreakDuration: 2,
  finalsConfig: { preset: 'top-4' },
  teams: Array.from({ length: extra.numberOfTeams ?? 6 }, (_, i) => ({
    id: `10000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, name: `Muster ${String(i + 1)}`, group: 'AB'[i % 2],
  })),
  ...extra,
});

const zeige = async (ui: ReactElement, sprache: 'de' | 'en' = 'de') => {
  const i18n = createInstance();
  await i18n.use(initReactI18next).init({
    lng: sprache, defaultNS: 'tournament', ns: ['tournament', 'wizard', 'sport'], returnNull: false,
    resources: {
      de: { tournament: deTournament, wizard: deWizard, sport: deSport },
      en: { tournament: enTournament, wizard: enWizard, sport: enSport },
    },
    interpolation: { escapeValue: false },
  });
  vi.useFakeTimers();
  return render(<I18nextProvider i18n={i18n}>{ui}</I18nextProvider>);
};
const ruhe = () => { act(() => { vi.advanceTimersByTime(250); }); };

afterEach(() => { vi.useRealTimers(); });

describe('@W4-051 Spielzeit bleibt die eingestellte', () => {
  const halbzeiten = { gamePeriods: 2, halftimeBreak: 3 };

  it.each([
    ['Vorschau', () => Promise.resolve(service.createDraft(eingabe(halbzeiten)))],
    ['gespeichertes Turnier', () => service.publish(eingabe(halbzeiten))],
  ])('%s: Reiter „Spielplan“ und „Spieldauer“ nennen 10 Minuten, nicht 13', async (_name, turnier) => {
    const schedule = generateFullSchedule(await turnier());
    const { container } = await zeige(<><ScheduleListHead schedule={schedule} /><TournamentHeader schedule={schedule} /></>);
    expect(screen.getByTestId('schedule-list-duration').textContent).toBe('10 Minuten je Spiel');
    expect(container.textContent).toMatch(/Spieldauer:\s*10 Minuten/);
    expect(container.textContent).not.toContain('13 Minuten');
  });
});

describe('@W4-051 Text der Schätzung', () => {
  it('Stunden und Minuten kurz, Pause zwischen den Abschnitten in derselben Zeile', async () => {
    await zeige(<DurationEstimate formData={eingabe()} />);
    ruhe();
    const text = screen.getByTestId('duration-estimate').textContent;
    expect(text).toContain('Geschätzte Turnierdauer: 1 Std. 58 Minuten');
    const zeile = screen.getByTestId('duration-breakdown').textContent;
    expect(zeile).toBe('Gruppenphase: 6 Spiele (58 Minuten)Pause: 14 MinutenFinalrunde: 4 Spiele (46 Minuten)');
  });

  it('englisch', async () => {
    await zeige(<DurationEstimate formData={eingabe()} />, 'en');
    ruhe();
    expect(screen.getByTestId('duration-estimate').textContent).toContain('1 h 58 minutes');
    expect(screen.getByTestId('duration-breakdown').textContent)
      .toBe('Group stage: 6 matches (58 minutes)Break: 14 minutes' + 'Final round: 4 matches (46 minutes)');
  });
});

describe('@W4-051 erster Aufruf verzögert', () => {
  it('der Schritt erscheint ohne Zahl, der Plan rechnet erst nach kurzer Ruhe', async () => {
    await zeige(<DurationEstimate formData={eingabe()} />);
    const vorher = screen.getByTestId('duration-estimate').textContent;
    expect(vorher).toBe('📊Geschätzte Turnierdauer: …');
    ruhe();
    expect(screen.getByTestId('duration-estimate').textContent).toContain('1 Std. 58 Minuten');
  });
});

describe('@W4-051 Dauerwarnung mit derselben Dauer wie die Schätzung', () => {
  // Formel der Warnung: 30 Gruppenspiele × 12 Minuten = genau 6 h; der Plan mit Finalrunde liegt darüber
  const lang = eingabe({ numberOfTeams: 12, numberOfFields: 1 });

  it('nennt die Stunden des Plans', async () => {
    const stunden = Math.round(generateFullSchedule(service.createDraft(lang)).totalDuration / 60);
    await zeige(<ValidationWarnings formData={lang} />);
    ruhe();
    expect(screen.getByText(new RegExp(`(Turnierdauer von ca\\. |duration of approx\\. |duration of )${String(stunden)}\\s?h`, 'i'))).toBeInTheDocument();
  });
});
