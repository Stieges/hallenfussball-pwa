/**
 * B4 (hf-xos.4) „Entscheidung und Korrektur im K.-o. stimmen“ – Ebene [App]: die Korrektur eines beendeten K.-o.-Spiels über den Weg der
 * Turnierleitung (`useScheduleResultEntry.enterScore`, derselbe Weg wie „Ergebnis korrigieren“ im Spielplan und im Cockpit).
 * Gherkin `2026-10-02_ergebnisse-korrigieren.md`: @EK-015 (zwei Zeilen: Folgespiele laufen / sind beendet), @EK-018, @EK-053.
 * Testwerte aus dem Gherkin, Teams der Testumgebung: Heimteam = „FC Nord“, Auswärtsteam = „SG Mitte“ (Halbfinale 1 endet 2:1 für das Heimteam).
 * Rot gegen die Anforderung → `it.fails` mit Befund-Verweis (nie den Test an den Code anpassen).
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render as renderUi, renderHook, screen } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../../hooks/useActorRole', () => ({ useActorRole: () => 'leitung' }));

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { MatchEngineContext } from '../../../match-engine/matchEngineContextInstance';
import { cacheColumns } from '../../../../core/match/client/cacheColumns';
import { buildValidMatches } from '../../../../hooks/engineMatchModel';
import { createMockMatch } from '../../../../test/factories';
import { resultOf, slots, testUuid, vs } from '../../../../test/matchSlotFixtures';
import { teamSlot } from '../../../../core/models/matchSlot';
import { GAST, HEIM, SV_SUED, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../../../test/scheduleEngineHarness';
import type { Tournament } from '../../../../types/tournament';
import { useScheduleResultEntry } from '../useScheduleResultEntry';
import { ScheduleResultEntryPrompt } from '../../components/ScheduleResultEntryPrompt';

await initRealDeI18n();

/** Eigene Kennungen (die Herkunft „Sieger von …“ braucht UUIDs). */
const HF1 = testUuid(401);
const FINALE_ID = testUuid(402);
const PLATZ_3_ID = testUuid(403);

/** Halbfinale 1 (Heimteam gegen Auswärtsteam), Finale „Sieger Halbfinale 1 gegen SV Süd“, Spiel um Platz 3 „Verlierer Halbfinale 1 gegen SV Süd“. */
function cup(folgespiele: 'scheduled' | 'running' | 'finished' = 'scheduled'): Tournament {
  return scheduleTournament({}, [
    createMockMatch({ id: HF1, matchNumber: 12, group: undefined, phase: 'semifinal', isFinal: true, ...vs(HEIM, GAST), matchStatus: 'scheduled' }),
    createMockMatch({ id: FINALE_ID, matchNumber: 14, group: undefined, phase: 'final', isFinal: true, finalType: 'final', ...slots(resultOf(HF1, 'winner'), teamSlot(SV_SUED)), matchStatus: folgespiele }),
    createMockMatch({ id: PLATZ_3_ID, matchNumber: 13, group: undefined, phase: 'final', isFinal: true, finalType: 'thirdPlace', ...slots(resultOf(HF1, 'loser'), teamSlot(SV_SUED)), matchStatus: folgespiele }),
  ]);
}

function setup(h: ScheduleEngine, tournament: Tournament) {
  const showWarning = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <MatchEngineContext.Provider value={h.value}>{children}</MatchEngineContext.Provider>;
  const hook = renderHook(() => useScheduleResultEntry({ tournament, showWarning, lockFinishedResults: false }), { wrapper });
  const enter = (matchId: string, a: number, b: number) => {
    let done: Promise<boolean> = Promise.resolve(true);
    act(() => { done = hook.result.current.enterScore(matchId, a, b); });
    return done;
  };
  const answer = async (value: string | null) => { await act(async () => { hook.result.current.answerPrompt(value); await settle(); }); };
  return { hook, enter, answer, showWarning };
}

const sentTypes = (h: ScheduleEngine): string[][] => h.api.mock.calls.map(([, events]) => events.map((event) => event.type));
const ctxOf = (tournament: Tournament) => {
  const entry = buildValidMatches(tournament).find((e) => e.externalId === HF1);
  if (!entry) { throw new Error('Halbfinale 1 fehlt'); }
  return entry;
};
const spalten = (h: ScheduleEngine, tournament: Tournament) => {
  const entry = ctxOf(tournament);
  const state = h.engine.view(entry.matchId)?.result.state;
  if (!state) { throw new Error('kein Zustand'); }
  return cacheColumns(state, entry.ctx);
};

/** Ausgangslage: Halbfinale 1 ist mit 2:1 beendet (Direkteintrag der Turnierleitung). */
async function mitZweiEinsBeendet(h: ScheduleEngine, tournament: Tournament) {
  const view = setup(h, tournament);
  const done = view.enter(HF1, 2, 1);
  await act(async () => { await settle(); });
  await done;
  h.api.mockClear();
  return view;
}

