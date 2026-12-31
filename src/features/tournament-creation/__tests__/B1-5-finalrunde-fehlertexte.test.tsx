/**
 * B1.5 PR 2a – Fehler der Finalrunde sind in beiden Sprachen verständlich, beim Neu-Planen mit passendem Rat
 * (Record Turniermodi, @TM-176).
 */
import { describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { createInstance, type TFunction } from 'i18next';
import deWizard from '../../../i18n/locales/de/wizard.json';
import enWizard from '../../../i18n/locales/en/wizard.json';
import { buildFinalsTemplate } from '../../../core/generators/finalsTemplates';
import { finalsErrorText, finalsSuggestionKey } from '../utils/finalsErrorText';
import { buildReplanPreview } from '../utils/replan';
import { createMockTournament, createMockTeams } from '../../../test/factories';
import type { FinalsConfig } from '../../../types/tournament';

async function wizardT(lng: 'de' | 'en'): Promise<TFunction<'wizard'>> {
  const instance = createInstance();
  await instance.init({ lng, fallbackLng: false, ns: ['wizard'], defaultNS: 'wizard', resources: { de: { wizard: deWizard }, en: { wizard: enWizard } } });
  return instance.getFixedT(lng, 'wizard');
}

const errorOf = (groups: number | undefined, sizes: number[], config: FinalsConfig): unknown => {
  try {
    buildFinalsTemplate(groups, sizes, config);
  } catch (error) {
    return error;
  }
  throw new Error('kein Fehler');
};

/** Fall → Fehler, Wörter im deutschen und englischen Text. */
const CASES: ReadonlyArray<[string, unknown, string, string]> = [
  ['Gruppenzahl fehlt', errorOf(undefined, [4, 4], { preset: 'top-4' }), 'Gruppenzahl fehlt', 'number of groups is missing'],
  ['Gruppenzahl passt nicht', errorOf(3, [4, 4], { preset: 'top-4' }), '(3)', '(3)'],
  ['3 Gruppen', errorOf(3, [4, 4, 4], { preset: 'top-4' }), 'noch nicht möglich', 'Not yet possible'],
  ['unbekannter Platz', errorOf(2, [4, 4], { preset: 'top-4', placements: [9] }), 'Platz 9', 'place 9'],
  ['ohne Halbfinale', errorOf(2, [4, 4], { preset: 'final-only', placements: [3] }), 'Halbfinale', 'semi-final'],
  ['Platz 5 bei 1 Gruppe', errorOf(1, [6], { preset: 'top-4', placements: [5] }), 'nur bei 2 Gruppen', 'only with 2 groups'],
  ['Gruppen zu klein für Platz 7', errorOf(2, [3, 3], { preset: 'top-4', placements: [7] }), 'mindestens 4', 'at least 4'],
  ['1 Gruppe zu 3', errorOf(1, [3], { preset: 'top-4' }), '4 Teams', '4 teams'],
];

describe('@TM-176:teil Fehlertexte der Finalrunde in beiden Sprachen', () => {
  it.each(CASES)('@TM-176:teil %s', async (_name, error, german, english) => {
    const de = finalsErrorText(error, await wizardT('de'));
    const en = finalsErrorText(error, await wizardT('en'));

    expect(de).toContain(german);
    expect(en).toContain(english);
    expect(en).not.toMatch(/Gruppe|Spiel um Platz|Halbfinale/);
    expect(finalsSuggestionKey(error)).toMatch(/^replan\.suggestionFinals\./);
  });

  it('ein fremder Fehler ist kein Finalrunden-Fehler', async () => {
    expect(finalsErrorText(new Error('boom'), await wizardT('de'))).toBeNull();
    expect(finalsSuggestionKey(new Error('boom'))).toBeNull();
  });
});

describe('Neu-Planen: Rat je Fehlerart statt „Mindestpause senken oder ein Feld hinzufügen“', () => {
  const tournament = (groups: number, config: FinalsConfig) => {
    const teams = createMockTeams(groups * 4, groups);
    return createMockTournament({ teams, numberOfTeams: teams.length, numberOfGroups: groups, groupSystem: 'groupsAndFinals', finalsConfig: config, matches: [] });
  };

  it.each<[string, number, FinalsConfig, string]>([
    ['3 Gruppen', 3, { preset: 'top-4' }, 'replan.suggestionFinals.followsLater'],
    ['Platz 3 ohne Halbfinale', 2, { preset: 'final-only', placements: [3] }, 'replan.suggestionFinals.placements'],
  ])('%s', async (_name, groups, config, suggestion) => {
    const preview = buildReplanPreview(tournament(groups, config));

    expect(preview).toMatchObject({ status: 'impossible', reasonKey: 'replan.reasonFinals', suggestionKey: suggestion });
    expect(preview.status === 'impossible' ? finalsErrorText(preview.error, await wizardT('en')) : null).toBeTruthy();
    expect(preview.status === 'impossible' ? preview.detail : 'x').toBeUndefined();
  });
});
