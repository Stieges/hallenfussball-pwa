/**
 * Dialog „Weiterkommen festlegen“ (hf-pt8f, PR 4). Erwartungen aus @TM-231, @TM-081, @TM-233, @TM-235, @TM-236, @TM-237,
 * @TM-239, @TM-240, @TM-241, @TM-083, @TM-114, @ET-006. Echte Texte; Speicher und Rechte nachgestellt.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';

const env = vi.hoisted(() => ({
  setAdvancement: vi.fn(),
  rights: new Set<string>(['manageLifecycle', 'leadMatches']),
  online: true,
}));
vi.mock('../../../core/contexts/RepositoryContext', () => ({
  useRepositories: () => ({ tournamentRepository: { setAdvancement: env.setAdvancement } }),
}));
vi.mock('../../auth/hooks/useCan', () => ({
  useCanState: (permission: string) => ({ allowed: env.rights.has(permission), isLoading: false }),
  useCan: (permission: string) => env.rights.has(permission),
}));
vi.mock('../../../hooks/useOnlineStatus', () => ({ useIsOnline: () => env.online }));

import { initRealDeI18n } from '../../../test/realDeI18n';
import { RetryLaterError } from '../../../core/errors';
import type { Tournament } from '../../../types/tournament';
import { ADV } from '../../../test/advancementKit';
import { bothAbsentAt, bothAbsentTournament, patchMatch } from '../../../test/advancementUiKit';
import { AdvancementProvider } from '../AdvancementProvider';

beforeAll(async () => { await initRealDeI18n(); });
beforeEach(() => {
  env.setAdvancement.mockReset().mockResolvedValue({ status: 'ok', alreadyApplied: false });
  env.rights = new Set(['manageLifecycle', 'leadMatches']);
  env.online = true;
});

function Address() {
  return <output data-testid="address">{useLocation().search}</output>;
}

function mount(tournament: Tournament = bothAbsentTournament(), matchId: string = ADV.hf1, reload: () => Promise<void> = vi.fn(async () => undefined)) {
  const view = (t: Tournament) => (
    <MemoryRouter initialEntries={[`/tournament/T-adv/schedule?weiterkommen=${matchId}`]}>
      <AdvancementProvider tournament={t} reload={reload}><Address /></AdvancementProvider>
    </MemoryRouter>
  );
  const rendered = render(view(tournament));
  return { reload, update: (t: Tournament) => rendered.rerender(view(t)) };
}

const confirm = () => screen.getByTestId<HTMLButtonElement>('advancement-confirm');
const type = (text: string) => fireEvent.change(screen.getByTestId('advancement-reason'), { target: { value: text } });
const pick = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const send = async () => { await act(async () => { fireEvent.click(confirm()); }); };

describe('@TM-231 Weiterkommen festlegen', () => {
  it('Team und Grund → gespeichert, frisch gelesen, erst dann geschlossen', async () => {
    let done: () => void = () => undefined;
    const reload = vi.fn((): Promise<void> => new Promise<void>((resolve) => { done = resolve; }));
    mount(bothAbsentTournament(), ADV.hf1, reload);
    expect(screen.getByRole('heading').textContent).toBe('Halbfinale 1: Weiterkommen festlegen');
    expect(confirm().disabled).toBe(true);
    pick('DJK Berg');
    expect(screen.getByTestId('advancement-outcome').textContent).toBe('DJK Berg steht im Finale, FC Nord im Spiel um Platz 3.');
    type('  Los ');
    await send();
    expect(env.setAdvancement).toHaveBeenCalledExactlyOnceWith('T-adv', { matchId: ADV.hf1, choice: { teamId: ADV.berg }, reason: 'Los' });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('address').textContent).toContain('weiterkommen'); // noch nicht neu gelesen: offen und gesperrt
    expect(confirm().disabled).toBe(true);
    await act(async () => { done(); });
    expect(screen.getByTestId('address').textContent).toBe('');
  });

  it('Doppeltipp sendet einmal', async () => {
    mount();
    pick('DJK Berg');
    type('Los');
    await act(async () => { fireEvent.click(confirm()); fireEvent.click(confirm()); });
    expect(env.setAdvancement).toHaveBeenCalledTimes(1);
  });

  it.each([['leer', ''], ['nur Zeilenumbruch', '\n \n']])('@TM-081: Grund %s → „Festlegen“ gesperrt, kein Aufruf', async (_name, reason) => {
    mount();
    pick('DJK Berg');
    type(reason);
    expect(confirm().disabled).toBe(true);
    await send();
    expect(env.setAdvancement).not.toHaveBeenCalled();
  });

  it('@TM-114: das Feld weist auf Spielernamen hin', () => {
    mount();
    expect(screen.getByText('Bitte keine Spielernamen eintragen.')).toBeTruthy();
  });

  it('@TM-240: „Später festlegen“ schließt ohne Aufruf', async () => {
    mount();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Später festlegen' })); });
    expect(screen.getByTestId('address').textContent).toBe('');
    expect(env.setAdvancement).not.toHaveBeenCalled();
  });
});

const decided = () => bothAbsentTournament({ advanceTeamId: ADV.berg });
const logged: Tournament['decisionLog'] = [{
  id: 1, kind: 'set_advancement', matchId: ADV.hf1, detail: { teamId: ADV.berg, shared: false }, reason: 'Los', actorName: 'Olli', at: '2026-12-18T14:05:00',
}];

describe('@TM-233 Ändern', () => {
  it('@TM-239: Überschrift „ändern“, bisherige Wahl mit Person, Zeit und Grund, Feld leer', () => {
    mount({ ...decided(), decisionLog: logged });
    expect(screen.getByRole('heading').textContent).toBe('Halbfinale 1: Weiterkommen ändern');
    expect(screen.getByTestId('advancement-previous').textContent).toBe('Bisher: DJK Berg · Olli, 14:05 Uhr · Los');
    expect((screen.getByTestId<HTMLTextAreaElement>('advancement-reason')).value).toBe('');
    expect(screen.getByRole('button', { name: 'Abbrechen' })).toBeTruthy();
  });

  it('die gezeigte Wahl geht als erwartete Wahl mit', async () => {
    mount(decided());
    pick('FC Nord');
    type('Verwechslung');
    await send();
    expect(env.setAdvancement).toHaveBeenCalledWith('T-adv', { matchId: ADV.hf1, choice: { teamId: ADV.nord }, reason: 'Verwechslung', expected: { teamId: ADV.berg } });
  });

  it('Finale angepfiffen → nur lesen, mit dem Finale als Grund', () => {
    mount(patchMatch(decided(), ADV.finale, { matchStatus: 'running' }));
    expect(screen.getByText('Das Finale läuft schon oder ist gespielt. Die Festlegung lässt sich nicht mehr ändern.')).toBeTruthy();
    expect(screen.queryByTestId('advancement-confirm')).toBeNull();
    expect(screen.queryByTestId('advancement-reason')).toBeNull();
    expect(screen.getByRole('button', { name: 'Schließen' })).toBeTruthy();
  });
});

describe('@TM-236 zwei Personen legen gleichzeitig fest', () => {
  it('der inzwischen nachgeladene Stand ersetzt die erwartete Wahl nicht still', async () => {
    const view = mount();
    pick('DJK Berg');
    type('Los');
    view.update(bothAbsentTournament({ advanceTeamId: ADV.nord })); // Marias Wahl kommt an, während der Dialog offen ist
    await send();
    expect(env.setAdvancement.mock.calls[0]?.[1]).not.toHaveProperty('expected');
  });

  it('Ablehnung nennt die neue Wahl; erst ein zweiter, bewusster Versuch ändert sie', async () => {
    env.setAdvancement.mockResolvedValueOnce({ status: 'rejected', code: 'DECIDED_ELSEWHERE', teamId: ADV.nord, shared: false });
    const { reload } = mount();
    pick('DJK Berg');
    type('Los');
    await send();
    expect(screen.getByTestId('advancement-message').textContent).toBe('Inzwischen wurde FC Nord festgelegt.');
    expect(reload).toHaveBeenCalledTimes(1);
    expect((screen.getByTestId<HTMLTextAreaElement>('advancement-reason')).value).toBe('');
    expect(confirm().disabled).toBe(true);
    pick('DJK Berg');
    type('neu gelost');
    await send();
    expect(env.setAdvancement.mock.calls[1]?.[1]).toMatchObject({ choice: { teamId: ADV.berg }, expected: { teamId: ADV.nord } });
  });
});

describe('@TM-235 ohne Netz', () => {
  it('mit Konto: Taste gesperrt mit Satz; mit Netz wieder frei', () => {
    env.online = false;
    const view = mount();
    pick('DJK Berg');
    type('Los');
    expect(confirm().disabled).toBe(true);
    expect(screen.getByText('Dafür brauchst du Netz.')).toBeTruthy();
    env.online = true;
    view.update(bothAbsentTournament());
    expect(confirm().disabled).toBe(false);
    expect(screen.queryByText('Dafür brauchst du Netz.')).toBeNull();
  });
});

describe('Ablehnungen und Fehler', () => {
  async function reject(result: unknown) {
    if (result instanceof Error) { env.setAdvancement.mockRejectedValueOnce(result); } else { env.setAdvancement.mockResolvedValueOnce(result); }
    mount();
    pick('DJK Berg');
    type('Los');
    await send();
  }

  it('@TM-237: entferntes Team → Meldung mit dem Weg zu „Teams“', async () => {
    await reject({ status: 'rejected', code: 'TEAM_REMOVED', teamId: ADV.berg });
    expect(screen.getByTestId('advancement-message').textContent).toContain('DJK Berg ist entfernt. Stelle DJK Berg zuerst unter „Teams“ wieder her.');
    expect(screen.getByTestId('advancement-teams').getAttribute('href')).toBe('/tournament/T-adv/teams');
  });

  it('Folgespiel inzwischen begonnen → nur noch lesen', async () => {
    await reject({ status: 'rejected', code: 'FOLLOW_UP_STARTED', matchId: ADV.finale });
    expect(screen.getByTestId('advancement-message').textContent).toContain('Das Finale läuft schon');
    expect(screen.queryByTestId('advancement-confirm')).toBeNull();
  });

  it.each([
    [{ status: 'forbidden' }, 'Das darf nur die Turnierleitung.'],
    [{ status: 'rejected', code: 'NOT_APPLICABLE' }, 'Das Spiel hat sich geändert. Bitte prüfe es im Spielplan.'],
    [{ status: 'rejected', code: 'TOURNAMENT_FINISHED' }, 'Das Turnier ist abgeschlossen.'],
  ])('%o → Meldung, nur noch „Schließen“', async (result, text) => {
    await reject(result);
    expect(screen.getByTestId('advancement-message').textContent).toBe(text);
    expect(screen.queryByTestId('advancement-confirm')).toBeNull();
    expect(screen.getByRole('button', { name: 'Schließen' })).toBeTruthy();
  });

  it('Speichern scheitert → Meldung, Eingaben bleiben, erneuter Versuch möglich', async () => {
    await reject(new RetryLaterError('setAdvancement', '40P01'));
    expect(screen.getByTestId('advancement-message').textContent).toBe('Das hat nicht geklappt. Bitte versuche es noch einmal.');
    expect((screen.getByTestId<HTMLTextAreaElement>('advancement-reason')).value).toBe('Los');
    expect(confirm().disabled).toBe(false);
  });
});

describe('@ET-006 „Platz teilen“ nur in Platzierungsspielen', () => {
  it('Finale: nur eine Reihenfolge', () => {
    mount(bothAbsentAt(ADV.finale), ADV.finale);
    expect(screen.getByRole('heading').textContent).toBe('Finale: Plätze festlegen');
    expect(screen.getByText('Wer steht auf Platz 1?')).toBeTruthy();
    expect(screen.queryByTestId('advancement-choice-shared')).toBeNull();
  });

  it('Spiel um Platz 3: teilen oder Reihenfolge, auch umgewählt', async () => {
    mount(bothAbsentAt(ADV.platz3), ADV.platz3);
    pick('Platz 3 teilen');
    expect(screen.getByTestId('advancement-outcome').textContent).toBe('Beide Teams stehen auf Platz 3.');
    pick('SG Mitte');
    expect(screen.getByTestId('advancement-outcome').textContent).toBe('SG Mitte wird 3., FC Nord 4.');
    pick('Platz 3 teilen');
    type('beide Teams abgereist');
    await send();
    expect(env.setAdvancement).toHaveBeenCalledWith('T-adv', { matchId: ADV.platz3, choice: { shared: true }, reason: 'beide Teams abgereist' });
  });
});

describe('@TM-083 Recht und Adresse', () => {
  it('ohne „manageLifecycle“ (nur Spielleitung) öffnet die Adresse nichts und verliert den Parameter', async () => {
    env.rights = new Set(['leadMatches']);
    mount();
    await waitFor(() => { expect(screen.getByTestId('address').textContent).toBe(''); });
    expect(screen.queryByTestId('advancement-dialog')).toBeNull();
  });

  it('unbekanntes oder nicht passendes Spiel → Parameter still entfernt', async () => {
    mount(bothAbsentTournament(), ADV.finale);
    await waitFor(() => { expect(screen.getByTestId('address').textContent).toBe(''); });
    expect(screen.queryByTestId('advancement-dialog')).toBeNull();
  });
});
