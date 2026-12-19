/**
 * Fenster-Regeln (PR-09 Task 9.1), Tests aus dem Gherkin des Records „Ereignisse ändern“
 * (`docs/anforderungen/2026-12-01_arbeitsplatz-ereignisse-aendern.md`): @AE-024, @AE-027, @AE-059,
 * @AE-062, @AE-064. Zeiten mit fester Uhr (`jetzt` wird übergeben, kein Systemdatum).
 */
import { describe, expect, it } from 'vitest';
import { initialState } from '../applyEvent';
import { continueLog } from '../reduceMatch';
import type { EngineEvent, MatchContext, MatchRules } from '../types';
import type { NextCandidate } from '../../models/nextMatch';
import { rueckgaengigOffen, vorigesSpielOffen, wiederherstellenOffen, zuletztErfasst } from '../fenster';
import { ZEIT } from '../zeitfenster';

const s = (sekunden: number): number => sekunden * 1000;
const T0 = 1_790_000_000_000;

describe('@AE-024 Das neueste Ereignis zeigt 45 Sekunden von selbst „Rückgängig“', () => {
  it('@AE-024 nach 45 Sekunden ist Rückgängig noch offen (bis einschließlich 45)', () => {
    expect(rueckgaengigOffen(T0, T0 + s(45))).toBe(true);
  });

  it('@AE-024 nach 46 Sekunden nicht mehr („danach nicht mehr“)', () => {
    expect(rueckgaengigOffen(T0, T0 + s(46))).toBe(false);
  });

  it('@AE-024 frisch erfasst (0 Sekunden) ist Rückgängig offen', () => {
    expect(rueckgaengigOffen(T0, T0)).toBe(true);
  });
});

describe('@AE-062 Jedes Ereignis hat sein eigenes 45-Sekunden-Fenster', () => {
  const foulLinks = T0;
  const foulRechts = T0 + s(10);
  const rueckgaengigLinks = T0 + s(20);

  it.each([['„Rückgängig“'], ['Strg+Z']])(
    '@AE-062 Aktion %s (Regel-Ebene: Taste erst PR-10, beide Zeilen prüfen dieselbe Regel) beim Foul links: das Foul rechts behält sein Rückgängig bis einschließlich 45 Sekunden nach seiner Erfassung',
    () => {
      expect(rueckgaengigOffen(foulRechts, foulRechts + s(45))).toBe(true);
      expect(rueckgaengigOffen(foulRechts, foulRechts + s(46))).toBe(false);
      // Das Fenster des Fouls rechts hängt nicht am Rückgängig des Fouls links (20 s nach dessen Erfassung).
      expect(rueckgaengigOffen(foulRechts, rueckgaengigLinks + s(30))).toBe(true);
      expect(rueckgaengigOffen(foulLinks, rueckgaengigLinks + s(30))).toBe(false);
    },
  );

  it.each([['„Rückgängig“'], ['Strg+Z']])(
    '@AE-062 Aktion %s: Wiederherstellen gilt nur für das eben rückgängig gemachte Ereignis, gemessen ab dem Rückgängig (nicht ab der Erfassung)',
    () => {
      // Foul links wurde 40 s nach seiner Erfassung rückgängig gemacht: sein Wiederherstellen-Fenster läuft ab dann 45 s.
      const rueckgaengigAt = foulLinks + s(40);
      expect(wiederherstellenOffen(rueckgaengigAt, rueckgaengigAt + s(45), { folgespielAngepfiffen: false, abgepfiffen: false })).toBe(true);
      expect(wiederherstellenOffen(rueckgaengigAt, rueckgaengigAt + s(46), { folgespielAngepfiffen: false, abgepfiffen: false })).toBe(false);
    },
  );
});

