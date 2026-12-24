/**
 * ManagementTab – Rückfrage vor dem Anpfiff (@SL-290, @SL-291), Ebene [App] mit echter Engine: echter `useCockpitExecution`, echtes
 * `LiveCockpit`, echte MatchEngine + LocalMatchStore. Spiel 9 ist vor Spiel 11 angepfiffen, beide auf Feld 1; Spiel 10 steht auf Feld 2.
 * Die Erwartungen stehen im Gherkin (docs/anforderungen, Spiel leiten); die Fallen 1–5 kommen aus dem Auftrag.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Tournament } from '../../../types/tournament';
import type { GeneratedSchedule } from '../../../core/generators';
import { looseVs, testTeamSlot } from '../../../test/matchSlotFixtures';
import { autoEndEventId, ClockSync, LocalMatchStore, MatchCommandRejectedError, MatchCommands, MatchEngine } from '../../../core/match/client';
import type { MatchContext, MatchRules } from '../../../core/match';
import type { MatchEngineContextValue } from '../../match-engine/matchEngineContextInstance';
import { emptyOutboxStatus } from '../../../core/match/client/outboxTypes';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { DOPPELTIPP_SPERRE_MS } from '../../../components/live-cockpit/model/doppeltippSperre';
import { __setzeCockpitTonFuerTests, COCKPIT_TON_SCHLUESSEL } from '../../../components/live-cockpit/hooks/useCockpitTon';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

const toast = vi.hoisted(() => ({ showWarning: vi.fn(), showError: vi.fn(), showSuccess: vi.fn(), showInfo: vi.fn() }));
vi.mock('../../../components/ui/Toast/ToastContext', () => ({ useToast: () => toast }));
const engineCtx = vi.hoisted(() => ({ current: null as MatchEngineContextValue | null }));
vi.mock('../../match-engine/useMatchEngineContext', () => ({ useMatchEngineContextOptional: () => engineCtx.current }));
vi.mock('../../../core/contexts/RepositoryContext', () => ({
  useRepositories: () => ({ liveMatchRepository: null, isRealtimeEnabled: false, supabaseLiveMatchRepo: null }),
}));
vi.mock('../../../hooks/useActorRole', () => ({ useActorRole: () => 'leitung' }));
const ton = vi.hoisted(() => ({ play: vi.fn(), halleSchweigt: false }));
vi.mock('../../hallenton/cockpitTon', async (importOriginal) => ({ ...(await importOriginal<object>()), cockpitTonSchweigtJetzt: () => ton.halleSchweigt }));
vi.mock('../../../hooks/useMatchSound', () => ({
  useMatchSound: () => ({ play: ton.play, stop: vi.fn(), testPlay: vi.fn(), activate: vi.fn(), isPlaying: false, isLoading: false, isReady: true, isActivated: true, error: null }),
}));
vi.mock('../../../hooks/useSyncStatus', () => ({
  useSyncStatus: () => ({ status: 'synced', isSyncing: false, pendingChanges: 0, failedChanges: 0, failedMutations: [], syncTournament: vi.fn(), retryFailedMutation: vi.fn(), discardFailedMutation: vi.fn(), isCloudSyncAvailable: false }),
}));
vi.mock('../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));
vi.mock('../../auth/hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: true, user: { id: 'user-1' } }) }));
vi.mock('../../auth/hooks/useTournamentMembers', () => ({
  useTournamentMembers: () => ({
    myMembership: { id: 'membership-1', userId: 'user-1', tournamentId: 'tournament-1', role: 'owner', teamIds: [], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' },
    members: [], isLoading: false, error: null, checkCanEditMatch: () => true, canEditResults: () => true,
  }),
}));
// Steuerrecht dieses Geräts: nur für „ein anderes Gerät steuert das Feld“ abschaltbar, sonst die echte Feldsteuerung
const steuer = vi.hoisted(() => ({ weg: false }));
vi.mock('../hooks/useCockpitFieldControl', async (importOriginal) => {
  const echt = await importOriginal<typeof import('../hooks/useCockpitFieldControl')>();
  return { ...echt, useCockpitFieldControl: (...args: Parameters<typeof echt.useCockpitFieldControl>) => {
    const r = echt.useCockpitFieldControl(...args);
    return steuer.weg ? { ...r, kannSteuern: false } : r;
  } };
});

import { ManagementTab } from '../ManagementTab';
import { RouterWrapper } from './routerWrapper';

const HOME = { id: 'teama', name: 'FC Alpha' };
const AWAY = { id: 'teamb', name: 'SV Beta' };
const EMPTY_OUTBOX = emptyOutboxStatus();
const START = 1_790_000_000_000;
let jetzt = START;

const RULES: MatchRules = {
  sections: 1, sectionSeconds: 600, breakSeconds: 0, knockout: false, tiebreak: null,
  overtimeSeconds: 300, shootersPerTeam: 5, suddenDeathAfter: 6, penaltySeconds: 120,
};

const SPIELE = [
  { id: 'engine-8', nr: 8, feld: 1 }, { id: 'engine-9', nr: 9, feld: 1 }, { id: 'engine-10', nr: 10, feld: 2 }, { id: 'engine-11', nr: 11, feld: 1 },
];
const tournament = {
  id: 'tournament-1', title: 'Hallencup Süd', numberOfFields: 2, teams: [HOME, AWAY], groupPhaseGameDuration: 10,
  matches: SPIELE.map((s) => ({ id: s.id, ...looseVs(HOME.id, AWAY.id), round: 1, field: s.feld, matchNumber: s.nr })),
} as unknown as Tournament;
const schedule = {
  tournament: { id: 'tournament-1', title: 'Hallencup Süd' }, teams: [HOME, AWAY], phases: [],
  allMatches: SPIELE.map((s) => ({
    id: s.id, matchNumber: s.nr, time: '10:00', field: s.feld, slot: s.nr, homeTeam: HOME.name, awayTeam: AWAY.name,
    originalTeamA: HOME.id, originalTeamB: AWAY.id, slotA: testTeamSlot(HOME.id), slotB: testTeamSlot(AWAY.id),
    phase: 'groupStage', label: 'Gruppenphase', duration: 10,
  })),
} as unknown as GeneratedSchedule;

const ctxVon = (id: string): MatchContext => ({ matchId: id, teamAId: HOME.id, teamBId: AWAY.id });
let konto = 0;
let commands: MatchCommands;

async function baueEngine(): Promise<MatchEngineContextValue> {
  const accountId = `acc-anpfiff-${(konto += 1)}`;
  const store = new LocalMatchStore();
  const clock = new ClockSync(() => Promise.resolve(jetzt), () => jetzt, { get: () => null, set: () => undefined });
  const engine = new MatchEngine({ store, clock, sender: { start: vi.fn().mockResolvedValue(undefined), stop: vi.fn() }, fetchConfirmed: vi.fn(), now: () => jetzt });
  await engine.start(accountId);
  for (const s of SPIELE) { await engine.ensureMatch(s.id, ctxVon(s.id)); }
  return { engine, store, clock, accountId, sender: { kick: vi.fn().mockResolvedValue(undefined), getStatus: () => EMPTY_OUTBOX, subscribe: () => () => undefined } } as unknown as MatchEngineContextValue;
}

/** Zeit vergeht: die Anpfiffe liegen nacheinander, die Doppeltipp-Sperre läuft ab. */
const vergehe = (ms: number): void => { jetzt += ms; };
const zustand = (id: string) => engineCtx.current?.engine.view(id)?.result.state;
const status = (id: string) => zustand(id)?.status;
const anpfeifenEngine = async (id: string, regeln: MatchRules = RULES): Promise<void> => { vergehe(60_000); await commands.start(id, ctxVon(id), 'leitung', regeln); };

