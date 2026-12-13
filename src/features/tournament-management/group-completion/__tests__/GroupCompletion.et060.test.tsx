/**
 * @ET-060 (Record Endstand und Torschützen) – Nach dem eingetragenen Strafstoßschießen zeigt Ollis Tabelle sofort die Entscheidung.
 * Ebene [App]: echte Anbieter und `TabellenTab`, Lage des Gegeben: privates Turnier „Jeder gegen jeden“ (Nikolaus-Baukasten `nikolaus`,
 * Platz 1 auszuspielen: zwei Teams nach allen Kriterien gleich, Tabelle zeigt „Gleichstand – Entscheidung nötig“ mit der Taste
 * „Gleichstand entscheiden“), Repository-Attrappe und ein Nachladen (`onChanged`), das der Test steuert. Die Teams des Baukastens heißen
 * TSV Petting und DJK Otting (das Gherkin nennt TSV Waging rot und DJK Kammer); eingetragen wird 4:3 für DJK Otting.
 * Dann 1 „der Sieger steht vor dem anderen, sobald sich der Dialog schließt“,
 * Dann 2 „Gleichstand – Entscheidung nötig“ und die Taste erscheinen dazwischen nicht wieder,
 * Dann 3 „auch wenn Antwort des Servers oder Nachladen einige Sekunden dauern“.
 * Gegenrichtung (nicht im Szenario, aber Pflicht): lehnt der Server ab, zeigt die Tabelle keine Entscheidung.
 * Zusatz: Tabellen-Weg und Pflichtform (Hallencup) stehen in den Nachbardateien.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { Tournament } from '../../../../types/tournament';

const hoisted = vi.hoisted(() => ({ repository: { current: undefined as object | undefined } }));
vi.mock('../../../../core/contexts/RepositoryContext', () => ({
  useRepositories: () => ({ tournamentRepository: hoisted.repository.current }),
}));
vi.mock('../../../auth/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('../../../../hooks/useOnlineStatus', () => ({ useIsOnline: () => true }));
vi.mock('../../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
vi.unmock('i18next');
vi.unmock('react-i18next');

import { generateFullSchedule } from '../../../../core/generators';
import { calculateStandings, calculateStandingsPerGroup } from '../../../../utils/calculations';
import type { CompleteGroupRequest, CompleteGroupResult } from '../../../../core/repositories/groupCompletionCloud';
import { completion, NK } from '../../../../core/standings/__tests__/groupCompletionKit';
import { MemoryRepo, nikolaus, shootout } from '../../../../core/standings/__tests__/decisionTestKit';
import { rankingTitle } from '../../__tests__/openPlacementTestHelpers';
import { i18nWrapper } from '../../standings/__tests__/tieTestKit';
import { TabellenTab } from '../../TabellenTab';
import { StandingTieProvider } from '../../standings/StandingTieProvider';
import { GroupCompletionProvider } from '../GroupCompletionProvider';

/** Ein Versprechen, das der Test von außen einlöst (Antwort des Servers bzw. Ende des Nachladens). */
function offen<T = void>(): { promise: Promise<T>; erfuellen: (wert: T) => void } {
  let erfuellen: (wert: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => { erfuellen = resolve; });
  return { promise, erfuellen };
}

const gleichstand = (): Tournament => ({ ...nikolaus([1]), version: 1 }); // Petting und Otting gleich auf Platz 3, Wahl „Platz teilen“ erlaubt

/** Der Stand nach der Annahme durch den Server: Entscheidung 4:3 für DJK Otting (wie der Dienst sie schreibt), Gruppe abgeschlossen. */
let angenommen: Tournament;
beforeAll(async () => {
  const repo = new MemoryRepo(gleichstand());
  await repo.service(['e-olli']).decide(repo.tournament.id, shootout('D', 'P', 4, 3));
  angenommen = { ...repo.tournament, groupCompletions: [completion('', [NK.kammer, NK.waging1, NK.otting, NK.petting, NK.fridolfing, NK.waging2])] };
});
const entschieden = (): Tournament => angenommen;

