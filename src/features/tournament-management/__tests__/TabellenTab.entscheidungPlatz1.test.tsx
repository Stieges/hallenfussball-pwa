/**
 * Reiter „Endstand“: freiwillige Entscheidung um Platz 1 bei mehreren Gruppen ohne Finalrunde (A5-2, @ET-068, @ET-081,
 * @ET-082; Schutz @ET-064, @ET-067). Echte Texte, echter Dienst gegen die Speicher-Attrappe mit Versionslogik.
 */
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { TabellenTab } from '../TabellenTab';
import { realI18nWrapper, scheduleAndStandings } from './openPlacementTestHelpers';
import { StandingTieContext } from '../standings/standingTieContext';
import { MemoryRepo } from '../../../core/standings/__tests__/decisionTestKit';
import { abgeschlossen, DREIER, freieGruppen, geteilterErster, VIERER } from '../../../core/standings/finalStandings/__tests__/gruppenOhneFinalrundeKit';
import { H } from '../../../core/standings/finalStandings/__tests__/hallencupKit';
import type { Tournament } from '../../../types/tournament';

interface Lage { canDecide?: boolean; online?: boolean }

async function show(tournament: Tournament, lage: Lage = {}, lng: 'de' | 'en' = 'de') {
  const repo = new MemoryRepo(tournament);
  const service = repo.service();
  const Wrapper = await realI18nWrapper(lng);
  const neuLaden = { run: (): void => undefined };
  const Harness = () => {
    const [current, setCurrent] = useState(repo.tournament);
    neuLaden.run = () => setCurrent(repo.tournament);
    const { schedule, standings } = scheduleAndStandings(current);
    return (
      <StandingTieContext.Provider value={{
        tournamentId: current.id, canDecide: lage.canDecide ?? true, online: lage.online ?? true, service,
        onChanged: () => { setCurrent(repo.tournament); return Promise.resolve(); }, openRules: () => undefined,
      }}>
        <TabellenTab tournament={current} schedule={schedule} currentStandings={standings} view="final" />
      </StandingTieContext.Provider>
    );
  };
  render(<Wrapper><Harness /></Wrapper>);
  return { repo, neuLaden: (): void => { act(() => { neuLaden.run(); }); } };
}

const zeilen = (): string[] => screen.getAllByTestId('final-standing-row').slice(0, 3)
  .map((row) => `${row.getAttribute('data-place') ?? ''} ${/FC Nord|SG Mitte|SV Süd/.exec(row.textContent ?? '')?.[0] ?? ''}`);
const taste = () => screen.queryByTestId('cross-tie-decide');
const VERBOTEN = /nötig|pflicht|needed|required/i;

async function fuerMitteEintragen(): Promise<void> {
  await userEvent.click(screen.getByTestId('cross-tie-decide'));
  await userEvent.type(screen.getByLabelText(/SG Mitte/), '4');
  await userEvent.type(screen.getByLabelText(/FC Nord/), '3');
  await userEvent.click(screen.getByTestId('tie-decision-save'));
  await waitFor(() => expect(screen.queryByTestId('tie-decision-dialog')).toBeNull());
}