beforeEach(async () => {
  vi.clearAllMocks();
  steuer.weg = false;
  jetzt = START;
  ton.halleSchweigt = false;
  vi.mocked(localStorage.getItem).mockReset();
  __setzeCockpitTonFuerTests();
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vi.fn() });
  engineCtx.current = await baueEngine();
  const ctx = engineCtx.current;
  commands = new MatchCommands({ engine: ctx.engine, store: ctx.store, sender: ctx.sender, accountId: ctx.accountId });
  vi.spyOn(Date, 'now').mockImplementation(() => jetzt);
});
afterEach(() => { vi.restoreAllMocks(); });

/** Das Cockpit mit Spiel 11 (Weg „Im Cockpit anpfeifen“), und Toms Tipp auf „Anpfiff“. */
async function tomWillSpiel11(): Promise<ReturnType<typeof render>> {
  const r = render(<ManagementTab tournament={tournament} schedule={schedule} onTournamentUpdate={vi.fn()} onLocalTournamentUpdate={vi.fn()} initialMatchId="engine-11" />, { wrapper: RouterWrapper });
  await tippeAnpfiff();
  return r;
}
async function tippeAnpfiff(): Promise<void> {
  vergehe(60_000);
  const taste = await screen.findByTestId('match-start-button');
  await act(async () => { fireEvent.click(taste); });
}
const tippe = async (testId: string): Promise<void> => { const t = await screen.findByTestId(testId); await act(async () => { fireEvent.click(t); }); };
const rueckfrage = () => screen.queryByTestId('anpfiff-rueckfrage');
/** Antwort, nachdem die Sperre der eben geöffneten Frage abgelaufen ist. */
const antworte = async (testId: string): Promise<void> => { await screen.findByTestId('anpfiff-rueckfrage'); vergehe(DOPPELTIPP_SPERRE_MS + 1); await tippe(testId); };