async function zeige(nachladen: () => Promise<void>, antwort: () => Promise<CompleteGroupResult>) {
  const repo = { completeGroup: vi.fn((_id: string, _request: CompleteGroupRequest) => antwort()) };
  hoisted.repository.current = repo;
  const Wrapper = await i18nWrapper('de');
  const baum = (t: Tournament) => (
    <Wrapper>
      <MemoryRouter>
        <StandingTieProvider tournamentId={t.id} onChanged={nachladen}>
          <GroupCompletionProvider tournament={t}>
            <TabellenTab tournament={t} schedule={generateFullSchedule(t)} currentStandings={calculateStandingsPerGroup(t)} overallStandings={calculateStandings(t.teams, t.matches, t)} />
          </GroupCompletionProvider>
        </StandingTieProvider>
      </MemoryRouter>
    </Wrapper>
  );
  const ansicht = render(baum(gleichstand()));
  /** Das Nachladen bringt den Stand an: derselbe Baum mit dem neuen Turnier. */
  const stand = (t: Tournament): void => { act(() => { ansicht.rerender(baum(t)); }); };
  return { repo, stand };
}

/** Olli öffnet „Gleichstand entscheiden“ und trägt 3:4 ein (SV Süd : TSV West); gespeichert wird erst mit `speichern`. */
const eintragen = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: rankingTitle('de') }));
  await userEvent.click(screen.getByTestId('group-close-button-all')); // „Gleichstand entscheiden“
  await screen.findByTestId('tie-decision-dialog');
  await userEvent.click(screen.getByTestId('tie-pick-shootout'));
  await userEvent.type(screen.getByLabelText(/DJK Otting/), '4');
  await userEvent.type(screen.getByLabelText(/TSV Petting/), '3');
};
const speichern = async (): Promise<void> => { await userEvent.click(screen.getByTestId('group-close-confirm')); };

const dialogOffen = (): boolean => document.querySelector('[role="dialog"]') !== null;
/** Der Gleichstands-Zustand aus dem Gegeben: der Text „Gleichstand – Entscheidung nötig“ oder die Taste „Gleichstand entscheiden“. */
const gleichstandSichtbar = (): boolean =>
  (document.body.textContent ?? '').includes('Gleichstand – Entscheidung nötig') || screen.queryByRole('button', { name: 'Gleichstand entscheiden' }) !== null;
/** Ollis Tabelle: steht DJK Otting vor TSV Petting? */
const ottingVorPetting = (): boolean => {
  const zeilen = Array.from(document.querySelectorAll('tbody tr')).map((z) => z.textContent ?? '');
  const [o, p] = [zeilen.findIndex((z) => z.includes('DJK Otting')), zeilen.findIndex((z) => z.includes('TSV Petting'))];
  return o >= 0 && p >= 0 && o < p;
};

/** Merkt jeden Zustand der Seite, in dem kein Dialog offen ist und trotzdem wieder der Gleichstand dasteht (Dann 2). */
function wacheUeberGleichstand(): { verstoesse: () => number; stop: () => void } {
  let n = 0;
  const pruefe = (): void => { if (!dialogOffen() && gleichstandSichtbar()) { n += 1; } };
  const beobachter = new MutationObserver(pruefe);
  beobachter.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  return { verstoesse: () => n, stop: () => beobachter.disconnect() };
}

afterEach(() => { cleanup(); });

