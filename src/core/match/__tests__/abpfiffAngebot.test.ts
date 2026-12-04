/**
 * @AP-015 „Nach dem Beenden lässt sich das Spiel bis einschließlich 30 Sekunden rückgängig machen, längstens
 * bis zum Anpfiff des nächsten Spiels“ (PR-09 Task 9.5, Regel rein). Alle zehn Beispielzeilen aus dem Gherkin
 * (`docs/anforderungen/2026-11-30_arbeitsplatz-laufendes-spiel.md`) als Testzeile, dazu die Property
 * „angeboten ⇒ `applyEvent(REOPEN)` angenommen“ für Turnierleitung und Helfer.
 *
 * Offen (Befund, F-02): Für ein Helfer-Gerät mit Steuerrecht nach einem Abpfiff von Hand verlangt das Gherkin
 * „angeboten“, Engine und Datenbank lehnen das Fortsetzen durch einen Helfer heute ab (`NOT_ENDED_BY_CLOCK`);
 * diese Zeilen der Property stehen als `it.fails` bis PR-19.
 */
import { describe, expect, it } from 'vitest';
import { initialState } from '../applyEvent';
import { abpfiffRueckgaengigAngebot, type AbpfiffEnde, type AbpfiffFolgespiel, type AbpfiffLage, type AbpfiffRolle } from '../fenster';
import { continueLog } from '../reduceMatch';
import type { Actor, EngineEvent, MatchContext, MatchRules, MatchState } from '../types';

