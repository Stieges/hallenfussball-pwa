/**
 * Dialog „Weiterkommen festlegen“ (hf-pt8f, PR 4). Erwartungen aus @TM-231, @TM-081, @TM-233, @TM-235, @TM-236, @TM-237,
 * @TM-239, @TM-240, @TM-241, @TM-083, @TM-114, @ET-006. Echte Texte; Speicher und Rechte nachgestellt.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';

const env = vi.hoisted(() => ({
  setAdvancement: vi.fn(),
  rights: new Set<string>(['manageLifecycle', 'leadMatches']),
  online: true,
  toast: { showSuccess: vi.fn(), showWarning: vi.fn() },
}));
vi.mock('../../../components/ui/Toast', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useOptionalToast: () => env.toast,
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
import { resolveSlot } from '../../../core/models/matchSlot';
import { RetryLaterError } from '../../../core/errors';
import type { Tournament } from '../../../types/tournament';
import { ADV, resultOfHf1 } from '../../../test/advancementKit';
import { bothAbsentAt, bothAbsentTournament, patchMatch } from '../../../test/advancementUiKit';
import { AdvancementProvider } from '../AdvancementProvider';

beforeAll(async () => { await initRealDeI18n(); });
beforeEach(() => {
  env.setAdvancement.mockReset().mockResolvedValue({ status: 'ok', alreadyApplied: false });
  env.rights = new Set(['manageLifecycle', 'leadMatches']);
  env.online = true;
  env.toast.showSuccess.mockReset();
  env.toast.showWarning.mockReset();
});

function Address() {
  return <output data-testid="address">{useLocation().search}</output>;
}

/** Die Person geht weiter: die Adresse verliert den Link, die Seite darum bleibt. */
function Leave() {
  const navigate = useNavigate();
  return <button type="button" onClick={() => { void navigate('/tournament/T-adv/live'); }}>woanders hin</button>;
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

describe('@TM-234 Wertung zurück und erneut „beide“, ein Folgespiel läuft schon', () => {
  // die frühere Festlegung ist verfallen: kein Team festgelegt, das laufende Spiel behält sein Team
  const imPlatz3 = () => patchMatch(bothAbsentTournament(), ADV.platz3, { slotA: resolveSlot(resultOfHf1('loser'), ADV.nord), matchStatus: 'running' });
  const imFinale = (teamId: typeof ADV.berg) => patchMatch(bothAbsentTournament(), ADV.finale, { slotA: resolveSlot(resultOfHf1('winner'), teamId), matchStatus: 'running' });
  const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

  it('Spiel um Platz 3 läuft mit FC Nord: DJK Berg wählbar, FC Nord nicht und mit Grund; festlegen geht', async () => {
    mount(imPlatz3());
    expect(screen.queryByTestId('advancement-locked')).toBeNull();
    expect(button('FC Nord').disabled).toBe(true);
    const grund = screen.getByText('Nicht möglich: Das Spiel um Platz 3 läuft schon oder ist gespielt.');
    expect(button('FC Nord').getAttribute('aria-describedby')).toBe(grund.id);
    pick('DJK Berg');
    type('Los');
    await send();
    expect(env.setAdvancement).toHaveBeenCalledExactlyOnceWith('T-adv', { matchId: ADV.hf1, choice: { teamId: ADV.berg }, reason: 'Los' });
  });

  it('umgekehrt: Finale läuft mit DJK Berg: nur DJK Berg', () => {
    mount(imFinale(ADV.berg));
    expect(button('FC Nord').disabled).toBe(true);
    expect(button('DJK Berg').disabled).toBe(false);
    expect(screen.getByText('Nicht möglich: Das Finale läuft schon oder ist gespielt.')).toBeTruthy();
  });

  it('die Wahl wird blockiert, während der Dialog offen ist → nicht mehr absendbar', async () => {
    const view = mount();
    pick('FC Nord');
    type('Los');
    view.update(imPlatz3());
    expect(confirm().disabled).toBe(true);
    await send();
    expect(env.setAdvancement).not.toHaveBeenCalled();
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

  const finaleMitBerg = () => patchMatch(bothAbsentTournament(), ADV.finale, { slotA: resolveSlot(resultOfHf1('winner'), ADV.berg), matchStatus: 'running' });

  it('Folgespiel inzwischen begonnen → Meldung mit dem Grund; nach dem Nachladen geht nur noch die passende Wahl', async () => {
    env.setAdvancement.mockResolvedValueOnce({ status: 'rejected', code: 'FOLLOW_UP_STARTED', matchId: ADV.finale });
    let neu: () => void = () => undefined;
    const view = mount(bothAbsentTournament(), ADV.hf1, async () => { neu(); });
    neu = () => { view.update(finaleMitBerg()); };
    pick('FC Nord');
    type('Los');
    await send();
    expect(screen.getByTestId('advancement-message').textContent).toContain('Nicht möglich: Das Finale läuft schon oder ist gespielt.');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'FC Nord' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'DJK Berg' }).disabled).toBe(false);
    expect(confirm().disabled).toBe(true);
  });

  it.each([
    ['NOT_APPLICABLE', 'Das Spiel hat sich geändert. Bitte prüfe es im Spielplan.'],
    ['TOURNAMENT_FINISHED', 'Das Turnier ist abgeschlossen.'],
  ])('%s → die Leitung liest, warum nicht gespeichert wurde; Dialog zu, Adresse bereinigt, auch wenn es nichts mehr festzulegen gibt', async (code, text) => {
    env.setAdvancement.mockResolvedValueOnce({ status: 'rejected', code });
    let neu: () => void = () => undefined;
    const view = mount(bothAbsentTournament(), ADV.hf1, async () => { neu(); });
    // das zweite Gerät hat die Wertung zurückgenommen: nach dem Nachladen kennt der Dialog das Spiel nicht mehr
    neu = () => { view.update(bothAbsentTournament({ matchStatus: 'scheduled', forfeitAbsent: undefined, decidedBy: undefined })); };
    pick('DJK Berg');
    type('Los');
    await send();
    expect(env.toast.showWarning).toHaveBeenCalledExactlyOnceWith(text);
    expect(screen.queryByTestId('advancement-dialog')).toBeNull();
    expect(screen.getByTestId('address').textContent).toBe('');
    expect(env.toast.showSuccess).not.toHaveBeenCalled();
  });

  it('dasselbe bei „Spiel hat sich geändert“, wenn das Spiel danach verschwindet', async () => {
    env.setAdvancement.mockResolvedValueOnce({ status: 'rejected', code: 'TEAM_NOT_IN_MATCH' });
    let neu: () => void = () => undefined;
    const view = mount(bothAbsentTournament(), ADV.hf1, async () => { neu(); });
    neu = () => { view.update(bothAbsentTournament({ matchStatus: 'scheduled', forfeitAbsent: undefined, decidedBy: undefined })); };
    pick('DJK Berg');
    type('Los');
    await send();
    await waitFor(() => { expect(env.toast.showWarning).toHaveBeenCalledExactlyOnceWith('Das Spiel hat sich geändert. Bitte prüfe es im Spielplan.'); });
    expect(screen.getByTestId('address').textContent).toBe('');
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

/** Ein Gerät, das Halbfinale 1 noch als nicht gespielt kennt. */
const old = () => patchMatch(bothAbsentTournament(), ADV.hf1, { matchStatus: 'scheduled', scoreA: undefined, scoreB: undefined, decidedBy: undefined, forfeitAbsent: undefined });

describe('@TM-242 Link auf einem Gerät mit altem Stand', () => {
  /** `reload` bringt den frischen Stand: wie in der App kommt er als neues Turnier an. */
  function mountStale(fresh: Tournament, matchId: string = ADV.hf1) {
    const holder: { update?: (t: Tournament) => void } = {};
    // der Effekt läuft schon beim ersten Zeichnen; erst danach steht `update`
    const reload = vi.fn(async () => { await Promise.resolve(); holder.update?.(fresh); });
    const view = mount(old(), matchId, reload);
    holder.update = view.update;
    return { reload };
  }

  it('erst frisch lesen: danach fragt die App „Wer kommt weiter?“, die Adresse bleibt', async () => {
    const { reload } = mountStale(bothAbsentTournament());
    expect(await screen.findByText('Wer kommt weiter?')).toBeTruthy();
    expect(screen.getByTestId('address').textContent).toContain('weiterkommen');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('auch frisch nichts festzulegen: genau ein Lesen, still zu', async () => {
    const { reload } = mountStale(old());
    await waitFor(() => { expect(screen.getByTestId('address').textContent).toBe(''); });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(env.toast.showWarning).not.toHaveBeenCalled();
  });

  it('unbekanntes Spiel: genau ein Lesen, still zu', async () => {
    const { reload } = mountStale(old(), 'gibt-es-nicht');
    await waitFor(() => { expect(screen.getByTestId('address').textContent).toBe(''); });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(env.toast.showWarning).not.toHaveBeenCalled();
  });

  it('das Lesen antwortet nicht: nach der Frist Meldung, dann zu', async () => {
    vi.useFakeTimers();
    try {
      const reload = vi.fn(() => new Promise<void>(() => undefined));
      mount(old(), ADV.hf1, reload);
      await act(async () => { await vi.advanceTimersByTimeAsync(14_999); });
      expect(screen.getByTestId('address').textContent).toContain('weiterkommen');
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(screen.getByTestId('address').textContent).toBe('');
      expect(env.toast.showWarning).toHaveBeenCalledWith('Das hat nicht geklappt. Bitte versuche es noch einmal.');
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('@TM-242 Seite verlassen, während noch gelesen wird', () => {
  const FAILED = 'Das hat nicht geklappt. Bitte versuche es noch einmal.';
  const hanging = () => new Promise<void>(() => undefined);
  const stale = () => (
    <MemoryRouter initialEntries={[`/tournament/T-adv/schedule?weiterkommen=${ADV.hf1}`]}>
      <AdvancementProvider tournament={old()} reload={hanging}><Address /><Leave /></AdvancementProvider>
    </MemoryRouter>
  );

  it.each<[string, (unmount: () => void) => void]>([
    ['die ganze Seite ist weg', (unmount) => { unmount(); }],
    ['nur die Adresse hat gewechselt', () => { fireEvent.click(screen.getByRole('button', { name: 'woanders hin' })); }],
  ])('%s → keine späte Meldung', async (_name, leave) => {
    vi.useFakeTimers();
    try {
      const { unmount } = render(<StrictMode>{stale()}</StrictMode>);
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
      act(() => { leave(unmount); });
      await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
      expect(env.toast.showWarning).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('Gegenbeispiel: wer im Strict Mode bleibt, bekommt nach der Frist die Meldung', async () => {
    vi.useFakeTimers();
    try {
      render(<StrictMode>{stale()}</StrictMode>);
      await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
      expect(env.toast.showWarning).toHaveBeenCalledExactlyOnceWith(FAILED);
    } finally {
      vi.useRealTimers();
    }
  });
});