describe('@AE-027 Jedes „Rückgängig“ bietet bis einschließlich 45 Sekunden „Wiederherstellen“', () => {
  const rueckgaengigAt = T0;
  it.each([
    ['Tor', 10, false, true, 'stellt „Wiederherstellen“ das Tor her'],
    ['Foul', 45, false, true, 'stellt „Wiederherstellen“ das Foul her'],
    ['Karte', 46, false, false, 'bietet der Verlauf „Wiederherstellen“ nicht mehr an'],
    ['Tor', 20, true, false, 'bietet der Verlauf „Wiederherstellen“ nicht mehr an (Folgespiel angepfiffen)'],
  ])('@AE-027 Zeile %s, %i Sekunden, Folgespiel angepfiffen: %s -> %s', (_ereignis, sekunden, folgespielAngepfiffen, erwartet) => {
    expect(wiederherstellenOffen(rueckgaengigAt, rueckgaengigAt + s(sekunden), { folgespielAngepfiffen, abgepfiffen: false })).toBe(erwartet);
  });

  it('@AE-027 das Fenster misst ab dem Rückgängig, nicht ab der Erfassung: ein spät rückgängig gemachtes Ereignis hat volle 45 Sekunden', () => {
    const erfasstAt = T0;
    const spaetRueckgaengig = T0 + s(300);
    expect(wiederherstellenOffen(spaetRueckgaengig, spaetRueckgaengig + s(10), { folgespielAngepfiffen: false, abgepfiffen: false })).toBe(true);
    expect(rueckgaengigOffen(erfasstAt, spaetRueckgaengig + s(10))).toBe(false);
  });

  it('@AE-027 mit dem Abpfiff endet das Wiederherstellen auch innerhalb der 45 Sekunden (Kommentar im Record)', () => {
    expect(wiederherstellenOffen(rueckgaengigAt, rueckgaengigAt + s(10), { folgespielAngepfiffen: false, abgepfiffen: true })).toBe(false);
  });

  it('@AE-027 Rückgängig (45 s ab Erfassung) und Wiederherstellen (45 s ab Rückgängig) sind getrennte Fenster aus ZEIT.rueckgaengigEreignis', () => {
    expect(ZEIT.rueckgaengigEreignis).toBe(s(45));
  });
});

describe('@AE-064 „Neuestes“ heißt zuletzt erfasst, nicht größte Minute', () => {
  const ctx: MatchContext = { matchId: 'm-ae064', teamAId: 'teamA', teamBId: 'teamB' };
  const rules: MatchRules = {
    sections: 1,
    sectionSeconds: 600,
    breakSeconds: 60,
    knockout: false,
    tiebreak: null,
    overtimeSeconds: 300,
    shootersPerTeam: 5,
    suddenDeathAfter: 5,
    penaltySeconds: 120,
  };
  const ereignis = (id: string, type: EngineEvent['type'], at: number, clockMs: number | null, extra: Partial<EngineEvent> = {}): EngineEvent => ({
    id,
    type,
    actor: 'helper',
    at,
    section: 1,
    clockMs,
    payload: {},
    ...extra,
  });

  it('@AE-064 (sinngemäß: Nummer statt Minute geändert) das später erfasste Foul trägt Rückgängig, nicht das geänderte Tor mit der größeren Minute', () => {
    const log = [
      ereignis('start', 'MATCH_START', T0, null, { payload: { rules } }),
      ereignis('tor', 'GOAL', T0 + s(545), 540_000, { teamId: 'teamA' }), // 9. Minute
      ereignis('aendern', 'AMEND', T0 + s(550), null, { targetId: 'tor', payload: { playerNumber: 9 } }), // Nummer geändert
      ereignis('foul', 'FOUL', T0 + s(560), 60_000, { teamId: 'teamB' }), // nachgetragen, 1. Minute
    ];
    const ergebnis = continueLog(initialState(ctx), log, ctx);
    expect(ergebnis.results.map((result) => result.status)).toEqual(['accepted', 'accepted', 'accepted', 'accepted']);
    const erfasst = log
      .filter((event) => event.type === 'GOAL' || event.type === 'FOUL')
      .map((event, reihenfolge) => ({ id: event.id, erfasstAt: event.at, reihenfolge }));
    expect(zuletztErfasst(erfasst)?.id).toBe('foul');
  });

  it('@AE-064 bei gleicher Erfassungszeit entscheidet die Reihenfolge im Log', () => {
    expect(
      zuletztErfasst([
        { id: 'zuerst', erfasstAt: T0, reihenfolge: 0 },
        { id: 'danach', erfasstAt: T0, reihenfolge: 1 },
      ])?.id,
    ).toBe('danach');
  });

  it('@AE-064 ohne Ereignisse gibt es kein neuestes', () => {
    expect(zuletztErfasst([])).toBeNull();
  });
});

