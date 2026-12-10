/**
 * Phasen und Punkte der Phasenleiste (rein, ohne React): @AB-004 (jede Phase führt ihre Punkte) und @AB-065 (Ü-2: ein Punkt, den es im
 * Arbeitsplatz noch nicht gibt, öffnet die heutige Ansicht; zwei Punkte sind „folgt“ ohne Ziel).
 * Beschriftungen stehen in `arbeitsplatz.json` unter `phasen.<phase>.<punkt>`; hier nur Kennung und Ziel.
 */
import { buildTournamentTabPath } from '../../tournament-management/utils/tournamentTabUtils';

export type PhasenKennung = 'vorbereiten' | 'turniertag' | 'abschluss';

export interface PhasenPunkt {
  /** Schlüssel unter `phasen.<phase>.punkte.<id>` in `arbeitsplatz.json`. */
  id: string;
  /** Adresse (ohne `#`) in der heutigen Ansicht; `null` bei „folgt“ (nicht antippbar). */
  pfad: string | null;
  /** Der Punkt ist diese Ansicht selbst („Spiel leiten“). */
  aktuell?: true;
}

export interface Phase {
  id: PhasenKennung;
  punkte: readonly PhasenPunkt[];
}

const admin = (turnierId: string, kategorie: string): string => `/tournament/${turnierId}/admin/${kategorie}`;

/** Die drei Phasen mit ihren Punkten (@AB-004), Ziele nach Plan 4.4 (@AB-065). */
export function phasenFuer(turnierId: string): readonly Phase[] {
  return [
    {
      id: 'vorbereiten',
      punkte: [
        { id: 'grunddaten', pfad: admin(turnierId, 'metadata') },
        { id: 'teams', pfad: buildTournamentTabPath(turnierId, 'teams') },
        { id: 'spielplan', pfad: buildTournamentTabPath(turnierId, 'schedule') },
        { id: 'regeln', pfad: buildTournamentTabPath(turnierId, 'settings') },
        { id: 'sichtbarkeit', pfad: admin(turnierId, 'visibility') },
        { id: 'sponsoren', pfad: admin(turnierId, 'sponsors') },
      ],
    },
    {
      id: 'turniertag',
      punkte: [
        { id: 'spielLeiten', pfad: `/tournament/${turnierId}/turniertag`, aktuell: true },
        { id: 'spielplanBearbeiten', pfad: buildTournamentTabPath(turnierId, 'schedule') },
        { id: 'helfer', pfad: admin(turnierId, 'team-helpers') },
        { id: 'bildschirme', pfad: buildTournamentTabPath(turnierId, 'monitor') },
        { id: 'hallenton', pfad: admin(turnierId, 'hallenton') },
        { id: 'farbenLeibchen', pfad: null },
      ],
    },
    {
      id: 'abschluss',
      punkte: [
        { id: 'ergebnisse', pfad: buildTournamentTabPath(turnierId, 'tabellen') },
        { id: 'export', pfad: admin(turnierId, 'exports') },
        { id: 'aktivitaetsprotokoll', pfad: admin(turnierId, 'activity-log') },
        { id: 'gefahrenbereich', pfad: admin(turnierId, 'danger-zone') },
        { id: 'turnierAbschliessen', pfad: null },
      ],
    },
  ];
}

/** Adresse der heutigen Ansicht (Reiter „Live“ der Turnierleitung), mit Feld, wenn eines gewählt ist. */
export function heutigeAnsichtPfad(turnierId: string, feld: number | null): string {
  const basis = buildTournamentTabPath(turnierId, 'management');
  return feld === null ? basis : `${basis}?f=${feld}`;
}

/** Adresse der heutigen Verwaltung (Übersicht), dort steht „Turnier abschließen“. */
export function abschlussPfad(turnierId: string): string {
  return `/tournament/${turnierId}/admin`;
}

/** Adresse des Spielplans in der heutigen Ansicht. */
export function spielplanPfad(turnierId: string): string {
  return buildTournamentTabPath(turnierId, 'schedule');
}

/** Adresse von „Vorbereiten“ in der heutigen Ansicht (Wizard „Turnier bearbeiten“), dort wird der Spielplan fertiggestellt (@AB-045 Zeile 2). */
export function vorbereitenPfad(turnierId: string): string {
  return `/tournament/${turnierId}/edit`;
}
