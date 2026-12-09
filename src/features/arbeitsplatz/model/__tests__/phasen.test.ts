/**
 * Regeln „Phasenleiste“ (reine Funktion, Ebene „Regel“): @AB-004 (drei Phasen mit ihren Punkten) und @AB-065 (Ü-2: Ziele der Punkte, zwei Punkte „folgt“),
 * aus dem Gherkin (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md).
 */
import { describe, expect, it } from 'vitest';
import { heutigeAnsichtPfad, phasenFuer } from '../phasen';

const punkt = (phase: string, id: string, turnier = 't1') => phasenFuer(turnier).find((p) => p.id === phase)?.punkte.find((p) => p.id === id);

describe('@AB-004 Die Phasenleiste führt drei Phasen [Regel]', () => {
  it('@AB-004 Zeile 1 [Regel] Reihenfolge Vorbereiten, Turniertag, Abschluss', () => {
    expect(phasenFuer('t1').map((p) => p.id)).toEqual(['vorbereiten', 'turniertag', 'abschluss']);
  });

  it('@AB-004 Zeile 2 [Regel] Genau ein Punkt ist diese Ansicht: „Spiel leiten“ im Turniertag', () => {
    const aktuell = phasenFuer('t1').flatMap((p) => p.punkte.filter((x) => x.aktuell === true).map((x) => `${p.id}/${x.id}`));
    expect(aktuell).toEqual(['turniertag/spielLeiten']);
  });
});

describe('@AB-065 Ü-2 Punkte ohne eigene Ansicht öffnen die heutige [Regel]', () => {
  it.each([
    ['vorbereiten', 'grunddaten', '/tournament/t1/admin/metadata'],
    ['vorbereiten', 'sichtbarkeit', '/tournament/t1/admin/visibility'],
    ['vorbereiten', 'sponsoren', '/tournament/t1/admin/sponsors'],
    ['turniertag', 'helfer', '/tournament/t1/admin/team-helpers'],
    ['turniertag', 'hallenton', '/tournament/t1/admin/hallenton'],
    ['abschluss', 'export', '/tournament/t1/admin/exports'],
    ['abschluss', 'aktivitaetsprotokoll', '/tournament/t1/admin/activity-log'],
    ['abschluss', 'gefahrenbereich', '/tournament/t1/admin/danger-zone'],
  ])('@AB-065 [Regel] %s/%s öffnet %s', (phase, id, pfad) => {
    expect(punkt(phase, id)?.pfad).toBe(pfad);
  });

  it('@AB-065 [Regel] Farben und Leibchen sowie Turnier abschließen sind „folgt“, ohne Ziel', () => {
    expect(punkt('turniertag', 'farbenLeibchen')?.pfad).toBeNull();
    expect(punkt('abschluss', 'turnierAbschliessen')?.pfad).toBeNull();
  });

  it('@AB-065 [Regel] Außer diesen beiden hat jeder Punkt ein Ziel', () => {
    const ohne = phasenFuer('t1').flatMap((p) => p.punkte.filter((x) => x.pfad === null).map((x) => x.id));
    expect(ohne).toEqual(['farbenLeibchen', 'turnierAbschliessen']);
  });

  it('@AB-065 [Regel] Die heutige Ansicht trägt das Feld mit, wenn eines gewählt ist', () => {
    expect(heutigeAnsichtPfad('t1', 2)).toMatch(/\?f=2$/);
    expect(heutigeAnsichtPfad('t1', null)).not.toContain('?');
  });
});