describe('@ET-068 Gleichstand entscheiden im Reiter „Endstand“', () => {
  it('@ET-068 Satz und Taste, nichts von „nötig“ oder „Pflicht“; 4:3 für Mitte ergibt Mitte 1, Nord 2, Süd 3', async () => {
    const { repo } = await show(geteilterErster());
    const box = screen.getByTestId('cross-tie');
    expect(within(box).getByText('FC Nord und SG Mitte teilen sich Platz 1.')).toBeInTheDocument();
    expect(box.textContent).not.toMatch(VERBOTEN);
    expect(taste()).toHaveTextContent('Gleichstand entscheiden');
    expect(zeilen()).toEqual(['1 FC Nord', '1 SG Mitte', '3 SV Süd']);

    await userEvent.click(screen.getByTestId('cross-tie-decide'));
    const dialog = screen.getByTestId('tie-decision-dialog');
    expect(dialog.textContent).not.toMatch(VERBOTEN);
    expect(dialog.textContent).not.toMatch(/Tabelle|Platz teilen/);
    expect(screen.queryByTestId('tie-accept-result')).toBeNull();
    await userEvent.click(screen.getByTestId('tie-dialog-close'));

    await fuerMitteEintragen();
    expect(repo.writes).toBe(1);
    expect(zeilen()).toEqual(['1 SG Mitte', '2 FC Nord', '3 SV Süd']);
    const info = screen.getByTestId('tie-decided-info');
    expect(info).toHaveTextContent('Strafstoßschießen 4:3 für SG Mitte');
    expect(info).toHaveTextContent('SG Mitte steht im Endstand vor FC Nord.');
    expect(info).toHaveTextContent('Möglich bis zum Turnierabschluss.');
    expect(info.textContent).not.toMatch(/Tabelle|Gruppe/);
    expect(taste()).toBeNull();
  });

  it('@ET-068 Englisch: Satz, Taste und Wirkung', async () => {
    await show(geteilterErster(), {}, 'en');
    expect(screen.getByText('FC Nord and SG Mitte share place 1.')).toBeInTheDocument();
    expect(taste()).toHaveTextContent('Decide tie');
  });

  it('@ET-068 drei gleiche Erste: Reihenfolge, ohne Grund kein Speichern', async () => {
    const t = abgeschlossen(freieGruppen([
      { group: 'A', size: 4, results: VIERER }, { group: 'B', size: 4, results: VIERER }, { group: 'C', size: 3, results: DREIER },
    ]));
    const { repo } = await show(t);
    expect(screen.getByText('A1, B1 und C1 teilen sich Platz 1.')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('cross-tie-decide'));
    const dialog = screen.getByTestId('tie-decision-dialog');
    expect(dialog.textContent).not.toMatch(VERBOTEN);
    expect(screen.getByTestId('tie-decision-save')).toBeDisabled();
    expect(dialog).toHaveTextContent('Zum Speichern bitte einen Grund angeben, keine Spielernamen.');
    expect(screen.getByTestId('tie-reason')).toHaveAccessibleDescription('Zum Speichern bitte einen Grund angeben, keine Spielernamen.');
    await userEvent.type(screen.getByTestId('tie-reason'), 'Strafstoßschießen zu dritt');
    await userEvent.click(screen.getByTestId('tie-decision-save'));
    await waitFor(() => expect(screen.queryByTestId('tie-decision-dialog')).toBeNull());
    expect(screen.getAllByTestId('final-standing-row').slice(0, 3).map((r) => r.getAttribute('data-place'))).toEqual(['1', '2', '3']);
    expect(repo.tournament.decisionLog?.[0]?.reason).toBe('Strafstoßschießen zu dritt');
  });

  it('@ET-068 zwei Geräte: die zweite Person sieht die erste Entscheidung', async () => {
    const { repo } = await show(geteilterErster());
    await userEvent.click(screen.getByTestId('cross-tie-decide'));
    repo.author = 'Maria';
    await repo.service(['zuerst']).decide(repo.tournament.id, {
      groupId: '', teamIds: [H.nord, H.mitte], order: [H.nord, H.mitte], kind: 'shootout', shootout: { winner: 5, loser: 4 },
    });
    await userEvent.type(screen.getByLabelText(/SG Mitte/), '4');
    await userEvent.type(screen.getByLabelText(/FC Nord/), '3');
    await userEvent.click(screen.getByTestId('tie-decision-save'));
    expect(await screen.findByTestId('tie-seen')).toHaveTextContent('Schon entschieden von Maria');
    expect(screen.getByTestId('tie-seen-current')).toHaveTextContent('Strafstoßschießen 5:4 für FC Nord');
    expect(screen.getByTestId('tie-decision-dialog').textContent).not.toMatch(/Tabelle/);
    expect(repo.writes).toBe(1);
  });
});