describe('[App] @ET-060 Nach dem Strafstoßschießen zeigt die Tabelle sofort die Entscheidung', () => {
  it('[App] @ET-060 Dann 1: Sobald sich der Dialog schließt, steht der Sieger (DJK Otting, 4:3) vor TSV Petting', async () => {
    const { stand } = await zeige(
      () => new Promise<void>((fertig) => { setTimeout(() => { stand(entschieden()); fertig(); }, 60); }),
      () => Promise.resolve({ status: 'ok', alreadyCompleted: false, changed: [] }),
    );
    expect(ottingVorPetting()).toBe(false); // vorher: Gleichstand
    expect(gleichstandSichtbar()).toBe(true); // Gegeben: „Gleichstand – Entscheidung nötig“ mit der Taste „Gleichstand entscheiden“
    await eintragen();
    await speichern();
    await waitFor(() => { expect(dialogOffen()).toBe(false); });
    expect(ottingVorPetting()).toBe(true);
    expect(gleichstandSichtbar()).toBe(false);
  });

  it('[App] @ET-060 Dann 2: „Gleichstand – Entscheidung nötig“ und die Taste erscheinen dazwischen nicht wieder (Nachladen dauert)', async () => {
    const nachladen = offen();
    const { repo, stand } = await zeige(() => nachladen.promise, () => Promise.resolve({ status: 'ok', alreadyCompleted: false, changed: [] }));
    await eintragen();
    const wacht = wacheUeberGleichstand();
    await speichern();
    await waitFor(() => { expect(repo.completeGroup).toHaveBeenCalledTimes(1); });
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); }); // das Nachladen steht noch aus
    expect(wacht.verstoesse()).toBe(0);
    expect(screen.getByTestId('group-close-confirm')).toHaveAttribute('aria-busy', 'true'); // Zusatz: wartender Dialog mit Kreisel
    expect(dialogOffen() || !gleichstandSichtbar()).toBe(true);
    stand(entschieden());
    await act(async () => { nachladen.erfuellen(); await Promise.resolve(); });
    await waitFor(() => { expect(dialogOffen()).toBe(false); });
    wacht.stop();
    expect(wacht.verstoesse()).toBe(0);
  });

  it('[App] @ET-060 Dann 3: Auch wenn die Antwort des Servers und das Nachladen lange dauern, bleibt der Gleichstand dazwischen weg', async () => {
    const antwort = offen<CompleteGroupResult>();
    const nachladen = offen();
    const { repo, stand } = await zeige(() => nachladen.promise, () => antwort.promise);
    await eintragen();
    const wacht = wacheUeberGleichstand();
    await speichern();
    await waitFor(() => { expect(repo.completeGroup).toHaveBeenCalledTimes(1); });
    await act(async () => { await new Promise((r) => setTimeout(r, 200)); }); // Server antwortet noch nicht
    expect(dialogOffen()).toBe(true);
    await act(async () => { antwort.erfuellen({ status: 'ok', alreadyCompleted: false, changed: [] }); await new Promise((r) => setTimeout(r, 200)); }); // Server fertig, Nachladen läuft noch
    expect(dialogOffen()).toBe(true);
    expect(wacht.verstoesse()).toBe(0);
    stand(entschieden());
    await act(async () => { nachladen.erfuellen(); await Promise.resolve(); });
    await waitFor(() => { expect(dialogOffen()).toBe(false); });
    wacht.stop();
    expect(wacht.verstoesse()).toBe(0);
    expect(ottingVorPetting()).toBe(true);
  });

  it('[App] @ET-060 Gegenbeispiel: Lehnt der Server ab, zeigt die Tabelle keine Entscheidung (kein Sieger vorn, Gleichstand bleibt)', async () => {
    const { repo } = await zeige(() => Promise.resolve(), () => Promise.resolve({ status: 'rejected', code: 'STALE_VERSION' } as CompleteGroupResult));
    await eintragen();
    await speichern();
    await waitFor(() => { expect(repo.completeGroup).toHaveBeenCalledTimes(1); });
    await screen.findByTestId('group-notice-dialog');
    expect(ottingVorPetting()).toBe(false);
    expect(gleichstandSichtbar()).toBe(true);
  });
});
