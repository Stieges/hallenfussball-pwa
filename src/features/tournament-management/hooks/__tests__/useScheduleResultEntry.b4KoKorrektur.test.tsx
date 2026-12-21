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
import { resolveSlot, teamSlot } from '../../../../core/models/matchSlot';
import { completion } from '../../../../core/standings/__tests__/groupCompletionKit';
import { FC_NORD, GAST, HEIM, SPIEL_7, SPIEL_9, SV_SUED, makeScheduleEngine, scheduleTournament, settle, type ScheduleEngine } from '../../../../test/scheduleEngineHarness';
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

  // Befund C-KORREKTUR-KO-REMIS-OHNE-ENTSCHEIDUNG (Entscheidung Daniel 30.11.: die Korrektur verlangt dieselbe Entscheidung wie der Eintrag) und Szenario @EK-018 selbst:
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

  it('@EK-017:teil [App] Gegenbeispiel zur Strafstoß-Abfrage: Korrektur 2:1 auf 3:1 (Sieger bleibt) fragt kein Strafstoßergebnis, nur den Grund (das Besetzungsverhalten des Finales prüft ko-weiterrueck-check.sh P-7)', async () => {
    const tournament = cup();
    const { hook, enter, answer } = await mitZweiEinsBeendet(h, tournament);
    const done = enter(HF1, 3, 1);
    await act(async () => { await settle(); });
    expect(hook.result.current.prompt?.kind).toBe('reason');
    expect(hook.result.current.prompt).not.toHaveProperty('folgen'); // @EK-017: „nennt der Dialog vor dem Speichern keine Folgen“
    await answer(null);
    await done;
  });

  // T3a (Zwischenschutz, strenger als @EK-018, kein Widerspruch): bis das Strafstoßergebnis in der Korrektur kommt, geht ein
  // K.-o.-Remis nicht durch -- nichts gesendet, Hinweis statt Dialog. Der rote @EK-018-Test oben bleibt rot, bis der Dialog das Strafstoßergebnis fragt.
  it('@EK-018 [App] Zwischenschutz: Halbfinale 1 2:1 → 2:2 wird im Gerät abgewiesen, nichts gesendet, Hinweis nennt den Sieger-Zwang', async () => {
    const tournament = cup();
    const { hook, enter, showWarning } = await mitZweiEinsBeendet(h, tournament);
    const done = enter(HF1, 2, 2);
    await act(async () => { await settle(); });
    expect(await done).toBe(false);
    expect(hook.result.current.prompt).toBeNull();
    expect(sentTypes(h)).toEqual([]);
    expect(String(showWarning.mock.calls.at(-1)?.[0])).toMatch(/K\.-o\.-Spiel braucht einen Sieger/);
  });

  it('@EK-018 [App] Zwischenschutz im Dialog (Cockpit, „Ergebnis korrigieren“): der Hinweis kommt über onStale, der Dialog bleibt offen (Stand unverändert 2:1), kein Toast, nichts gesendet', async () => {
    const tournament = cup();
    const { hook, answer, showWarning } = await mitZweiEinsBeendet(h, tournament);
    const onStale = vi.fn();
    let done: Promise<boolean> = Promise.resolve(true);
    act(() => { done = hook.result.current.enterScore(HF1, 2, 2, { a: 2, b: 1 }, onStale); });
    await act(async () => { await settle(); });
    expect(await done).toBe(false);
    await answer(null);
    expect(onStale).toHaveBeenCalledWith({ message: expect.stringMatching(/K\.-o\.-Spiel braucht einen Sieger/), now: { a: 2, b: 1 }, eingabe: { a: 2, b: 2 } });
    expect(showWarning).not.toHaveBeenCalled();
    expect(sentTypes(h)).toEqual([]);
  });

  // @EK-015 / @TM-070: nicht angepfiffene Folgespiele nennt der Dialog nicht (die Marke „neu besetzt“ folgt nach dem Speichern)
  it('@EK-015 @TM-070 [App] Der Sieger kippt (2:1 → 2:3), Finale und Spiel um Platz 3 sind nicht angepfiffen: der Dialog nennt keine Folgen', async () => {
    const tournament = cup('scheduled');
    const { hook, enter, answer } = await mitZweiEinsBeendet(h, tournament);
    const done = enter(HF1, 2, 3);
    await act(async () => { await settle(); });
    expect(hook.result.current.prompt?.kind).toBe('reason');
    expect(hook.result.current.prompt).not.toHaveProperty('folgen');
    await answer('input_error');
    await done;
    expect(sentTypes(h)).toEqual([['CORRECTION']]);
  });

  it('@EK-018 [App] Zwischenschutz: die Sperre gilt nur im K.-o. -- ein Gruppenspiel 2:1 → 2:2 fragt weiter den Grund und wird korrigiert', async () => {
    const view = setup(h, gruppeAAbgeschlossen('scheduled'));
    const eintrag = view.enter(SPIEL_7, 2, 1);
    await act(async () => { await settle(); });
    if (view.hook.result.current.prompt?.kind === 'future') { await view.answer('yes'); }
    await eintrag;
    h.api.mockClear();
    const korrektur = view.enter(SPIEL_7, 2, 2);
    await act(async () => { await settle(); });
    expect(view.hook.result.current.prompt?.kind).toBe('reason');
    await view.answer('input_error');
    await korrektur;
    await settle();
    expect(sentTypes(h)).toEqual([['CORRECTION']]);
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

  // @EK-019, Gegeben: Gruppe A ist abgeschlossen (1. FC Nord, 2. SV Süd), Spiel 7 und 9 sind beendet, Halbfinale 1 hat die Heimseite „FC Nord“
  // (Herkunft „Erster Gruppe A“).
  // Tabelle nach der Korrektur: Spiel 9 SV Süd – FC Nord 0:1, Spiel 7 FC Nord – SV Süd korrigiert auf 0:2 → SV Süd 3 Punkte, Tore 2:1 (Differenz +1);
  // FC Nord 3 Punkte, Tore 1:2 (Differenz −1): SV Süd eindeutig Erster, FC Nord Zweiter. (Vor der Korrektur: Spiel 7 2:1 → FC Nord Erster.)
  // `hf1`: Halbfinale 1 nicht angepfiffen bzw. läuft. Spiel 7 liegt in der Engine (wird im Test mit 2:1 eingetragen).
  const HF_A = testUuid(404);
  const gruppeAAbgeschlossen = (hf1: 'scheduled' | 'running'): Tournament => {
    const quelle = { kind: 'groupRank' as const, group: 'A', rank: 1 };
    const t = scheduleTournament({ [SPIEL_9]: { matchStatus: 'finished', scoreA: 0, scoreB: 1 } }, [
      createMockMatch({ id: HF_A, matchNumber: 15, group: undefined, phase: 'semifinal', isFinal: true, slotA: resolveSlot(quelle, FC_NORD), originA: quelle, slotB: teamSlot(HEIM), matchStatus: hf1 }),
    ]);
    return { ...t, groupCompletions: [completion('A', [FC_NORD, SV_SUED], { openRanks: [] })] };
  };

  /** Wenn: Olli korrigiert Spiel 7 (FC Nord – SV Süd, bisher 2:1) mit „Eingabefehler“ auf 0:2, sodass SV Süd Erster ist. */
  async function spiel7Korrigieren(tournament: Tournament) {
    const view = setup(h, tournament);
    const eintrag = view.enter(SPIEL_7, 2, 1);
    await act(async () => { await settle(); });
    if (view.hook.result.current.prompt?.kind === 'future') { await view.answer('yes'); }
    await eintrag;
    h.api.mockClear();
    const korrektur = view.enter(SPIEL_7, 0, 2);
    await act(async () => { await settle(); });
    await view.answer('input_error');
    await korrektur;
    await settle();
    return view;
  }

  it('@EK-019:teil [App] Wenn: Gruppe A abgeschlossen, Olli korrigiert Spiel 7 mit „Eingabefehler“ so, dass SV Süd Erster ist – genau eine Korrektur, kein Wiederöffnen', async () => {
    await spiel7Korrigieren(gruppeAAbgeschlossen('scheduled'));
    expect(sentTypes(h)).toEqual([['CORRECTION']]);
    // Der Abschluss von Gruppe A liegt am Server; die App sendet kein Wiederöffnen. „Gruppe bleibt abgeschlossen“ und die Neubesetzung belegt group-completion-check.sh RT-9 (@TM-071).
  });

  // Zeile „läuft“, zweites Dann: „Olli sieht einen Folgen-Hinweis“ – gemeint ist der Hinweis zu Halbfinale 1 (Spiel 15), in dem jetzt SV Süd statt FC Nord käme.
  // Die App zeigt nach dem Speichern keinen (B2b, hf-xos.14).
  it.fails('@EK-019:teil [App] Befund C-FOLGEN-HINWEIS-OHNE-OBERFLAECHE: Halbfinale 1 läuft, Korrektur in Gruppe A: Olli sieht einen Folgen-Hinweis zu Halbfinale 1 (SV Süd statt FC Nord)', async () => {
    const { showWarning } = await spiel7Korrigieren(gruppeAAbgeschlossen('running'));
    const meldungen = showWarning.mock.calls.map((call) => String(call[0])).join(' | ');
    expect(meldungen).toMatch(/Spiel 15|Halbfinale 1/);
    expect(meldungen).toMatch(/SV Süd/);
  });

  describe.each([
    { stand: 'laufen', status: 'running' as const, hinweis: /bereits laufen/ },
    { stand: 'sind beendet', status: 'finished' as const, hinweis: /gespielt sind/ },
  ])('@EK-015 Finale und Spiel um Platz 3 $stand', ({ status, hinweis }) => {
    // Server-Teil (Paarungen bleiben, Folgen-Hinweis je Spiel, Speichern trotzdem) deckt scripts/ko-weiterrueck-check.sh P-8 ab.
    // Hier der Dialog-Teil: „Dann warnt der Dialog vor dem Speichern, dass SG Mitte statt FC Nord ins Finale … käme und beide Spiele <Hinweis>“.
    it(`@EK-015 [App] Zeile „${status}“: Olli ändert Halbfinale 1 auf 2:3 → der Dialog warnt vor dem Speichern (Auswärtsteam statt Heimteam ins Finale, Heimteam statt Auswärtsteam ins Spiel um Platz 3) und kann trotzdem speichern`, async () => {
      const tournament = cup(status);
      const { hook, enter, answer } = await mitZweiEinsBeendet(h, tournament);
      const done = enter(HF1, 2, 3);
      await act(async () => { await settle(); });
      renderUi(<ScheduleResultEntryPrompt prompt={hook.result.current.prompt} answerPrompt={vi.fn()} />);
      const text = document.body.textContent ?? '';
      // Inhalt statt fester Satzstellung: beide Teams, beide Folgespiele und der Stand der Folgespiele kommen vor
      expect(text).toMatch(/Heimteam/);
      expect(text).toMatch(/Auswärtsteam/);
      expect(text).toMatch(/Finale/);
      expect(text).toMatch(/Platz 3/);
      expect(text).toMatch(hinweis);
      await answer('input_error'); // „trotzdem speichern“
      await done;
      expect(sentTypes(h)).toEqual([['CORRECTION']]);
    });
  });
});