describe('@AE-059 Die Frist für Änderungen ohne Grund endet mit dem Abpfiff des nächsten Spiels auf demselben Feld', () => {
  const OFFEN: NextCandidate['slotA'] = { kind: 'pending', source: { kind: 'groupRank', group: 'A', rank: 1 } };
  const UM = (minuten: number): Date => new Date(T0 + minuten * 60_000);
  /** Spiel mit Nummer, Feld, Anstoß (Minuten nach T0) und Status; Runde 1. */
  const spielAm = (matchNumber: number, field: number, minuten: number, matchStatus: NextCandidate['matchStatus']): NextCandidate => ({
    id: `spiel-${matchNumber}`,
    field,
    round: 1,
    slot: undefined,
    matchNumber,
    scheduledTime: UM(minuten),
    matchStatus,
    slotA: OFFEN,
    slotB: OFFEN,
  });
  const spiel6 = spielAm(6, 1, 0, 'finished');

  it.each([
    ['Z1 zwischen dem Abpfiff von Spiel 6 und dem Anpfiff von Spiel 8 auf Feld 1 (Spiel 8 angesetzt)', [spiel6, spielAm(8, 1, 20, 'scheduled')], true],
    ['Z2 Spiel 8 läuft auf Feld 1', [spiel6, spielAm(8, 1, 20, 'running')], true],
    ['Z3 Spiel 8 auf Feld 1 ist abgepfiffen', [spiel6, spielAm(8, 1, 20, 'finished')], false],
    ['Z4 auf Feld 2 läuft Spiel 7, auf Feld 1 noch nichts (Spiel 7 auf Feld 2 zählt nicht)', [spiel6, spielAm(7, 2, 10, 'finished')], true],
    ['Z5 Spiel 6 war das letzte Spiel des Turniers', [spiel6], true],
  ] as Array<[string, NextCandidate[], boolean]>)('@AE-059 Zeile %s -> ohne Grund: %s', (_lage, spiele, ohneGrund) => {
    expect(vorigesSpielOffen(spiel6, spiele, false)).toBe(ohneGrund);
  });

  it('@AE-059 Zeile 1 gegen Zeile 2: nur der Status des nächsten Spiels entscheidet nicht, solange es nicht abgepfiffen ist (angesetzt und laufend gleich)', () => {
    expect(vorigesSpielOffen(spiel6, [spiel6, spielAm(8, 1, 20, 'scheduled')], false)).toBe(vorigesSpielOffen(spiel6, [spiel6, spielAm(8, 1, 20, 'running')], false));
  });

  it('@AE-059 Gegenbeispiel umgeplant: Spiel 9 liegt per Uhrzeit vor Spiel 8 auf Feld 1 – die Frist endet mit dem Abpfiff von Spiel 9, nicht von Spiel 8', () => {
    const spiele = [spiel6, spielAm(8, 1, 40, 'scheduled'), spielAm(9, 1, 20, 'finished')];
    expect(vorigesSpielOffen(spiel6, spiele, false)).toBe(false);
  });

  it('@AE-059 Gegenbeispiel umgeplant, andersherum: Spiel 8 (Nummer) ist abgepfiffen, liegt aber nach Spiel 9 – das nächste ist Spiel 9, die Frist bleibt offen', () => {
    const spiele = [spiel6, spielAm(8, 1, 40, 'finished'), spielAm(9, 1, 20, 'scheduled')];
    expect(vorigesSpielOffen(spiel6, spiele, false)).toBe(true);
  });

  it('@AE-059 Gegenbeispiel ausgefallenes Folgespiel: Spiel 8 ist ausgefallen (nie abgepfiffen), Spiel 10 auf demselben Feld ist abgepfiffen – die Frist ist zu', () => {
    const spiele = [spiel6, spielAm(8, 1, 20, 'skipped'), spielAm(10, 1, 40, 'finished')];
    expect(vorigesSpielOffen(spiel6, spiele, false)).toBe(false);
  });

  it('@AE-059 Gegenbeispiel ausgefallenes Folgespiel: ist nur Spiel 8 ausgefallen und kein weiteres Spiel folgt, gilt die Frist wie beim letzten Spiel bis zum Abschluss', () => {
    expect(vorigesSpielOffen(spiel6, [spiel6, spielAm(8, 1, 20, 'skipped')], false)).toBe(true);
  });

  it('@AE-059 Feld 2 zählt nicht: ein abgepfiffenes Spiel 7 auf Feld 2 beendet die Frist von Spiel 6 auf Feld 1 nicht', () => {
    expect(vorigesSpielOffen(spiel6, [spiel6, spielAm(7, 2, 10, 'finished')], false)).toBe(true);
  });

  it('@AE-059 letztes Spiel des Turniers: bis zum Abschluss, danach nicht mehr', () => {
    expect(vorigesSpielOffen(spiel6, [spiel6], false)).toBe(true);
    expect(vorigesSpielOffen(spiel6, [spiel6], true)).toBe(false);
  });
});