describe('@SL-290 [App] Rückfrage vor dem Anpfiff: auf Feld 1 ist Spiel 9 noch offen', () => {
  it('@SL-290 die App fragt „Spiel 9 läuft noch auf Feld 1“ mit „Spiel 9 abpfeifen“ und daneben „Trotzdem anpfeifen“; Spiel 11 ist noch nicht angepfiffen', async () => {
    await anpfeifenEngine('engine-9');
    await tomWillSpiel11();
    expect(await screen.findByRole('alertdialog', { name: 'Spiel 9 läuft noch auf Feld 1' })).toBeInTheDocument();
    expect(screen.getByTestId('anpfiff-rueckfrage-abpfeifen')).toHaveTextContent('Spiel 9 abpfeifen');
    expect(screen.getByTestId('anpfiff-rueckfrage-trotzdem')).toHaveTextContent('Trotzdem anpfeifen');
    expect(status('engine-11')).toBe('scheduled');
    expect(screen.queryByText('Spiel angepfiffen')).toBeNull();
  });

  it('@SL-290 Zeile 1: läuft noch, Abpfiff vergessen; „Spiel 9 abpfeifen“: Spiel 9 ist mit seinem Stand beendet, Spiel 11 ist noch nicht angepfiffen und steht zum Anpfiff bereit', async () => {
    await anpfeifenEngine('engine-9');
    await commands.goal('engine-9', ctxVon('engine-9'), 'leitung', HOME.id, false);
    await tomWillSpiel11();
    const start = vi.spyOn(MatchCommands.prototype, 'start');
    await antworte('anpfiff-rueckfrage-abpfeifen');
    await waitFor(() => { expect(status('engine-9')).toBe('finished'); });
    // ein nachgezogener Anpfiff (nach dem Abpfiff) wäre jetzt längst angekommen
    await act(async () => { await new Promise((r) => { setTimeout(r, 200); }); });
    expect(start).not.toHaveBeenCalled();
    expect(zustand('engine-9')?.scores[HOME.id]?.regular).toBe(1);
    expect(zustand('engine-9')?.scores[AWAY.id]?.regular ?? 0).toBe(0);
    expect(status('engine-11')).toBe('scheduled');
    expect(rueckfrage()).toBeNull();
    expect(screen.getByTestId('match-start-button')).toBeInTheDocument();
    // das Cockpit bleibt bei Spiel 11: der nächste Tipp pfeift Spiel 11 an, ohne Rückfrage
    vergehe(DOPPELTIPP_SPERRE_MS + 1);
    await tippeAnpfiff();
    await waitFor(() => { expect(status('engine-11')).toBe('running'); });
    expect(rueckfrage()).toBeNull();
  });

  it('@SL-290 Zeile 2: läuft noch; „Trotzdem anpfeifen“: Spiel 11 läuft, über seiner Karte steht „Spiel 9 ist noch offen – beenden oder prüfen“', async () => {
    await anpfeifenEngine('engine-9');
    await tomWillSpiel11();
    await antworte('anpfiff-rueckfrage-trotzdem');
    await waitFor(() => { expect(status('engine-11')).toBe('running'); });
    expect(status('engine-9')).toBe('running');
    expect(await screen.findByText('Spiel 9 ist noch offen – beenden oder prüfen')).toBeInTheDocument();
    expect(rueckfrage()).toBeNull();
    expect(await screen.findByText('Spiel angepfiffen')).toBeInTheDocument();
  });

  it('@SL-290 Zeile 3: ist pausiert; „Trotzdem anpfeifen“: Spiel 11 läuft, Spiel 9 bleibt unverändert pausiert', async () => {
    await anpfeifenEngine('engine-9');
    vergehe(30_000);
    await commands.pause('engine-9', ctxVon('engine-9'), 'leitung');
    const vorher = JSON.stringify(zustand('engine-9'));
    await tomWillSpiel11();
    await antworte('anpfiff-rueckfrage-trotzdem');
    await waitFor(() => { expect(status('engine-11')).toBe('running'); });
    expect(status('engine-9')).toBe('paused');
    expect(JSON.stringify(zustand('engine-9'))).toBe(vorher);
  });

  it.each([['Abbrechen'], ['Escape']])('@SL-290 Schließen (%s): nichts passiert', async (weg) => {
    await anpfeifenEngine('engine-9');
    await tomWillSpiel11();
    await screen.findByTestId('anpfiff-rueckfrage');
    if (weg === 'Escape') { await act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); }); } else { await antworte('anpfiff-rueckfrage-abbrechen'); }
    expect(rueckfrage()).toBeNull();
    expect(status('engine-9')).toBe('running');
    expect(status('engine-11')).toBe('scheduled');
  });
});

