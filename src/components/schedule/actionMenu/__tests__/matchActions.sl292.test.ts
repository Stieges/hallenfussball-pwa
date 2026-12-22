/**
 * @SL-292 „Wieder öffnen“ im Spielplan – Zeilen aus dem Gherkin (2026-10-02_spiel-leiten.md), Ebene Regel-Funktion der Aktionsauswahl:
 *
 *   Gegeben Spiel 7 auf Feld 1 ist seit 5 Minuten beendet
 *   | Lage auf Feld 1                                      | Person       | Angebot                                                            |
 *   | nach Spiel 7 wurde auf Feld 1 kein Spiel angepfiffen | Olli         | „Wieder öffnen“, „Korrigieren“ und „Protokoll“                      |
 *   | nach Spiel 7 wurde auf Feld 1 Spiel 8 angepfiffen    | Olli         | „Korrigieren“ und „Protokoll“, „Wieder öffnen“ fehlt               |
 *   | nach Spiel 7 wurde auf Feld 1 kein Spiel angepfiffen | Tom (Helfer) | fehlt „Wieder öffnen“                                              |
 *
 * Ob Regel D es erlaubt, sagt `reopenAllowed` (rechnet `reopenAllowedOf`, Test daneben); hier zählt, was die Auswahl daraus macht.
 */
import { describe, expect, it } from 'vitest';
import { matchActionsFor, type MatchActionRights, type MatchActionWiring } from '../matchActions';

const WIRED: MatchActionWiring = { enterResult: true, cockpit: true, shiftFrom: true, referee: true, field: true, forfeit: true, correct: true, endAndEnter: true };
const OLLI: MatchActionRights = { lead: true, play: true, schedule: true };
const TOM: MatchActionRights = { lead: false, play: true, schedule: false };
const angebot = (rights: MatchActionRights, reopenAllowed: boolean | undefined, wired = WIRED) => matchActionsFor({ status: 'finished', rights, wired, reopenAllowed });

describe('@SL-292 Spielplan: „Wieder öffnen“ im Aktionsblatt eines beendeten Spiels', () => {
  it('[App] @SL-292 Zeile 1: nach Spiel 7 nichts angepfiffen, Olli: „Wieder öffnen“, „Korrigieren“ und „Protokoll“', () => {
    expect(angebot(OLLI, true)).toEqual(['reopen', 'correct', 'protocol']);
  });

  it('[App] @SL-292 Zeile 2: nach Spiel 7 wurde Spiel 8 angepfiffen, Olli: „Korrigieren“ und „Protokoll“, „Wieder öffnen“ fehlt', () => {
    expect(angebot(OLLI, false)).toEqual(['correct', 'protocol']);
  });

  it('[App] @SL-292 Zeile 3: Tom (Helfer) sieht „Wieder öffnen“ nie, auch wo Regel D es erlaubt', () => {
    expect(angebot(TOM, true)).toEqual(['protocol']);
  });

  it('[App] @SL-292: ohne Angabe der Regel (Vorschau, Zuschauer) wird „Wieder öffnen“ nicht angeboten', () => {
    expect(angebot(OLLI, undefined)).toEqual(['correct', 'protocol']);
  });

  it('[App] @SL-292: ohne Weg ins Cockpit (nicht angeschlossen) gibt es keinen stummen Eintrag', () => {
    expect(angebot(OLLI, true, { ...WIRED, cockpit: false })).toEqual(['correct', 'protocol']);
  });

  it('[App] @SL-292: nur beendete Spiele bieten „Wieder öffnen“ an', () => {
    for (const status of ['scheduled', 'running', 'paused', 'awarded', 'cancelled'] as const) {
      expect(matchActionsFor({ status, rights: OLLI, wired: WIRED, reopenAllowed: true })).not.toContain('reopen');
    }
  });
});
