/**
 * Typen der gemeinsamen Turnier-Ansicht (A-36b, Teilplan A-36 § 2.2, Brief A-36b R-A36b-1/-2).
 *
 * Eine Ansicht je Zielgruppe und Medium: Zuschauer-Seite, Monitor, PDF und Verwaltung lesen Status, Seitentexte,
 * Uhrzeit, Endstand und Sichtbarkeit aus EINEM Baustein (@TM-015, @ZM-102, @ZM-104, @ZM-111, @BM-032, @DR-005).
 */
import type { Match, MatchDecidedBy, Team, Tournament, TimerDirection } from '../../types/tournament';
import type { SlotSource, TeamId } from '../models/schemas/MatchSlotSchema';
import type { MatchStatus as EngineStatus } from '../match/types';
import type { SlotDescription } from './originText';
import type { FinalScore } from './finalScore';
import type { ClockMode } from '../match/clockDisplay';
import type { MinutenRegeln } from '../match/spielminute';
import type { MatchBadgeEngineDetail, MatchBadgeModel } from './badge';
import type { SideBox } from '../models/scoreBoxColors';

export type ViewAudience = 'organizer' | 'viewer' | 'screen';
/** print: die öffentlichen Schalter gelten auch für die Leitung (@BM-032). */
export type ViewMedium = 'app' | 'print';
export type ViewLocale = 'de' | 'en';
/** blank = Spielplan ohne Ergebnisse (Vorlage, @DR-005). */
export type ViewEdition = 'plan' | 'blank' | 'final';
/** Zuschauer-PDF-Wahl (ZM-Record Z. 58, W15). Vorbelegung 'planOnly'. */
export type ViewerPdfChoice = 'planOnly' | 'withResults' | 'none';

/**
 * Fachlicher Status. 'cancelled' = „ausgefallen“ (@ZM-104/@DR-001). 'paused' = Unterbrechung
 * (R-A36b-2): der Cache bildet sie auf 'paused' ab (auch `types/tournament.ts`), der Feinstatus kommt über die Engine.
 */
export type ViewMatchStatus = 'scheduled' | 'running' | 'paused' | 'finished' | 'cancelled' | 'awarded';

/**
 * Entscheidungsart, wie die Ansicht sie liest: die der Turnierkopie plus 'forfeit' („gewertet“, @ZM-104).
 * 'forfeit' liefert erst A-25 in den Daten; bis dahin nur in Einheitstests (F-WERT).
 */
export type ViewDecidedBy = MatchDecidedBy | 'forfeit';

/** Spielstatus aus Sicht der Ansicht: Cache-Status (auch 'paused' per Cache-Abbildung) und Entscheidungsart. */
export interface ViewStatusSource {
  matchStatus?: Match['matchStatus'];
  decidedBy?: ViewDecidedBy;
}

/** Wanduhr in Turnier-Ortszeit: Datum des Turniers + „HH:MM“ (@ZM-111, W14). Nie ein Date in Gerätezeit. */
export interface LocalClock {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  time: string;
}

export interface ViewOptions {
  audience: ViewAudience;
  medium: ViewMedium;
  /** Pflicht: Zuschauer-Wahl, Monitor-Sprache, App-Sprache fürs PDF (@DR-022). */
  locale: ViewLocale;
  /** Vorgabe 'plan'. 'blank' zeigt den Gruppenrang bei ausgeschalteten Tabellen nur der Leitung (@DR-018/@ZM-102). */
  edition?: ViewEdition;
  /** Nur viewer·print, Vorgabe 'planOnly'. */
  viewerPdf?: ViewerPdfChoice;
  /**
   * Reserviert (Review A-36b K5): heute ungenutzt – `next` ergibt sich aus Status + Anstoß (@ZM-141), ein überfälliges
   * geplantes Spiel bleibt „nächstes“. Vom Aufrufer per `toTournamentLocal` berechnet, wenn ein Paket es braucht.
   */
  now?: LocalClock;
}

export interface ViewRules {
  results: boolean;
  /** Heute = results; Schalter „Live-Stand“ (@ZM-004) liefert B-14/B-15. */
  liveScore: boolean;
  tables: boolean;
  /** Hängt NUR an Schaltern, nie an der PDF-Wahl (W4). */
  groupOrigin: boolean;
  awardedMark: boolean;
  /** „korrigiert hh:mm“ */
  correctedMark: boolean;
  /** isPublic ∧ shareCode (@BM-054). */
  viewerLinkAllowed: boolean;
  /** viewer: Knopf „Als PDF“ sichtbar (≠ 'none'). */
  viewerPdfOffered: boolean;
}

/** Beschreibung eines Herkunftstexts: fertiger Text oder Schlüssel + Werte; übersetzt nur `originText`. */
export type OriginDescription = SlotDescription;

export interface SideView {
  pending: boolean;
  teamId?: TeamId;
  teamName?: string;
  /** @ZM-088; welche Form, entscheidet die Oberfläche. Das Team-Modell hat heute keinen Kurznamen (Paket KN). */
  shortName?: string;
  /** Herkunft des PLATZES (match.originA/B), bleibt nach dem Besetzen. */
  origin?: SlotSource;
  /** Teamname | Herkunft | „noch offen“; nie gekürzt, nie Rohschlüssel. */
  label: string;
  /** „Erster Gruppe A“ klein unter besetztem Platz (@BM-014), nur wenn die Herkunft für dieses Team wahr ist. */
  subLabel?: string;
}