const s = (sekunden: number): number => sekunden * 1000;
const T0 = 1_790_000_000_000;
const ctx: MatchContext = { matchId: 'spiel-11', teamAId: 'fc-nord', teamBId: 'sv-sued' };
const RULES: MatchRules = {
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

function lage(teil: Partial<AbpfiffLage> & { sekunden: number }): AbpfiffLage {
  const { sekunden, ...rest } = teil;
  return {
    abpfiffAt: T0,
    jetzt: T0 + s(sekunden),
    ende: 'vonHand',
    folgespiel: 'nichtAngepfiffen',
    weiterGetippt: false,
    ergebnisKorrigiert: false,
    rolle: 'leitung',
    ...rest,
  };
}

describe('@AP-015 Rückgängig nach dem Beenden (Regel „angeboten?“, alle zehn Beispielzeilen)', () => {
  it('@AP-015 Zeile 1: 20 s, von Hand abgepfiffen, Folgespiel nicht angepfiffen, Olli -> angeboten, Restzeit von vorher', () => {
    expect(abpfiffRueckgaengigAngebot(lage({ sekunden: 20, ende: 'vonHand', rolle: 'leitung' }))).toEqual({ angeboten: true, restzeitEinstellen: false });
  });

  it('@AP-015 Zeile 2: 20 s, durch Zeitablauf, Olli -> angeboten, die Restzeit wird eingestellt', () => {
    expect(abpfiffRueckgaengigAngebot(lage({ sekunden: 20, ende: 'zeitablauf', rolle: 'leitung' }))).toEqual({ angeboten: true, restzeitEinstellen: true });
  });

  it('@AP-015 Zeile 3: 30 s, von Hand, das Gerät, das das Spiel steuert -> angeboten (bis einschließlich 30 Sekunden)', () => {
    expect(abpfiffRueckgaengigAngebot(lage({ sekunden: 30, rolle: 'steuerndesGeraet' }))).toEqual({ angeboten: true, restzeitEinstellen: false });
  });

  it('@AP-015 Zeile 4: 20 s, von Hand, das Gerät, das das Feld steuert, bedient von einem Helfer -> angeboten (Steuerrecht des Geräts zählt)', () => {
    expect(abpfiffRueckgaengigAngebot(lage({ sekunden: 20, rolle: 'steuerndesGeraet' }))).toEqual({ angeboten: true, restzeitEinstellen: false });
  });

  it('@AP-015 Zeile 5: 20 s, von Hand, Tom als Helfer ohne Steuerrecht -> nicht angeboten, sondern der Weg über die Turnierleitung', () => {
    expect(abpfiffRueckgaengigAngebot(lage({ sekunden: 20, rolle: 'helferOhneSteuerrecht' }))).toEqual({ angeboten: false, weg: 'turnierleitung' });
  });

  it('@AP-015 Zeile 6: 31 s, von Hand, Folgespiel nicht angepfiffen, Olli -> nicht mehr angeboten', () => {
    expect(abpfiffRueckgaengigAngebot(lage({ sekunden: 31 }))).toEqual({ angeboten: false, weg: null });
  });

  it('@AP-015 Zeile 7: 20 s, von Hand, auf demselben Feld angepfiffen, Olli -> nicht mehr angeboten', () => {
    expect(abpfiffRueckgaengigAngebot(lage({ sekunden: 20, folgespiel: 'selbesFeldAngepfiffen' }))).toEqual({ angeboten: false, weg: null });
  });

  it('@AP-015 Zeile 8: 20 s, von Hand, auf Feld 2 angepfiffen, Olli -> bleibt erreichbar, das Fenster gehört zu seinem Feld', () => {
    expect(abpfiffRueckgaengigAngebot(lage({ sekunden: 20, folgespiel: 'feld2Angepfiffen' }))).toEqual({ angeboten: true, restzeitEinstellen: false });
  });

  it('@AP-015 Zeile 9: 20 s, von Hand, „Weiter“ schon getippt, Olli -> bleibt erreichbar („Weiter“ beendet das Fenster nicht)', () => {
    expect(abpfiffRueckgaengigAngebot(lage({ sekunden: 20, weiterGetippt: true }))).toEqual({ angeboten: true, restzeitEinstellen: false });
  });

  it('@AP-015 Zeile 10: 20 s, von Hand, die Turnierleitung hat das Ergebnis korrigiert, Olli -> nicht mehr angeboten', () => {
    expect(abpfiffRueckgaengigAngebot(lage({ sekunden: 20, ergebnisKorrigiert: true }))).toEqual({ angeboten: false, weg: null });
  });
});

/** Ein Spiel bis zum Abpfiff: von Hand nach 300 s oder durch Zeitablauf bei 600 s; REOPEN trifft `sekunden` nach dem Abpfiff ein. */
function beendetesSpiel(ende: AbpfiffEnde): { state: MatchState; abpfiffAt: number } {
  const dauer = ende === 'zeitablauf' ? s(600) : s(300);
  const ereignisse: EngineEvent[] = [
    { id: 'start', type: 'MATCH_START', actor: 'helper', at: T0 - dauer, section: 1, clockMs: null, payload: { rules: RULES } },
    { id: 'tor', type: 'GOAL', actor: 'helper', at: T0 - dauer + s(60), section: 1, clockMs: s(60), teamId: ctx.teamAId, payload: {} },
    { id: 'ende', type: 'MATCH_END', actor: 'helper', at: T0, section: 1, clockMs: dauer, payload: {} },
  ];
  const ergebnis = continueLog(initialState(ctx), ereignisse, ctx);
  expect(ergebnis.state.status).toBe('finished');
  return { state: ergebnis.state, abpfiffAt: T0 };
}

function reopen(akteur: Actor, at: number, restMs: number): EngineEvent {
  return { id: `reopen-${akteur}-${at}`, type: 'REOPEN', actor: akteur, at, section: 1, clockMs: restMs, payload: {} };
}

function reopenAngenommen(lageDaten: AbpfiffLage, akteur: Actor): boolean {
  const { state } = beendetesSpiel(lageDaten.ende);
  const restMs = lageDaten.ende === 'zeitablauf' ? s(590) : s(290);
  return continueLog(state, [reopen(akteur, lageDaten.jetzt, restMs)], ctx).results[0].status === 'accepted';
}

const SEKUNDEN = [0, 20, 30, 31] as const;
const ENDEN: AbpfiffEnde[] = ['vonHand', 'zeitablauf'];
const FOLGESPIELE: AbpfiffFolgespiel[] = ['nichtAngepfiffen', 'selbesFeldAngepfiffen', 'feld2Angepfiffen'];
const ROLLEN: AbpfiffRolle[] = ['leitung', 'steuerndesGeraet', 'helferOhneSteuerrecht'];

const ALLE_LAGEN: AbpfiffLage[] = SEKUNDEN.flatMap((sekunden) =>
  ENDEN.flatMap((ende) =>
    FOLGESPIELE.flatMap((folgespiel) =>
      ROLLEN.flatMap((rolle) =>
        [false, true].flatMap((weiterGetippt) =>
          [false, true].map((ergebnisKorrigiert) => lage({ sekunden, ende, folgespiel, rolle, weiterGetippt, ergebnisKorrigiert })),
        ),
      ),
    ),
  ),
);
const ANGEBOTENE = ALLE_LAGEN.filter((eine) => abpfiffRueckgaengigAngebot(eine).angeboten);

describe('@AP-015 Property: angeboten ⇒ die Engine nimmt das Wiederöffnen (REOPEN) an', () => {
  it('@AP-015 die Lagen-Tabelle ist nicht leer und enthält angebotene und nicht angebotene Lagen', () => {
    expect(ANGEBOTENE.length).toBeGreaterThan(0);
    expect(ANGEBOTENE.length).toBeLessThan(ALLE_LAGEN.length);
  });

  it('@AP-015 Turnierleitung: in jeder angebotenen Lage nimmt die Engine REOPEN an', () => {
    for (const eine of ANGEBOTENE.filter((x) => x.rolle === 'leitung')) {
      expect(reopenAngenommen(eine, 'leitung'), JSON.stringify(eine)).toBe(true);
    }
  });

  it('@AP-015 Gerät mit Steuerrecht, bedient von einem Helfer, Ende durch Zeitablauf: die Engine nimmt REOPEN an', () => {
    const lagen = ANGEBOTENE.filter((x) => x.rolle === 'steuerndesGeraet' && x.ende === 'zeitablauf');
    expect(lagen.length).toBeGreaterThan(0);
    for (const eine of lagen) {
      expect(reopenAngenommen(eine, 'helper'), JSON.stringify(eine)).toBe(true);
    }
  });

  // BEFUND (F-02, PR-19; Verweis auf den nächstliegenden Befund der Liste, ein eigener Eintrag für „Helfer-Fortsetzen nach Abpfiff von Hand“ steht aus): das Gherkin verlangt „angeboten“, die Engine lehnt REOPEN eines Helfers nach einem Abpfiff von Hand ab.
  it.fails('@AP-015 Zeile „von Hand abgepfiffen, Helfer-Gerät mit Steuerrecht“: die Engine nimmt das Fortsetzen durch den Helfer an (rot bis PR-19, F-02, Befund C-REOPEN-NACH-ABPFIFF-SPAET)', () => {
    const eine = lage({ sekunden: 20, ende: 'vonHand', rolle: 'steuerndesGeraet' });
    expect(abpfiffRueckgaengigAngebot(eine).angeboten).toBe(true);
    expect(reopenAngenommen(eine, 'helper')).toBe(true);
  });

  it('@AP-015 Nach dem Zeitablauf wird die Restzeit eingestellt: REOPEN mit Restzeit lässt das Spiel laufen statt es sofort wieder zu beenden', () => {
    const { state } = beendetesSpiel('zeitablauf');
    const nachher = continueLog(state, [reopen('leitung', T0 + s(20), s(590))], ctx).state;
    expect(nachher.status).toBe('running');
    expect(nachher.clock.elapsedMs).toBe(s(590));
  });
});