describe('@SL-291 [App] Gegenbeispiel: alle älteren Spiele des Felds sind erledigt', () => {
  it('@SL-291 Spiele vor Spiel 11 beendet, auf Feld 2 läuft Spiel 10: Spiel 11 läuft ohne Rückfrage', async () => {
    await anpfeifenEngine('engine-9');
    await commands.finish('engine-9', ctxVon('engine-9'), 'leitung');
    await anpfeifenEngine('engine-10');
    await tomWillSpiel11();
    await waitFor(() => { expect(status('engine-11')).toBe('running'); });
    expect(rueckfrage()).toBeNull();
    expect(status('engine-10')).toBe('running');
  });

  it('@SL-291 ausgefallene und nie angepfiffene Spiele des Felds fragen nicht nach', async () => {
    await commands.skip('engine-9', ctxVon('engine-9'), 'leitung');
    await tomWillSpiel11();
    await waitFor(() => { expect(status('engine-11')).toBe('running'); });
    expect(rueckfrage()).toBeNull();
  });
});

describe('@SL-290 [App] Fallen', () => {
  const KO: MatchRules = { ...RULES, knockout: true };

  it('@SL-290 K.-o.-Spiel 9 steht unentschieden: kein Ende, Spiel 9 öffnet sich im Cockpit, Spiel 11 bleibt nicht angepfiffen', async () => {
    await anpfeifenEngine('engine-9', KO);
    await tomWillSpiel11();
    await antworte('anpfiff-rueckfrage-abpfeifen');
    expect(status('engine-9')).toBe('running');
    expect(status('engine-11')).toBe('scheduled');
    expect(rueckfrage()).toBeNull();
    await waitFor(() => { expect(screen.getByTestId('match-pause-button')).toBeInTheDocument(); });
    expect(screen.queryByTestId('match-start-button')).toBeNull();
    expect(toast.showInfo).toHaveBeenCalledWith('Spiel 9 lässt sich noch nicht abpfeifen. Es ist jetzt im Cockpit offen.');
  });

  it('@SL-290 Spiel 9 in der Halbzeit: es gibt die Rückfrage; „abpfeifen“ öffnet Spiel 9, statt nichts zu tun', async () => {
    await anpfeifenEngine('engine-9', { ...RULES, sections: 2 });
    vergehe(600_000);
    await commands.endSection('engine-9', ctxVon('engine-9'), 'leitung');
    await tomWillSpiel11();
    await antworte('anpfiff-rueckfrage-abpfeifen');
    expect(status('engine-9')).toBe('section_break');
    expect(status('engine-11')).toBe('scheduled');
    await waitFor(() => { expect(screen.getByTestId('match-wiederanpfiff-button')).toBeInTheDocument(); });
  });

  it('@SL-290 Abpfiff abgelehnt: Meldung wie sonst, Spiel 11 nicht angepfiffen, Spiel 9 unverändert', async () => {
    await anpfeifenEngine('engine-9');
    await tomWillSpiel11();
    vi.spyOn(MatchCommands.prototype, 'finish').mockRejectedValue(new MatchCommandRejectedError('FORBIDDEN_ACTOR'));
    await antworte('anpfiff-rueckfrage-abpfeifen');
    await waitFor(() => { expect(toast.showWarning).toHaveBeenCalledTimes(1); });
    expect(status('engine-9')).toBe('running');
    expect(status('engine-11')).toBe('scheduled');
    expect(rueckfrage()).toBeNull();
  });

  it('@SL-290 ein anderes Gerät übernimmt das Feld, während die Rückfrage offen ist: sie schließt, nichts wird gesendet', async () => {
    await anpfeifenEngine('engine-9');
    const r = await tomWillSpiel11();
    await screen.findByTestId('anpfiff-rueckfrage');
    const finish = vi.spyOn(MatchCommands.prototype, 'finish');
    steuer.weg = true;
    r.rerender(<ManagementTab tournament={{ ...tournament }} schedule={schedule} onTournamentUpdate={vi.fn()} onLocalTournamentUpdate={vi.fn()} />);
    await waitFor(() => { expect(rueckfrage()).toBeNull(); });
    expect(finish).not.toHaveBeenCalled();
    expect(status('engine-11')).toBe('scheduled');
  });

  it('@SL-290 mehrere offene ältere Spiele: genannt wird das zuletzt angepfiffene; danach fragt der nächste Anpfiff nach dem nächsten', async () => {
    await anpfeifenEngine('engine-8');
    await anpfeifenEngine('engine-9');
    await tomWillSpiel11();
    expect(await screen.findByRole('alertdialog', { name: 'Spiel 9 läuft noch auf Feld 1' })).toBeInTheDocument();
    await antworte('anpfiff-rueckfrage-abpfeifen');
    await waitFor(() => { expect(status('engine-9')).toBe('finished'); });
    expect(status('engine-8')).toBe('running');
    vergehe(DOPPELTIPP_SPERRE_MS + 1);
    await tippeAnpfiff();
    expect(await screen.findByRole('alertdialog', { name: 'Spiel 8 läuft noch auf Feld 1' })).toBeInTheDocument();
    expect(status('engine-11')).toBe('scheduled');
  });

  it('@SL-290 Doppeltipp auf „abpfeifen“: genau ein Abpfiff; ein Nachtipp auf „Anpfiff“ binnen einer Sekunde zählt nicht', async () => {
    await anpfeifenEngine('engine-9');
    await tomWillSpiel11();
    const finish = vi.spyOn(MatchCommands.prototype, 'finish');
    const start = vi.spyOn(MatchCommands.prototype, 'start');
    const taste = await screen.findByTestId('anpfiff-rueckfrage-abpfeifen');
    vergehe(DOPPELTIPP_SPERRE_MS + 1);
    await act(async () => { fireEvent.click(taste); fireEvent.click(taste); });
    await waitFor(() => { expect(status('engine-9')).toBe('finished'); });
    await act(async () => { fireEvent.click(screen.getByTestId('match-start-button')); });
    expect(finish).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
    expect(status('engine-11')).toBe('scheduled');
  });

  it('@SL-290 Doppeltipp auf „Trotzdem anpfeifen“: genau ein Anpfiff', async () => {
    await anpfeifenEngine('engine-9');
    await tomWillSpiel11();
    const start = vi.spyOn(MatchCommands.prototype, 'start');
    const taste = await screen.findByTestId('anpfiff-rueckfrage-trotzdem');
    vergehe(DOPPELTIPP_SPERRE_MS + 1);
    await act(async () => { fireEvent.click(taste); fireEvent.click(taste); });
    await waitFor(() => { expect(status('engine-11')).toBe('running'); });
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('@SL-290 Spiel 9 endet auf einem anderen Gerät, während die Rückfrage offen ist: sie schließt, kein zweiter Abpfiff, Spiel 11 steht weiter zum Anpfiff', async () => {
    await anpfeifenEngine('engine-9');
    await tomWillSpiel11();
    await screen.findByTestId('anpfiff-rueckfrage');
    await act(async () => { await commands.finish('engine-9', ctxVon('engine-9'), 'leitung'); });
    await waitFor(() => { expect(rueckfrage()).toBeNull(); });
    expect(status('engine-11')).toBe('scheduled');
    expect(screen.getByTestId('match-start-button')).toBeInTheDocument();
  });
});

describe('@SL-290 [App] Doppeltipp auf „Anpfiff“ (@SL-289): die eben geöffnete Frage nimmt noch keine Taste an', () => {
  const tippeSofort = async (testId: string): Promise<void> => { await screen.findByTestId('anpfiff-rueckfrage'); vergehe(300); await tippe(testId); };

  it.each([['anpfiff-rueckfrage-abpfeifen'], ['anpfiff-rueckfrage-trotzdem'], ['anpfiff-rueckfrage-abbrechen'], ['anpfiff-rueckfrage-scrim']])(
    '@SL-290 %s 300 ms nach dem Öffnen: nichts gesendet, die Frage bleibt offen', async (testId) => {
      await anpfeifenEngine('engine-9');
      await tomWillSpiel11();
      const finish = vi.spyOn(MatchCommands.prototype, 'finish');
      const start = vi.spyOn(MatchCommands.prototype, 'start');
      await tippeSofort(testId);
      expect(rueckfrage()).not.toBeNull();
      expect(finish).not.toHaveBeenCalled();
      expect(start).not.toHaveBeenCalled();
      expect(status('engine-9')).toBe('running');
      expect(status('engine-11')).toBe('scheduled');
    });

  it('@SL-290 nach Ablauf schließt die Abdunkelung wieder', async () => {
    await anpfeifenEngine('engine-9');
    await tomWillSpiel11();
    await antworte('anpfiff-rueckfrage-scrim');
    expect(rueckfrage()).toBeNull();
  });

  it('@SL-290 Escape wirkt sofort', async () => {
    await anpfeifenEngine('engine-9');
    await tomWillSpiel11();
    await screen.findByTestId('anpfiff-rueckfrage');
    await act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); });
    expect(rueckfrage()).toBeNull();
  });

  it('@SL-290 wechselt das genannte Spiel unter dem Finger, nimmt die Taste kurz nichts an', async () => {
    await anpfeifenEngine('engine-8');
    await anpfeifenEngine('engine-9');
    await tomWillSpiel11();
    await screen.findByTestId('anpfiff-rueckfrage');
    vergehe(DOPPELTIPP_SPERRE_MS + 1);
    await act(async () => { await commands.finish('engine-9', ctxVon('engine-9'), 'leitung'); });
    expect(await screen.findByRole('alertdialog', { name: 'Spiel 8 läuft noch auf Feld 1' })).toBeInTheDocument();
    await tippe('anpfiff-rueckfrage-abpfeifen');
    expect(status('engine-8')).toBe('running');
    await antworte('anpfiff-rueckfrage-abpfeifen');
    await waitFor(() => { expect(status('engine-8')).toBe('finished'); });
  });
});

