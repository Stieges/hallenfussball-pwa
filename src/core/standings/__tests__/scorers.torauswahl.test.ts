/**
 * Torauswahl bei der Ergebnis-Korrektur (hf-9ld9 PR3): @EK-010, @EK-011, @EK-039, @EK-040, @EK-074, @EK-075, @EK-076.
 * Jeder Fall ist eine Ereignisfolge durch die echte Engine; die Wahl läuft über denselben Plan wie im Dialog.
 * F-/X-Nummern: Zahlenfälle aus `plan-torschuetzen-korrektur.md` und `REVIEW-PLAN-TORSCHUETZEN.md`.
 */
import { describe, expect, it } from 'vitest';
import { bookedScoreMismatch, removedGoalIds } from '../../match';
import { ctx } from '../../match/client/__tests__/fixtures';
import { ausgang, neu, NORD, nurN7, sortiert, SUED, type Spiel } from './spielKit';

const namen = (spiel: Spiel, goals: readonly { id: string }[]): string[] =>
  goals.map((g) => ['N9', 'N7', 'N8', 'S5', 'S6', 'NE', 'N'].find((name) => { try { return spiel.idOf(name) === g.id; } catch { return false; } }) ?? g.id);

const vonNord = (spiel: Spiel, a: number, b: number) => spiel.plan(a, b).find((p) => p.teamId === NORD);
const vonSued = (spiel: Spiel, a: number, b: number) => spiel.plan(a, b).find((p) => p.teamId === SUED);
const dreiEins = () => neu().tor('N', 9).tor('N', 7).tor('N', 8).tor('S', 5).ende();
const mitEigentor = () => neu().tor('N', 9).tor('N', 7).tor('S', 5).eigentor(4).ende();

describe('@EK-011 beim Senken wählt die Turnierleitung das entfallende Tor', () => {
  it('F8 2:1 → 1:1: Kandidaten #9 und #7, genau eines', () => {
    const spiel = ausgang();
    const plan = vonNord(spiel, 1, 1);
    expect(plan?.removeChoice?.count).toBe(1);
    expect(namen(spiel, plan?.removeChoice?.candidates ?? [])).toEqual(['N9', 'N7']);
    expect(vonSued(spiel, 1, 1)?.removeChoice).toBeUndefined();
  });

  it('F8 #7 gewählt: die Liste hat #9 und #5', () => {
    expect(sortiert(ausgang().korrekturMit(1, 1, { entfaellt: ['N7'] }))).toEqual(['N9:1', 'S5:1']);
  });

  it('F10 3:1 → 1:1: zwei aus drei', () => {
    const spiel = dreiEins();
    expect(vonNord(spiel, 1, 1)?.removeChoice?.count).toBe(2);
    expect(sortiert(spiel.korrekturMit(1, 1, { entfaellt: ['N7', 'N8'] }))).toEqual(['N9:1', 'S5:1']);
  });

  it('F11 2:1 → 1:2: eines entfällt, SV Süd bekommt ein Tor „ohne Nummer“', () => {
    expect(sortiert(ausgang().korrekturMit(1, 2, { entfaellt: ['N7'] }))).toEqual(['N9:1', 'S+1', 'S5:1']);
  });

  it('F16 vier gebucht, direkt 2:0, dann 1:0: drei aus vier', () => {
    const spiel = neu().tor('N', 9).tor('N', 7).tor('N', 8).tor('N').direkt(2, 0);
    const plan = vonNord(spiel, 1, 0);
    expect(plan?.removeChoice?.count).toBe(3);
    expect(plan?.booked).toBe(4);
    expect(sortiert(spiel.korrekturMit(1, 0, { entfaellt: ['N9', 'N7', 'N8'] }))).toEqual(['N+1']);
  });

  it('das einzige gebuchte Tor entfällt ohne Wahl (nichts zu wählen)', () => {
    const spiel = nurN7();
    expect(namen(spiel, vonNord(spiel, 0, 0)?.forcedRemove ?? [])).toEqual(['N7']);
    expect(vonNord(spiel, 0, 0)?.removeChoice).toBeUndefined();
    expect(sortiert(spiel.korrekturMit(0, 0))).toEqual([]);
  });

  it('F23 erste Korrektur zurückgenommen: die Menge der letzten aktiven gilt', () => {
    const spiel = ausgang().korrekturMit(1, 1, { entfaellt: ['N7'] }).korrekturMit(0, 1);
    spiel.zurueck(spiel.korrekturIds()[0]);
    expect(sortiert(spiel)).toEqual(['S5:1']);
  });

  it('letzte Korrektur zurückgenommen: die vorige Menge gilt wieder', () => {
    const spiel = ausgang().korrekturMit(1, 1, { entfaellt: ['N7'] }).korrekturMit(0, 1);
    spiel.zurueck(spiel.korrekturIds()[1]);
    expect(sortiert(spiel)).toEqual(['N9:1', 'S5:1']);
  });

  it('F25 1:1, wieder geöffnet, Tor #8: die Menge gilt weiter', () => {
    expect(sortiert(ausgang().korrekturMit(1, 1, { entfaellt: ['N7'] }).offen().tor('N', 8).ende())).toEqual(['N8:1', 'N9:1', 'S5:1']);
  });

  it('F26 1:1, wieder geöffnet, direkt 3:1: #9 und zwei „ohne Nummer“', () => {
    expect(sortiert(ausgang().korrekturMit(1, 1, { entfaellt: ['N7'] }).offen().direkt(3, 1))).toEqual(['N+2', 'N9:1', 'S5:1']);
  });

  it('X9 eine Korrektur, die Nord nicht ändert, trägt die Menge weiter', () => {
    const spiel = ausgang().korrekturMit(1, 1, { entfaellt: ['N7'] }).korrekturMit(1, 2);
    expect(sortiert(spiel)).toEqual(['N9:1', 'S+1', 'S5:1']);
  });
});

