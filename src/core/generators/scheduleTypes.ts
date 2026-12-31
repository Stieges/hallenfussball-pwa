/**
 * Schedule Types - Type definitions for schedule generation
 */

import { RefereeConfig, LocationDetails, ContactInfo, Standing, TournamentGroup, TournamentField, RuntimeMatchEvent } from '../../types/tournament'
import type { MatchSlot, SlotSource } from '../models/schemas/MatchSlotSchema'
import type { RestPause } from './knockoutRestGaps'
import type { PhasePause } from './finalsPhasePause'

// ============================================================================
// SCHEDULED MATCH
// ============================================================================

export interface ScheduledMatch {
  /** Match ID */
  id: string
  /** Spiel-Nummer (1-basiert) */
  matchNumber: number
  /** Uhrzeit (HH:MM) */
  time: string
  /** Feld-Nummer */
  field: number
  /** Heim-Team Name (übersetzt für Anzeige) */
  homeTeam: string
  /** Auswärts-Team Name (übersetzt für Anzeige) */
  awayTeam: string
  /**
   * ÜBERGANG (Übergangsfeld `teamA` am Spiel seit A-36a gelöscht): Team-ID oder `'TBD'` für eine offene Seite,
   * abgeleitet aus `slotA` (`transitionalTeamRef`). Gelesen nur von `LiveViewScreen` (Spur B); neue Leser nutzen `slotA`.
   */
  originalTeamA: string
  /** ÜBERGANG, siehe `originalTeamA` (aus `slotB`). */
  originalTeamB: string
  /** Spielseite Heim als Slot (A-01), unverändert vom Spiel durchgereicht (A-02) */
  slotA: MatchSlot
  /** Spielseite Gast als Slot (A-01), unverändert vom Spiel durchgereicht (A-02) */
  slotB: MatchSlot
  /** A-36a: Herkunft des Heim-Platzes, unverändert vom Spiel durchgereicht (nur Finalrunde) */
  originA?: SlotSource
  /** A-36a: Herkunft des Gast-Platzes, siehe `originA` */
  originB?: SlotSource
  /** Gruppe oder undefined für Finalspiele */
  group?: string
  /** Phase: 'groupStage' | 'roundOf16' | 'quarterfinal' | 'semifinal' | 'final' */
  phase: SchedulePhaseType
  /** Finaltyp (z.B. 'final', 'thirdPlace') */
  finalType?: 'final' | 'thirdPlace' | 'fifthSixth' | 'seventhEighth'
  /** Label for playoff matches (e.g., '1. Halbfinale', '2. Halbfinale') */
  label?: string
  /** Spielbeginn als Date-Objekt */
  startTime: Date
  /** Anstoß vor „Zeiten verschieben“ (B-26); nur beim Lesen gespeicherter Spiele */
  originalStart?: Date
  /** Spielende als Date-Objekt */
  endTime: Date
  /** Dauer in Minuten */
  duration: number
  /** Schiedsrichter-Nummer (SR1 = 1, SR2 = 2, etc.) */
  referee?: number
  /** Is this a final match? */
  isFinal?: boolean
  /** Slot index für Schiedsrichter-Verteilung */
  slot?: number
  /** Score Heim-Team (optional, wird bei Ergebniseingabe gesetzt) */
  scoreA?: number
  /** Score Auswärts-Team (optional, wird bei Ergebniseingabe gesetzt) */
  scoreB?: number

  // DB-PERSISTENCE: Events for detailed match summary (scorers, cards)
  events?: RuntimeMatchEvent[]
}

export type SchedulePhaseType = 'groupStage' | 'roundOf16' | 'quarterfinal' | 'semifinal' | 'final'

// ============================================================================
// SCHEDULE PHASE
// ============================================================================

export interface SchedulePhase {
  /** Phase-Name */
  name: string
  /** Display-Label */
  label: string
  /** Matches in dieser Phase */
  matches: ScheduledMatch[]
  /** Start-Zeit der Phase */
  startTime: Date
  /** End-Zeit der Phase */
  endTime: Date
}

// ============================================================================
// GENERATED SCHEDULE
// ============================================================================