describe('@ET-082 Zurücknehmen bis zum Abschluss', () => {
  it('@ET-082 nach dem Zurücknehmen stehen beide wieder auf Platz 1 und die Taste ist wieder da', async () => {
    await show(geteilterErster());
    await fuerMitteEintragen();
    await userEvent.click(screen.getByTestId('tie-accept-withdraw'));
    await waitFor(() => expect(screen.queryByTestId('tie-decided-info')).toBeNull());
    expect(zeilen()).toEqual(['1 FC Nord', '1 SG Mitte', '3 SV Süd']);
    expect(taste()).toBeInTheDocument();
  });
});

describe('@ET-081 Nach einer Korrektur', () => {
  it('@ET-081 die Entscheidung steht nicht mehr da, keine neue wird verlangt', async () => {
    const { repo, neuLaden } = await show(geteilterErster());
    await fuerMitteEintragen();
    repo.tournament = {
      ...repo.tournament,
      matches: repo.tournament.matches.map((m) => (m.slotA.kind === 'team' && m.slotA.teamId === H.nord && m.slotB.kind === 'team' && m.slotB.teamId === H.ost
        ? { ...m, scoreA: 5, scoreB: 0 } : m)),
    };
    neuLaden();
    expect(screen.queryByTestId('tie-decided-info')).toBeNull();
    expect(taste()).toBeNull();
    expect(screen.queryByTestId('cross-tie')).toBeNull();
  });
});

describe('@ET-068 keine Taste', () => {
  /** Nur Platz 3 geteilt: A1 gewinnt höher, die Gruppenzweiten sind gleich. */
  const nurDritterGeteilt = () => abgeschlossen(freieGruppen([
    { group: 'A', size: 4, results: VIERER.replace('1-3 2:0', '1-3 4:0') }, { group: 'B', size: 4, results: VIERER },
  ]));

  it.each([
    ['@ET-064 eine Gruppe ist noch offen', () => ({ ...geteilterErster(), groupCompletions: geteilterErster().groupCompletions?.filter((c) => c.groupId !== 'B') }), {}],
    ['nur Platz 3 ist geteilt', nurDritterGeteilt, {}],
    ['Helfer', geteilterErster, { canDecide: false }],
    ['abgeschlossenes Turnier', () => ({ ...geteilterErster(), lifecycleStatus: 'finished' as const }), {}],
    ['mit Finalrunde', () => ({ ...geteilterErster(), finalsConfig: { preset: 'top-4' as const } }), {}],
    ['abgebrochenes Turnier', () => ({ ...geteilterErster(), lifecycleStatus: 'cancelled' as const }), {}],
  ])('%s', async (_name, build, lage) => {
    await show(build(), lage);
    expect(taste()).toBeNull();
  });

  it('ohne Netz ist die Taste gesperrt und nennt den Grund', async () => {
    await show(geteilterErster(), { online: false });
    expect(taste()).toBeDisabled();
    expect(screen.getByTestId('cross-tie')).toHaveTextContent('Entscheiden geht nur mit Netz.');
  });

  it('der Helfer sieht das Ergebnis ohne Taste zum Zurücknehmen', async () => {
    const repo = new MemoryRepo(geteilterErster());
    await repo.service().decide(repo.tournament.id, {
      groupId: '', teamIds: [H.mitte, H.nord], order: [H.mitte, H.nord], kind: 'shootout', shootout: { winner: 4, loser: 3 },
    });
    await show(repo.tournament, { canDecide: false });
    expect(screen.getByTestId('tie-decided-info')).toHaveTextContent('Strafstoßschießen 4:3 für SG Mitte');
    expect(screen.queryByTestId('tie-accept-withdraw')).toBeNull();
  });
});