describe('B4 Korrektur eines beendeten K.-o.-Spiels', () => {
  let h: ScheduleEngine;

  beforeEach(async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    h = await makeScheduleEngine();
  });
  afterEach(() => {
    h.engine.stop();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // Befund C-KORREKTUR-OHNE-STRAFSTOSS (Ziel: Korrektur-Dialog übernimmt bzw. fragt den Strafstoß mit ab) und Szenario @EK-018 selbst:
  // Der Weg „beendet → Korrektur“ kennt nur die Grundabfrage (`reason`), nie die Abfrage des Strafstoßergebnisses.
  it.fails('@EK-018 [App] Befund C-KORREKTUR-KO-REMIS-OHNE-ENTSCHEIDUNG: Halbfinale 1 ist 2:1 beendet, Turnierregel Strafstoßschießen: Olli ändert auf 2:2 → der Dialog verlangt vor dem Speichern das Ergebnis des Strafstoßschießens', async () => {
    const tournament = cup();
    const { hook, enter, answer } = await mitZweiEinsBeendet(h, tournament);
    const done = enter(HF1, 2, 2);
    await act(async () => { await settle(); });
    expect(hook.result.current.prompt?.kind).toBe('shootout');
    await answer(null);
    await done;
  });

  it.fails('@EK-018 [App] Befund C-KORREKTUR-KO-REMIS-OHNE-ENTSCHEIDUNG: derselbe Dialog bietet stattdessen an, Halbfinale 1 wieder zu öffnen (Taste „Wieder öffnen“ neben der Strafstoß-Abfrage)', () => {
    renderUi(<ScheduleResultEntryPrompt prompt={{ kind: 'shootout', matchNumber: 11, score: '2:2', homeName: 'FC Nord', awayName: 'SG Mitte' }} answerPrompt={vi.fn()} />);
    expect(screen.getByRole('button', { name: /wieder öffnen/i })).toBeInTheDocument();
  });

  it('@EK-018 Gegenbeispiel [App] Korrektur 2:1 auf 3:1 (Sieger bleibt): keine Strafstoß-Abfrage, nur die Grundabfrage', async () => {
    const tournament = cup();
    const { hook, enter, answer } = await mitZweiEinsBeendet(h, tournament);
    const done = enter(HF1, 3, 1);
    await act(async () => { await settle(); });
    expect(hook.result.current.prompt?.kind).toBe('reason');
    await answer(null);
    await done;
  });

  it('@EK-053 [App] Halbfinale 1 endete 1:1 mit 4:3 im Strafstoßschießen, Olli korrigiert mit Grund auf 2:1: beendet mit 2:1, ohne Strafstoßschießen, eine Korrektur gesendet', async () => {
    const tournament = cup();
    const view = setup(h, tournament);
    const eintrag = view.enter(HF1, 1, 1);
    await act(async () => { await settle(); });
    expect(view.hook.result.current.prompt?.kind).toBe('shootout');
    await view.answer('4:3');
    await eintrag;
    expect(spalten(h, tournament)).toMatchObject({ score_a: 1, score_b: 1, penalty_score_a: 4, penalty_score_b: 3, decided_by: 'penalty' });
    h.api.mockClear();

    const korrektur = view.enter(HF1, 2, 1);
    await act(async () => { await settle(); });
    expect(view.hook.result.current.prompt?.kind).toBe('reason');
    await view.answer('input_error');
    await korrektur;
    await settle();

    expect(sentTypes(h)).toEqual([['CORRECTION']]);
    expect(spalten(h, tournament)).toMatchObject({ match_status: 'finished', score_a: 2, score_b: 1, penalty_score_a: null, penalty_score_b: null, decided_by: 'regular' });
  });

  describe.each([
    { stand: 'laufen', status: 'running' as const, hinweis: /bereits laufen/ },
    { stand: 'sind beendet', status: 'finished' as const, hinweis: /gespielt sind/ },
  ])('@EK-015 Finale und Spiel um Platz 3 $stand', ({ status, hinweis }) => {
    // Server-Teil (Paarungen bleiben, Folgen-Hinweis je Spiel, Speichern trotzdem) deckt scripts/ko-weiterrueck-check.sh P-8 ab.
    // Hier der Dialog-Teil: „Dann warnt der Dialog vor dem Speichern, dass SG Mitte statt FC Nord ins Finale … käme und beide Spiele <Hinweis>“.
    // WARTET auf eine Befund-Kennung (Vorschlag C-KORREKTUR-DIALOG-OHNE-FOLGENWARNUNG, Hauptsitzung trägt ein): dann `it.skip` → `it.fails` mit der Kennung im Titel.
    // Rot-Beleg am 17.12. geführt: Der Dialog zeigt nur „bisher 2:1 – neu 2:3“, keine Warnung zu Finale und Spiel um Platz 3.
    it.skip(`@EK-015 [App] Zeile „${status}“: Olli ändert Halbfinale 1 auf 2:3 → der Dialog warnt vor dem Speichern (Auswärtsteam statt Heimteam ins Finale, Heimteam statt Auswärtsteam ins Spiel um Platz 3) und kann trotzdem speichern`, async () => {
      const tournament = cup(status);
      const { hook, enter, answer } = await mitZweiEinsBeendet(h, tournament);
      const done = enter(HF1, 2, 3);
      await act(async () => { await settle(); });
      renderUi(<ScheduleResultEntryPrompt prompt={hook.result.current.prompt} answerPrompt={vi.fn()} />);
      const text = document.body.textContent ?? '';
      expect(text).toMatch(/Auswärtsteam statt Heimteam ins Finale/);
      expect(text).toMatch(/Heimteam statt Auswärtsteam ins Spiel um Platz 3/);
      expect(text).toMatch(hinweis);
      await answer('input_error'); // „trotzdem speichern“
      await done;
      expect(sentTypes(h)).toEqual([['CORRECTION']]);
    });
  });
});