describe('@SL-290 [App] Abpfiff vergessen: die Spielzeit ist abgelaufen', () => {
  const endeVon = (id: string) => engineCtx.current?.engine.view(id)?.log.find((e) => e.type === 'MATCH_END');

  it.each([[1], [2]])('@SL-290 Zeile 1, %i Abschnitt(e), 25 Minuten nach dem Anpfiff: Ende an der Grenze des laufenden Abschnitts, mit dem Stand', async (sections) => {
    await anpfeifenEngine('engine-9', { ...RULES, sections: sections as MatchRules['sections'] });
    const angepfiffen = jetzt;
    await commands.goal('engine-9', ctxVon('engine-9'), 'leitung', HOME.id, false);
    vergehe(25 * 60_000);
    await tomWillSpiel11();
    await antworte('anpfiff-rueckfrage-abpfeifen');
    await waitFor(() => { expect(status('engine-9')).toBe('finished'); });
    expect(endeVon('engine-9')).toMatchObject({
      clockMs: 600_000, at: angepfiffen + 600_000, section: 1,
      id: autoEndEventId({ matchId: 'engine-9', kind: 'MATCH_END', section: 1, limitClockMs: 600_000, reopenCount: 0 }),
    });
    expect(zustand('engine-9')?.scores[HOME.id]?.regular).toBe(1);
    expect(toast.showInfo).toHaveBeenCalledWith('Spiel 9 beendet, 1:0');
    expect(ton.play).not.toHaveBeenCalled();
    expect(navigator.vibrate).not.toHaveBeenCalled();
  });
});