/** Abschnitte und Längen eines Spiels für `spectatorClockOf` (Sekunden). */
export interface SpectatorClockRules {
  sections: number;
  sectionSeconds: number;
  overtimeSeconds: number;
  clockMode: ClockMode;
  /** Länge der angehaltenen Schlussphase in Minuten (@W2A-040); fehlt sie, gilt die Vorgabe (1) */
  finalPhaseMinutes?: number;
  /** Nur gesetzt, wenn die Uhr vorwärts zählt (`timerDirection` = `elapsed`, @ZM-139); sonst gilt der Countdown. */
  timerDirection?: TimerDirection;
}

export interface MatchView {
  id: string;
  matchNumber?: number;
  field: number;
  /** W14 */
  kickoff?: LocalClock;
  /** „(war hh:mm)“ (B-27, @ZP-004, @ZP-046): nur bei mindestens 1 Minute Abweichung und nur nach Verschieben ab dem ersten Anpfiff */
  originalKickoff?: LocalClock;
  phase: 'groupStage' | 'final';
  group?: string;
  /** „Halbfinale 1“ / „Semifinal 1“ */
  labelText?: string;
  /** Für die Zielgruppe angepasst. */
  status: ViewMatchStatus;
  /** running ∨ paused */
  isLive: boolean;
  /** nur scheduled */
  isUpcoming: boolean;
  /** Endstand bzw. Zwischenstand aus `matchFinalScore` (R-A36b-1); Strafstoßschießen getrennt. */
  score?: FinalScore;
  /** organizer = correctionHistory; viewer/screen = Feld corrected_at aus B-14. */
  correctedAt?: LocalClock;
  /** Zustands-Abzeichen ohne Uhr (@OB-065, @OB-066); geplant → Anstoßzeit, ohne Anstoß keins. */
  badge: MatchBadgeModel;
  /** Hinweis „Turnierleitung hat entschieden“ (@TM-239): nur vor dem Anpfiff, im Kindermodus nie für Zuschauer (@TM-244). */
  leadDecided?: true;
  /** Feinstatus (Engine bzw. live_state, R-SA8); Quelle von Abzeichen und Restzeit. */
  engine?: MatchBadgeEngineDetail;
  /** Regeln der Spielzeit für die Restzeit ohne Feinstatus (5.1a): aus den Turnier-Einstellungen wie beim Anpfiff. */
  clockRules?: SpectatorClockRules;
  /** Abschnitte und reguläre Spielzeit für die Spielminute, immer (auch beendet); fehlt nur bei unbrauchbaren Einstellungen (@AE-023). */
  minutenRegeln?: MinutenRegeln;
  home: SideView;
  away: SideView;
  /**
   * Ergebniskästen je Seite (Spielanzeige 2.1, @ZM-159/@ZM-160): getragene Farbe, Weste, Leibchen-Zeichen nach der
   * Turnier-Einstellung „Anzeige für Zuschauer“. Alle Flächen lesen die Kastenfarbe nur von hier.
   */
  boxes: { home: SideBox; away: SideBox };
  /**
   * Zeigt die Fläche die Kästen (@ZM-209)? Nur die Zuschauer-Seite (`viewer`) zeigt vor dem Anpfiff keine – „–“ wie bei allen
   * geplanten Spielen –, außer ein Leibchen ist für das Spiel bestätigt. Hallenmonitor (`screen`) und Verwaltung zeigen immer (@ZM-195).
   */
  showBoxes: boolean;
}

export interface CurrentView {
  live: MatchView[];
  next?: MatchView;
  lastFinished?: MatchView;
}

export interface PlacementView {
  state: 'open' | 'final';
  ranking?: { place: number; team: Pick<Team, 'id' | 'name'> }[];
  groupPhaseOpen: boolean;
  /** Nur bei rules.tables. */
  groupRanks?: ReadonlyMap<TeamId, { group: string; rank: number }>;
}

export interface TournamentView {
  rules: ViewRules;
  matches: MatchView[];
  byId: ReadonlyMap<string, MatchView>;
  /** Ganzes Turnier (@ZM-141). */
  current: CurrentView;
  /** Feld-Monitor (MVP: ein Live-Monitor je Feld). */
  currentFor(field: number): CurrentView;
  placement: PlacementView;
}

export type TournamentViewInput = Pick<
  Tournament,
  'teams' | 'groups' | 'matches' | 'date' | 'hideScoresForPublic' | 'hideRankingsForPublic' | 'isPublic' | 'shareCode' | 'spectatorDisplay'
> & Partial<Pick<Tournament, 'publicLiveScore' | 'groupPhaseGameDuration' | 'finalRoundGameDuration' | 'gamePeriods' | 'halftimeBreak' | 'matchCockpitSettings' | 'finalsConfig' | 'groupCompletions'>> & {
  /** Feinstatus der Engine. Vorrang vor dem Cache (M4): Engine `finished`, Cache noch `running` → `finished`. */
  engineStatus?: (matchId: string) => EngineStatus | undefined;
  /** Nur öffentliche Leser: Korrekturzeit aus der Server-Funktion (B-14). Ohne sie hat viewer/screen kein correctedAt. */
  correctedAtPublic?: (matchId: string) => LocalClock | undefined;
  /**
   * Feinstatus je Spiel: Verwaltung aus der Engine, Monitor und Zuschauer aus `matches.live_state` (R-SA8).
   * Ersetzt `engineStatus` nicht, hat aber Vorrang.
   */
  engineDetail?: (matchId: string) => MatchBadgeEngineDetail | undefined;
  finalRanking?: PlacementView['ranking'];
  closed?: boolean;
  /**
   * Gruppenplätze aus der Tabellenrechnung des Aufrufers (`calculateStandings` braucht das ganze Turnier);
   * die Ansicht gibt sie nur bei rules.tables weiter. Abweichung von § 2.2 (Report A-36b).
   */
  groupStandings?: PlacementView['groupRanks'];
};

export type { EngineStatus };