describe('@EK-039 auch ein Eigentor ist wählbar', () => {
  it('F9 3:1 → 2:1: #9, #7 und das Eigentor', () => {
    const spiel = mitEigentor();
    const plan = vonNord(spiel, 2, 1);
    expect(namen(spiel, plan?.removeChoice?.candidates ?? [])).toEqual(['N9', 'N7', 'NE']);
    expect(plan?.removeChoice?.count).toBe(1);
  });
  it('F9 Eigentor gewählt: es zählt nirgends mehr', () => {
    expect(sortiert(mitEigentor().korrekturMit(2, 1, { entfaellt: ['NE'] }))).toEqual(['N7:1', 'N9:1', 'S5:1']);
  });
});

describe('@EK-040 @EK-076 das Tor ohne Nummer entfällt zuerst', () => {
  it('F5 direkt 3:1 → 2:1: keine Auswahl, „1 Tor ohne Nummer entfällt“', () => {
    const plan = vonNord(neu().direkt(3, 1), 2, 1);
    expect(plan).toMatchObject({ missingDropped: 1, forcedRemove: [] });
    expect(plan?.removeChoice).toBeUndefined();
  });
  it('F12 2:1 → 3:1 → 2:1: keine Auswahl, #9 und #7 bleiben', () => {
    const spiel = ausgang().korrekturMit(3, 1);
    expect(vonNord(spiel, 2, 1)).toMatchObject({ missingDropped: 1, forcedRemove: [] });
    expect(vonNord(spiel, 2, 1)?.removeChoice).toBeUndefined();
    expect(sortiert(spiel.korrekturMit(2, 1))).toEqual(['N7:1', 'N9:1', 'S5:1']);
  });
  it('F13 3:1 → 1:1: „ohne Nummer“ und ein gewähltes Tor entfallen', () => {
    const spiel = ausgang().korrekturMit(3, 1);
    expect(vonNord(spiel, 1, 1)).toMatchObject({ missingDropped: 1 });
    expect(vonNord(spiel, 1, 1)?.removeChoice?.count).toBe(1);
    expect(sortiert(spiel.korrekturMit(1, 1, { entfaellt: ['N7'] }))).toEqual(['N9:1', 'S5:1']);
  });
});

