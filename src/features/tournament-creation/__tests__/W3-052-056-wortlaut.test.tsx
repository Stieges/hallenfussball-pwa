/**
 * Wortlaut in beiden Sprachen (REVIEW-PR848 V7): der Satz zu „Unbeteiligte Teams“ in der Finalrunde (@W3-052) und der
 * Hinweis bei ungleichen Einsätzen (@W3-056), hier auch auf Englisch.
 */
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { RefereeSettings } from '../components/RefereeSettings';
import { UnevenRefereeHint } from '../components/UnevenRefereeHint';
import { plan, turnier } from '../../../core/generators/__tests__/teamRefereeKit';
import { createRealI18n, type RealLanguage } from '../../../test/realI18n';

vi.unmock('i18next');
vi.unmock('react-i18next');

const zeige = async (lng: RealLanguage, ui: React.ReactElement): Promise<string> => {
  const i18n = await createRealI18n(lng);
  return (render(<I18nextProvider i18n={i18n}>{ui}</I18nextProvider>).container.textContent ?? '').replace(/\s+/g, ' ');
};

describe('@W3-052 Satz zu „Unbeteiligte Teams“', () => {
  it.each<[RealLanguage, string]>([
    ['de', 'Unbeteiligte Teams: Teams, die in diesem Finalspiel nicht spielen und gerade frei sind.'],
    ['en', 'Non-participating teams: Teams that are not playing in this final match and are free at that time.'],
  ])('%s', async (lng, satz) => {
    const text = await zeige(lng, <RefereeSettings formData={{ groupSystem: 'groupsAndFinals', refereeConfig: { mode: 'teams' } }} onUpdate={vi.fn()} />);
    expect(text).toContain(satz);
  });
});

describe('@W3-056 Hinweis bei ungleichen Einsätzen, Englisch', () => {
  it('9 Teams, 3 Felder: Team und Zahl', async () => {
    const t = turnier(9, 3);
    const text = await zeige('en', <UnevenRefereeHint config={t.refereeConfig} teams={t.teams} matches={plan(t)} />);
    expect(text).toBe('Team B referees 10 matches, the team with the fewest 3.');
  });
});
