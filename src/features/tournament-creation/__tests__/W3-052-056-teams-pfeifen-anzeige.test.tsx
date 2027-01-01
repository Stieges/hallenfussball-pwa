/**
 * „Teams pfeifen“ im Assistenten: Einstellung Finalrunde (@W3-052), Zahl offener Spiele (@W3-010) und Hinweis bei
 * ungleichen Einsätzen (@W3-056).
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RefereeSettings } from '../components/RefereeSettings';
import { RefereePlanHints } from '../components/RefereePlanHints';
import { plan, turnier } from '../../../core/generators/__tests__/teamRefereeKit';
import type { FinalsRefereeMode, Tournament } from '../../../types/tournament';
import { initRealDeI18n } from '../../../test/realDeI18n';

vi.unmock('i18next');
vi.unmock('react-i18next');

await initRealDeI18n();

const finalAuswahl = (finalsRefereeMode?: FinalsRefereeMode): HTMLSelectElement => {
  render(<RefereeSettings formData={{ groupSystem: 'groupsAndFinals', refereeConfig: { mode: 'teams', finalsRefereeMode } }} onUpdate={vi.fn()} />);
  return screen.getByLabelText<HTMLSelectElement>('Schiedsrichter in Finalphase');
};

describe('@W3-052 Auswahl „Schiedsrichter in Finalphase“', () => {
  it('bietet „Keine“ und „Unbeteiligte Teams“ an, sonst nichts', () => {
    expect([...finalAuswahl().options].map((o) => o.value)).toEqual(['none', 'nonParticipatingTeams']);
  });

  it.each<[FinalsRefereeMode | undefined, string]>([
    [undefined, 'nonParticipatingTeams'], ['neutralTeams', 'nonParticipatingTeams'],
    ['nonParticipatingTeams', 'nonParticipatingTeams'], ['none', 'none'],
  ])('gespeichert %s → gezeigt %s', (gespeichert, gezeigt) => {
    expect(finalAuswahl(gespeichert).value).toBe(gezeigt);
  });
});

const hinweise = (t: Tournament): void => {
  render(<RefereePlanHints config={t.refereeConfig} matches={plan(t)} teams={t.teams} />);
};

describe('@W3-010 @W3-056 Hinweise zur Zuteilung in der Vorschau', () => {
  it('@W3-010 4 Teams, 2 Felder: „6 Spiele haben noch keinen Schiedsrichter“', () => {
    hinweise(turnier(4, 2));
    expect(screen.getByTestId('referee-open-hint')).toHaveTextContent('6 Spiele haben noch keinen Schiedsrichter');
    expect(screen.queryByTestId('referee-uneven-hint')).toBeNull();
  });

  it('@W3-056 9 Teams, 3 Felder: nennt das Team mit den meisten Einsätzen und die Zahl', () => {
    hinweise(turnier(9, 3));
    expect(screen.getByTestId('referee-uneven-hint')).toHaveTextContent('Team B pfeift 10-mal, das Team mit den wenigsten Einsätzen 3-mal.');
  });

  it('@W3-056 Gegenbeispiel: 8 Teams, 2 Felder (Abstand unter 3) – kein Hinweis', () => {
    hinweise(turnier(8, 2));
    expect(screen.queryByTestId('referee-uneven-hint')).toBeNull();
  });

  it('@W3-056 Gegenbeispiel: „Veranstalter stellt“ bekommt den Hinweis nicht', () => {
    hinweise(turnier(9, 3, { refereeConfig: { mode: 'organizer', numberOfReferees: 9, maxConsecutiveMatches: 1 } }));
    expect(screen.queryByTestId('referee-uneven-hint')).toBeNull();
  });
});