/**
 * Meldung des Generators zum Spielplan (Rückgabe-Feld; die Anzeige baut der Assistent).
 * - `dfbGapShortfall` (@W4-039): zwischen zwei Spielen von `teamId` liegen weniger Spiele als im DFB-Schlüssel;
 *   `matchNumber` = Spielnummer des späteren Spiels.
 * - `hostOpeningCosts` (@W4-045): die Mannschaft des Veranstalters eröffnet, das kostet etwas. Genannt wird nur, was
 *   wirklich schlechter wird: `duration` (zusätzliche Zeitfenster, Minuten, neues Ende der Gruppenphase; das Ende des
 *   ganzen Turniers steht in `GeneratedSchedule.endTime`), `longestPause` (Zeitfenster zwischen zwei eigenen Spielen,
 *   auf einem Feld = Spiele), `playedDiff` (größter Unterschied gespielter Spiele).
 * - `hostBothHomeNotPossible` (@W4-048): „Beide beginnen als Heim“ geht nicht auf (z. B. mehr als zwei Markierte oder Spiel 1 und 2
 *   teilen sich eine Mannschaft); der Plan entsteht nach der Vorgabe „Veranstalter gegen einen Gast“.
 * - `hostOpeningNotPossible`: Restfall ohne Szenario – kein Tausch hält die harte Mindestpause; Plan unverändert.
 */
export type ScheduleNotice =
  | { kind: 'dfbGapShortfall'; teamId: string; matchNumber: number; gamesBetween: number; required: number }
  | {
      kind: 'hostOpeningCosts'
      teamId: string
      duration?: { slotsBefore: number; slotsAfter: number; extraMinutes: number; groupPhaseEndAfter?: Date }
      longestPause?: { before: number; after: number }
      playedDiff?: { before: number; after: number }
    }
  | { kind: 'hostOpeningNotPossible'; teamId: string }
  | { kind: 'hostBothHomeNotPossible'; teamId: string }

export interface GeneratedSchedule {
  /** Turnier-Metadaten */
  tournament: {
    id: string
    title: string
    date: string
    location: LocationDetails
    ageClass: string
    organizer?: string
    contactInfo?: ContactInfo
    groups?: TournamentGroup[]
    fields?: TournamentField[]
  }

  /** Alle Spiele chronologisch sortiert */
  allMatches: ScheduledMatch[]

  /** Spiele gruppiert nach Phase */
  phases: SchedulePhase[]

  /** Start-Zeit des Turniers */
  startTime: Date

  /** End-Zeit des Turniers */
  endTime: Date

  /** Gesamtdauer in Minuten */
  totalDuration: number

  /** Anzahl parallele Felder */
  numberOfFields: number

  /** Eingestellte Spielzeit der Gruppenphase ohne Halbzeitpause (`ScheduledMatch.duration` enthält sie) */
  gameDuration?: number

  /** Teams mit Gruppen-Zuordnung */
  teams: Array<{
    id: string
    name: string
    group?: string
  }>

  /** Initial leere Tabelle (für Live-Updates) */
  initialStandings: Standing[]

  /** Schiedsrichter-Konfiguration */
  refereeConfig?: RefereeConfig
  /** @W3-036: Hand-Zuteilungen der Vorschau, die nicht mehr gelten */
  staleHandReferees?: number
  /** Spiel-Schlüssel der überholten Wahlen, damit der Hinweis die Spiele nennen kann */
  staleHandGames?: string[]
  /** Spiel-IDs mit „Kein Schiedsrichter“ von Hand – eine Wahl, kein offenes Spiel (@W3-048) */
  noRefereeByHand?: string[]

  /** Eingeschobene Mindestpausen der Finalrunde (@W4-010), aus dem Plan abgeleitet, nicht gespeichert */
  restPauses?: RestPause[]

  /** Pause zwischen Gruppenphase und Finalrunde (@W4-026), aus dem Plan abgeleitet, nicht gespeichert */
  phasePause?: PhasePause

  /** Meldungen des Generators zur Gruppenphase (@W4-039); leer, wenn es nichts zu melden gibt. */
  scheduleNotices: ScheduleNotice[]

  /** Die Gruppenphase ist ein Runden-Spielplan (@W4-041: nur dann ist die Eröffnungswahl wirksam). */
  roundsPlan: boolean
}
