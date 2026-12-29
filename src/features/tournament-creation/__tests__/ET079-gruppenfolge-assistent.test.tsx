/**
 * Assistent, Schritt „Modus“, Tabellenregeln (A5-1, Record Endstand, @ET-079): Satz zur Reihenfolge zwischen Gruppen
 * ohne Finalrunde – nicht mit Finalrunde und nicht mit nur einer Gruppe.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { PlayOutPlacesSection } from '../components/PlayOutPlacesSection';
import { realI18nWrapper } from '../../tournament-management/__tests__/openPlacementTestHelpers';
import type { Tournament } from '../../../types/tournament';

const SATZ = {
  de: 'Ohne Finalrunde ordnet der Endstand zuerst nach dem Platz in der Gruppe, dann nach den Werten je Spiel. Der direkte Vergleich zählt nur innerhalb einer Gruppe.',
  en: 'Without a final round, the final standings go by group place first, then by values per match. Head-to-head only counts within a group.',
};
const ZWEI: Partial<Tournament> = { groupSystem: 'groupsAndFinals', numberOfGroups: 2, numberOfTeams: 8, finalsConfig: { preset: 'none' } };

async function show(formData: Partial<Tournament>, lng: 'de' | 'en' = 'de') {
  const Wrapper = await realI18nWrapper(lng);
  render(<Wrapper><PlayOutPlacesSection formData={formData} onUpdate={() => undefined} /></Wrapper>);
}

describe('@ET-079 Der Assistent erklärt die Reihenfolge zwischen Gruppen ohne Finalrunde', () => {
  it.each(['de', 'en'] as const)('@ET-079 (%s): zwei Gruppen, keine Finalrunde → Satz', async (lng) => {
    await show(ZWEI, lng);
    expect(screen.getByText(SATZ[lng])).toBeInTheDocument();
  });

  it.each([
    ['Gruppenzahl noch nicht angefasst (Voreinstellung 2), Finalrunde noch nicht gewählt', { groupSystem: 'groupsAndFinals' as const, numberOfTeams: 8 }],
    ['drei Gruppen', { ...ZWEI, numberOfGroups: 3 }],
  ])('@ET-079 %s → Satz', async (_name, formData) => {
    await show(formData);
    expect(screen.getByText(SATZ.de)).toBeInTheDocument();
  });

  it.each([
    ['mit Finalrunde', { ...ZWEI, finalsConfig: { preset: 'top-4' as const } }],
    ['nur eine Gruppe', { ...ZWEI, numberOfGroups: 1 }],
    ['Jeder gegen jeden (stehengebliebene Gruppenzahl)', { ...ZWEI, groupSystem: 'roundRobin' as const }],
  ])('@ET-079 Gegenbeispiel: %s → kein Satz', async (_name, formData) => {
    await show(formData);
    expect(screen.queryByText(SATZ.de)).toBeNull();
  });
});
