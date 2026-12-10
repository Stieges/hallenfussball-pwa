/**
 * Regeln „Phasenleiste“ (reine Funktion, Ebene „Regel“): @AB-004 (drei Phasen mit ihren Punkten) und @AB-065 (Ü-2: Ziele der Punkte, zwei Punkte „folgt“),
 * aus dem Gherkin (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md).
 */
import { describe, expect, it } from 'vitest';
import de from '../../../../i18n/locales/de/arbeitsplatz.json';
import { heutigeAnsichtPfad, phasenFuer } from '../phasen';

const punkt = (phase: string, id: string, turnier = 't1') => phasenFuer(turnier).find((p) => p.id === phase)?.punkte.find((p) => p.id === id);

describe('@AB-004 Jede Phase führt ihre Punkte, und der laufende Betrieb steht im Vordergrund [Regel]', () => {
  // Beschriftungen wörtlich aus dem Record (Spalte „Punkte“); die Schlüssel stehen in arbeitsplatz.json
  it.each([
    ['Zeile 1', 'vorbereiten', 'Vorbereiten', ['Grunddaten', 'Teams', 'Spielplan', 'Regeln und Zeiten', 'Sichtbarkeit', 'Sponsoren']],
    ['Zeile 2', 'turniertag', 'Turniertag', ['Spiel leiten', 'Spielplan bearbeiten', 'Helfer', 'Bildschirme', 'Hallenton einrichten', 'Farben und Leibchen']],
    ['Zeile 3', 'abschluss', 'Abschluss', ['Ergebnisse', 'Export', 'Aktivitätsprotokoll', 'Gefahrenbereich', 'Turnier abschließen']],
  ] as const)('@AB-004 %s [Regel] Phase „%s“: darunter stehen genau die Punkte aus dem Record, in dieser Reihenfolge', (_zeile, phase, titel, namen) => {
    const ids = phasenFuer('t1').find((p) => p.id === phase)?.punkte.map((x) => x.id) ?? [];
    const texte = de.phasen[phase];
    expect(texte.titel).toBe(titel);
    expect(ids.map((id) => (texte.punkte as Record<string, string>)[id])).toEqual(namen);
  });

  it('@AB-004 [Regel] die Phasen stehen in der Reihenfolge Vorbereiten, Turniertag, Abschluss; genau ein Punkt ist diese Ansicht: „Spiel leiten“ im Turniertag', () => {
    expect(phasenFuer('t1').map((p) => p.id)).toEqual(['vorbereiten', 'turniertag', 'abschluss']);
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