describe('@EK-074 alter Stand wieder: der Schütze bekommt sein Tor zurück', () => {
  const gesenkt = () => ausgang().korrekturMit(1, 1, { entfaellt: ['N7'] });

  it('F14 1:1 → 2:1: #7 kommt zurück, die Liste ist wie vor der ersten Korrektur', () => {
    const spiel = gesenkt();
    expect(namen(spiel, vonNord(spiel, 2, 1)?.restoreAll ?? [])).toEqual(['N7']);
    expect(sortiert(spiel.korrekturMit(2, 1))).toEqual(['N7:1', 'N9:1', 'S5:1']);
  });
  it('„Stattdessen Tor ohne Nummer“: #7 bleibt entfallen', () => {
    expect(sortiert(gesenkt().korrekturMit(2, 1, { stattdessen: ['N'] }))).toEqual(['N+1', 'N9:1', 'S5:1']);
  });
  it('F17 #7, Abbruch 2:0, 0:0, 1:0: weg, dann zurück', () => {
    const spiel = nurN7().abbruch(2, 0).korrekturMit(0, 0);
    expect(sortiert(spiel)).toEqual([]);
    expect(sortiert(spiel.korrekturMit(1, 0))).toEqual(['N7:1']);
  });
});

describe('@EK-075 passen nicht alle zurück, wählt die Turnierleitung', () => {
  const beideWeg = () => ausgang().korrekturMit(0, 1);

  it('F15 0:1 → 1:1: eines aus zwei', () => {
    const spiel = beideWeg();
    const plan = vonNord(spiel, 1, 1);
    expect(plan?.restoreChoice?.count).toBe(1);
    expect(namen(spiel, plan?.restoreChoice?.candidates ?? [])).toEqual(['N9', 'N7']);
    expect(plan?.restoreAll).toEqual([]);
    expect(sortiert(spiel.korrekturMit(1, 1, { zaehlt: ['N9'] }))).toEqual(['N9:1', 'S5:1']);
  });
  it('„Tor ohne Nummer“ statt eines Schützen', () => {
    expect(sortiert(beideWeg().korrekturMit(1, 1, {}))).toEqual(['N+1', 'S5:1']);
  });
});

describe('@EK-042 @EK-072 Spielabbruch: keine Auswahl, die Menge bleibt', () => {
  it('F19 1:2 (N7, S5, S6), Abbruch 2:0: alle drei bleiben', () => {
    const spiel = neu().tor('N', 7).tor('S', 5).tor('S', 6).ende().korrekturMit(2, 0, {}, 'other: Spielabbruch');
    expect(sortiert(spiel)).toEqual(['N7:1', 'S5:1', 'S6:1']);
  });
  it('X5 nach „#7 entfällt“ ein Abbruch 2:0: #7 kommt nicht zurück', () => {
    const spiel = ausgang().korrekturMit(1, 1, { entfaellt: ['N7'] }).korrekturMit(2, 0, {}, 'other: Spielabbruch');
    expect(sortiert(spiel)).toEqual(['N9:1', 'S5:1']);
  });
});

describe('Menge: Lesen tolerant, wie der Server', () => {
  const roh = (removedGoals: unknown) => {
    const spiel = ausgang();
    spiel.korrektur(1, 1);
    const korrektur = spiel.log.at(-1);
    if (korrektur) { korrektur.payload = { ...korrektur.payload, removedGoals }; }
    return spiel;
  };
  it.each([['Text', 'e2'], ['Objekt', { e2: true }], ['Zahl', 7], ['wahr', true], ['null', null]])('removedGoals als %s: nichts ausgeschlossen', (_name, wert) => {
    expect([...removedGoalIds(roh(wert).state())]).toEqual([]);
  });
  it('gemischte Liste: nur die Texte, die ein aktives Tor dieses Spiels nennen (Großbuchstaben egal)', () => {
    expect([...removedGoalIds(roh([5, null, true, {}, 'kein-tor', '', 'E2']).state())]).toEqual(['e2']);
  });
});

describe('@FU-139 Warnung beim Beenden rechnet ohne entfallene Tore', () => {
  it('2:1 → 1:1 (#7 entfällt), wieder geöffnet, mit 1:1 beendet: keine Warnung', () => {
    const state = ausgang().korrekturMit(1, 1, { entfaellt: ['N7'] }).offen().state();
    expect(bookedScoreMismatch(state, ctx, { home: 1, away: 1 })).toBeNull();
    expect(bookedScoreMismatch(state, ctx, { home: 2, away: 1 })).toBe('1:1');
  });
});
