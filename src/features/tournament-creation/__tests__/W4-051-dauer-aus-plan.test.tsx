/**
 * @W4-051 (hf-xdnc): Die Schätzung in Schritt 2 nennt bei Gruppen (mit und ohne Finalrunde) dieselbe Dauer wie
 * der Plan der Vorschau und das festgelegte Turnier – mit eingeplanten Pausen, Halbzeiten und Finalspielzeit.
 */
import { describe, it, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { DurationEstimate } from '../components/DurationEstimate';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { generateFullSchedule } from '../../../core/generators';
import type { ITournamentRepository } from '../../../core/repositories';
import type { FinalsPreset, Team, Tournament } from '../../../types/tournament';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key),
  }),
  initReactI18next: { type: '3rdParty', init: () => undefined },
}));

const repository = { get: () => Promise.resolve(null), save: () => Promise.resolve() } as unknown as ITournamentRepository;
const service = new TournamentCreationService(repository);

const teams = (count: number, groups: number | null): Team[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `10000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    name: `Muster ${String(i + 1)}`,
    ...(groups === null ? {} : { group: 'ABCDEFGH'[i % groups] }),
  }));

interface Fall {
  groups: number; teamCount: number; fields: number; preset: FinalsPreset; extra?: Partial<Tournament>;
}

const eingabe = ({ groups, teamCount, fields, preset, extra }: Fall): Partial<Tournament> => ({
  ...service.createNewTournament(),
  title: 'Mustercup', date: '2030-01-07', timeSlot: '09:00',
  groupSystem: 'groupsAndFinals', numberOfGroups: groups, numberOfTeams: teamCount, numberOfFields: fields,
  groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, finalRoundGameDuration: 10, finalRoundBreakDuration: 2,
  finalsConfig: { preset }, teams: teams(teamCount, groups),
  ...extra,
});

const vorschau = (data: Partial<Tournament>) => generateFullSchedule(service.createDraft(data));

const minutenIn = (text: string): number => {
  const gesamt = /estimatedDurationdurationEstimate\.(?:hoursAndMinutes|minutesOnly):(\{[^}]*\})/.exec(text);
  if (gesamt === null) { throw new Error(`keine Gesamtdauer in: ${text}`); }
  const { hours = 0, minutes } = JSON.parse(gesamt[1]) as { hours?: number; minutes: number };
  return hours * 60 + minutes;
};

const angezeigt = (data: Partial<Tournament>): string => {
  vi.useFakeTimers();
  const { container, unmount } = render(<DurationEstimate formData={data} />);
  act(() => { vi.advanceTimersByTime(250); });
  const text = container.textContent ?? '';
  unmount();
  vi.useRealTimers();
  return text;
};

const grundfall: Fall = { groups: 2, teamCount: 6, fields: 2, preset: 'top-4' };

const faelle: Fall[] = [
  grundfall,
  { groups: 2, teamCount: 6, fields: 2, preset: 'none' },
  { groups: 1, teamCount: 6, fields: 1, preset: 'top-4' },
  { groups: 2, teamCount: 8, fields: 1, preset: 'all-places' },
  { groups: 2, teamCount: 9, fields: 3, preset: 'final-only' },
  { groups: 4, teamCount: 12, fields: 3, preset: 'none' },
  { groups: 8, teamCount: 24, fields: 2, preset: 'none' },
  { ...grundfall, extra: { gamePeriods: 2, halftimeBreak: 3 } },
  { ...grundfall, fields: 1, extra: { finalRoundGameDuration: 20, breakBetweenPhases: 15 } },
  { ...grundfall, fields: 3, extra: { gamePeriods: 2, halftimeBreak: 2, finalRoundGameDuration: 15, finalRoundBreakDuration: 5 } },
];

const name = (f: Fall): string =>
  `${String(f.groups)} Gruppen, ${String(f.teamCount)} Teams, ${String(f.fields)} Felder, ${f.preset} ${JSON.stringify(f.extra ?? {})}`;

describe('@W4-051 Dauerschätzung bei Gruppen aus dem echten Plan', () => {
  it.each(faelle)('Schritt 2 = Vorschau: $groups/$teamCount/$fields/$preset', (fall) => {
    const data = eingabe(fall);
    const plan = vorschau(data);
    const text = angezeigt(data);
    expect(minutenIn(text), name(fall)).toBe(plan.totalDuration);
    expect(text).toContain(`durationEstimate.matchInfo:{"matches":${String(plan.allMatches.length)},`);
  });

  it.each(faelle)('festgelegt und wieder geöffnet = Schritt 2: $groups/$teamCount/$fields/$preset', async (fall) => {
    const data = eingabe(fall);
    const gespeichert = await service.publish(data);
    const geoeffnet = generateFullSchedule(gespeichert);
    expect(minutenIn(angezeigt(data)), name(fall)).toBe(geoeffnet.totalDuration);
  });

  it('vor Schritt „Teams“ (noch keine Liste) und ohne Gruppenzuteilung: Plan wie nach automatischer Zuteilung', () => {
    const soll = vorschau(eingabe(grundfall)).totalDuration;
    expect(minutenIn(angezeigt(eingabe({ ...grundfall, extra: { teams: [] } })))).toBe(soll);
    expect(minutenIn(angezeigt(eingabe({ ...grundfall, extra: { teams: teams(6, null) } })))).toBe(soll);
  });

  it('die Aufteilung nennt Spiele und Dauer beider Abschnitte aus demselben Plan', () => {
    const data = eingabe({ ...grundfall, extra: { gamePeriods: 2, halftimeBreak: 3 } });
    const text = angezeigt(data);
    for (const phase of vorschau(data).phases) {
      const minuten = Math.round((phase.endTime.getTime() - phase.startTime.getTime()) / 60_000);
      const schluessel = phase.name === 'groupStage' ? 'groupPhaseBreakdown' : 'finalsBreakdown';
      const dauer = minuten < 60
        ? `durationEstimate.minutesOnly:${JSON.stringify({ minutes: minuten })}`
        : `durationEstimate.hoursAndMinutes:${JSON.stringify({ hours: Math.floor(minuten / 60), minutes: minuten % 60 })}`;
      expect(text).toContain(`durationEstimate.${schluessel}:${JSON.stringify({ matches: phase.matches.length, duration: dauer })}`);
    }
  });

  it('nach einer Änderung rechnet der Plan erst nach kurzer Ruhe neu (Klicken bleibt flüssig)', () => {
    vi.useFakeTimers();
    try {
      const vorher = eingabe(grundfall);
      const nachher = eingabe({ ...grundfall, fields: 1 });
      const { container, rerender } = render(<DurationEstimate formData={vorher} />);
      act(() => { vi.advanceTimersByTime(250); });
      rerender(<DurationEstimate formData={nachher} />);
      expect(minutenIn(container.textContent ?? '')).toBe(vorschau(vorher).totalDuration);
      act(() => { vi.advanceTimersByTime(250); });
      expect(minutenIn(container.textContent ?? '')).toBe(vorschau(nachher).totalDuration);
    } finally {
      vi.useRealTimers();
    }
  });

  it('nicht erzeugbarer Plan (Finalrunde bei 3 Gruppen): die Formel bleibt als Rückfall sichtbar', () => {
    render(<DurationEstimate formData={eingabe({ groups: 3, teamCount: 9, fields: 2, preset: 'top-4' })} />);
    expect(screen.getByTestId('duration-estimate').textContent).toContain('estimatedDuration');
  });
});