describe('@SL-290 [App] Abgelaufenes K.-o.-Spiel 9 steht unentschieden: es öffnet sich still', () => {
  it.each([[1], [2]])('@SL-290 %i Abschnitt(e): das Ende von selbst trägt sich im Cockpit nach, ohne Ton und Vibration', async (sections) => {
    await anpfeifenEngine('engine-9', { ...RULES, knockout: true, sections: sections as MatchRules['sections'] });
    vergehe(25 * 60_000);
    await tomWillSpiel11();
    await antworte('anpfiff-rueckfrage-abpfeifen');
    await waitFor(() => { expect(status('engine-9')).not.toBe('running'); });
    await act(async () => { await new Promise((r) => { setTimeout(r, 100); }); });
    expect(ton.play).not.toHaveBeenCalled();
    expect(navigator.vibrate).not.toHaveBeenCalled();
  });
});

describe('@SL-290 @HT-033 [App] Ton am leitenden Gerät beim Abpfeifen aus der Frage', () => {
  const pfeifeSpiel9Ab = async (): Promise<void> => {
    await anpfeifenEngine('engine-9');
    await tomWillSpiel11();
    await antworte('anpfiff-rueckfrage-abpfeifen');
    await waitFor(() => { expect(status('engine-9')).toBe('finished'); });
    await act(async () => { await Promise.resolve(); });
  };

  it('@SL-290 Spiel 9 war noch nicht abgelaufen: Ton und Vibration, keine Meldung', async () => {
    await pfeifeSpiel9Ab();
    await waitFor(() => { expect(ton.play).toHaveBeenCalledTimes(1); });
    expect(navigator.vibrate).toHaveBeenCalledTimes(1);
    expect(toast.showInfo).not.toHaveBeenCalled();
  });

  it('@HT-009 Ton und Vibration an diesem Gerät ausgeschaltet: still', async () => {
    // localStorage ist in den Tests nachgestellt: der Gerätewert kommt aus `getItem`
    vi.mocked(localStorage.getItem).mockImplementation((k) => (k === COCKPIT_TON_SCHLUESSEL ? JSON.stringify({ an: false, lautstaerke: 100, vibration: false }) : null));
    await pfeifeSpiel9Ab();
    expect(ton.play).not.toHaveBeenCalled();
    expect(navigator.vibrate).not.toHaveBeenCalled();
  });

  it('@HT-033 dieses Gerät ist der Hallen-Lautsprecher: der Cockpit-Ton schweigt, die Vibration bleibt', async () => {
    ton.halleSchweigt = true;
    await pfeifeSpiel9Ab();
    await waitFor(() => { expect(navigator.vibrate).toHaveBeenCalledTimes(1); });
    expect(ton.play).not.toHaveBeenCalled();
  });

  it('@SL-290 Zeile 2 „Trotzdem anpfeifen“: kein Abpfiff-Ton', async () => {
    await anpfeifenEngine('engine-9');
    await tomWillSpiel11();
    await antworte('anpfiff-rueckfrage-trotzdem');
    await waitFor(() => { expect(status('engine-11')).toBe('running'); });
    expect(ton.play).not.toHaveBeenCalled();
    expect(navigator.vibrate).not.toHaveBeenCalled();
  });
});

