/**
 * „Offene Punkte“ nennt jede offene Festlegung der Finalrunde, mit und ohne Konto (hf-pt8f, @TM-062, @TM-240, @TM-083).
 * Ohne Konto sind Klärungsliste und Folgen-Hinweise aus: der Knopf erscheint nur, wenn etwas festzulegen ist.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { ADV } from '../../../test/advancementKit';
import { bothAbsentTournament } from '../../../test/advancementUiKit';
import type { Tournament } from '../../../types/tournament';
import { zustand } from '../../folgenhinweise/__tests__/bracketNoticeFake';

const env = vi.hoisted(() => ({ rights: new Set<string>() }));
const konto = { klaeren: false };
vi.mock('../../auth/hooks/useCan', () => ({ useCan: (permission: string) => env.rights.has(permission) }));
vi.mock('../../klaerungsliste/useMatchReviews', () => ({ useMatchReviews: () => ({ enabled: konto.klaeren, reviews: [], refresh: vi.fn() }) }));
vi.mock('../../folgenhinweise/useFolgenHinweise', () => ({ useFolgenHinweise: () => ({ ...zustand([]), enabled: false }), FOLGEN_POLL_MS: 15_000 }));

await initRealDeI18n();
const { OffenePunkteEinstieg } = await import('../OffenePunkteEinstieg');

beforeEach(() => { env.rights = new Set(['manageLifecycle']); konto.klaeren = false; });

function Wo() { const l = useLocation(); return <span data-testid="adresse">{l.pathname + l.search}</span>; }
function zeige(turnier: Tournament = bothAbsentTournament(), pfad = '/tournament/T-adv/schedule') {
  render(<MemoryRouter initialEntries={[pfad]}><OffenePunkteEinstieg tournament={turnier} /><Wo /></MemoryRouter>);
}
const oeffne = () => fireEvent.click(screen.getByTestId('offene-punkte-knopf'));

describe('@TM-062 offene Festlegung in „Offene Punkte“', () => {
  it('ohne Konto: Knopf mit 1, eigener Abschnitt mit Spiel und Aufgabe, sperrt den Abschluss', () => {
    zeige();
    expect(screen.getByTestId('offene-punkte-zaehler')).toHaveTextContent('1');
    oeffne();
    const eintrag = screen.getByTestId(`offene-punkte-festlegen-${ADV.hf1}`);
    expect(eintrag).toHaveTextContent('Halbfinale 1: Weiterkommen festlegen');
    expect(eintrag).toHaveTextContent('Beide Teams nicht angetreten');
    expect(screen.getByTestId('offene-punkte-sperre')).toHaveTextContent('Turnier abschließen ist gesperrt');
    expect(screen.queryByTestId('offene-punkte-abschnitt-klaeren')).toBeNull();
    expect(screen.queryByTestId('offene-punkte-sprungzeile')).toBeNull();
  });

  it.each([
    ['/tournament/T-adv/schedule', '/tournament/T-adv/schedule'],
    ['/tournament/T-adv/management', '/tournament/T-adv/management'],
    ['/tournament/T-adv/standings', '/tournament/T-adv/schedule'],
  ])('Tipp aus %s: Ansicht zu, Dialog-Adresse in %s', (von, nach) => {
    zeige(bothAbsentTournament(), von);
    oeffne();
    fireEvent.click(screen.getByTestId(`offene-punkte-festlegen-${ADV.hf1}`));
    expect(screen.getByTestId('adresse').textContent).toBe(`${nach}?weiterkommen=${ADV.hf1}`);
  });

  it('festgelegt → kein Eintrag, ohne Konto auch kein Knopf', () => {
    zeige(bothAbsentTournament({ advanceTeamId: ADV.berg }));
    expect(screen.queryByTestId('offene-punkte-knopf')).toBeNull();
  });

  it('@TM-083: ohne das Recht weder Knopf noch Eintrag', () => {
    env.rights = new Set(['leadMatches', 'writeMatchData']);
    zeige();
    expect(screen.queryByTestId('offene-punkte-knopf')).toBeNull();
  });
});