describe('@SL-290 [App] Lage und Hinweise', () => {
  it('@SL-290 Anpfiff von Spiel 9 zurückgenommen, die Turnierkopie sagt noch „läuft“: keine Rückfrage', async () => {
    await anpfeifenEngine('engine-9');
    const anpfiff = engineCtx.current?.engine.view('engine-9')?.log.find((e) => e.type === 'MATCH_START');
    await commands.retract('engine-9', ctxVon('engine-9'), 'leitung', anpfiff?.id ?? '');
    expect(status('engine-9')).toBe('scheduled');
    const veraltet = { ...tournament, matches: tournament.matches.map((m) => (m.id === 'engine-9' ? { ...m, matchStatus: 'running' as const } : m)) };
    render(<ManagementTab tournament={veraltet} schedule={schedule} onTournamentUpdate={vi.fn()} onLocalTournamentUpdate={vi.fn()} initialMatchId="engine-11" />, { wrapper: RouterWrapper });
    await tippeAnpfiff();
    expect(rueckfrage()).toBeNull();
    await waitFor(() => { expect(status('engine-11')).toBe('running'); });
  });

  it('@SL-290 Halbzeit: der Hinweis nennt den Grund', async () => {
    await anpfeifenEngine('engine-9', { ...RULES, sections: 2 });
    vergehe(600_000);
    await commands.endSection('engine-9', ctxVon('engine-9'), 'leitung');
    await tomWillSpiel11();
    await antworte('anpfiff-rueckfrage-abpfeifen');
    await waitFor(() => { expect(toast.showInfo).toHaveBeenCalledWith('Spiel 9 ist in der Halbzeit und lässt sich noch nicht abpfeifen. Es ist jetzt im Cockpit offen.'); });
  });

  it('@SL-290 die Frage nennt den Stand auch als Beschreibung des Dialogs', async () => {
    await anpfeifenEngine('engine-9');
    await tomWillSpiel11();
    expect(await screen.findByRole('alertdialog', { name: 'Spiel 9 läuft noch auf Feld 1' })).toHaveAccessibleDescription('Stand: FC Alpha 0:0 SV Beta');
  });
});
