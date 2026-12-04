/**
 * anbieten (Plan PR-09 Task 9.4, Abschnitt 4d): Probelauf vor dem Anbieten von Rückgängig,
 * Wiederherstellen und Nachtragen -- ein reines Modul im Muster von `retractTargets.ts`.
 *
 * Grundsatz: die Oberfläche bietet eine Handlung nur an, wenn die Engine sie annimmt; sonst ist die
 * Taste gesperrt, und der Grund ist sichtbar. Der Probelauf ist `applyEvent` selbst. Ausnahme ist
 * eine bewusste Sperre über die Engine hinaus (`beendetKarteWechselGesperrt`, wartet auf F-18):
 * strenger als die Engine ist erlaubt, lockerer nie („angeboten ⇒ angenommen“).
 *
 * Wiederherstellen baut ein neues Ereignis gleichen Typs mit fester ID (`wiederherstellenId`), der
 * Rechenzeit und dem Abschnitt des Ziels und den Angaben aus `state.details` (Nummer).
 */
import { applyEvent } from '../applyEvent';
import type { EventDetails } from '../details';
import { ERROR_CODES } from '../types';
import type { Actor, EngineEvent, ErrorCode, EventType, MatchContext, MatchState } from '../types';
import { wiederherstellenId } from './wiederherstellenId';

/** Typen, die sich nachtragen und wiederherstellen lassen (die Ziele von Rückgängig mit Zähl- oder Listenwirkung). */
export type NachtragTyp =
  | 'GOAL'
  | 'OWN_GOAL'
  | 'FOUL'
  | 'YELLOW_CARD'
  | 'YELLOW_RED_CARD'
  | 'RED_CARD'
  | 'TIME_PENALTY'
  | 'SUBSTITUTION';

const NACHTRAG_TYPEN: ReadonlySet<EventType> = new Set<EventType>([
  'GOAL',
  'OWN_GOAL',
  'FOUL',
  'YELLOW_CARD',
  'YELLOW_RED_CARD',
  'RED_CARD',
  'TIME_PENALTY',
  'SUBSTITUTION',
]);

const TOR_TYPEN: ReadonlySet<EventType> = new Set<EventType>(['GOAL', 'OWN_GOAL']);
/** Vorläufig bis F-18 (Plan 4d, nicht Anforderung): nach dem Abpfiff gesperrt, obwohl die Engine ein Rückgängig der Turnierleitung annähme. */
const NACH_ABPFIFF_GESPERRT: ReadonlySet<EventType> = new Set<EventType>([
  'YELLOW_CARD',
  'YELLOW_RED_CARD',
  'RED_CARD',
  'TIME_PENALTY',
  'SUBSTITUTION',
]);

export type AnbietenAktion =
  | { art: 'rueckgaengig'; zielId: string }
  /** `rueckgaengigId` = ID des RETRACT-Ereignisses, das wiederhergestellt werden soll. */
  | { art: 'wiederherstellen'; rueckgaengigId: string }
  | { art: 'nachtragen'; typ: NachtragTyp; teamId: string; section: number; clockMs: number };

export type AnbietenGrund =
  | 'unbekanntesZiel'
  | 'schonZurueckgenommen'
  | 'schonWiederhergestellt'
  | 'nurTurnierleitung'
  | 'halbzeitpause'
  | 'entscheidungOffen'
  | 'pauseVorVerlaengerung'
  | 'regulaeresTorInVerlaengerung'
  | 'strafstossschiessen'
  | 'beendetKeineTore'
  | 'beendetKeinNeuerEintrag'
  /** Vorläufig bis F-18 (Plan 4d): Karte, Zeitstrafe, Wechsel nach dem Abpfiff. */
  | 'beendetKarteWechselGesperrt'
  | 'veralteterStand'
  | 'nichtErlaubt';

export type AnbietenErgebnis = { ok: true } | { ok: false; grund: AnbietenGrund };

function gesperrt(grund: AnbietenGrund): AnbietenErgebnis {
  return { ok: false, grund };
}

function eigenes(state: MatchState, id: string): EngineEvent | undefined {
  return Object.hasOwn(state.accepted, id) ? state.accepted[id] : undefined;
}

function angabenAlsPayload(state: MatchState, ziel: EngineEvent): Record<string, unknown> {
  const details: EventDetails = Object.hasOwn(state.details, ziel.id) ? state.details[ziel.id] : {};
  return { ...ziel.payload, ...details };
}

/** Das Ereignis, das die Engine für die Aktion prüft, samt Ziel; oder ein Sperrgrund, wenn schon der Bau scheitert. */
export function anbietenEreignis(
  state: MatchState,
  aktion: AnbietenAktion,
  akteur: Actor,
  jetzt: number,
): { ereignis: EngineEvent; ziel: EngineEvent | null } | AnbietenErgebnis {
  if (aktion.art === 'rueckgaengig') {
    const ziel = eigenes(state, aktion.zielId);
    if (ziel === undefined) {
      return gesperrt('unbekanntesZiel');
    }
    if (state.retracted.includes(ziel.id)) {
      return gesperrt('schonZurueckgenommen');
    }
    return {
      ziel,
      ereignis: {
        id: `probe-rueckgaengig-${ziel.id}`,
        type: 'RETRACT',
        actor: akteur,
        at: jetzt,
        section: state.section,
        clockMs: null,
        teamId: null,
        targetId: ziel.id,
        payload: {},
      },
    };
  }
  if (aktion.art === 'wiederherstellen') {
    const rueckgaengig = eigenes(state, aktion.rueckgaengigId);
    const ziel = rueckgaengig?.type === 'RETRACT' && rueckgaengig.targetId ? eigenes(state, rueckgaengig.targetId) : undefined;
    if (ziel === undefined || !NACHTRAG_TYPEN.has(ziel.type)) {
      return gesperrt('unbekanntesZiel');
    }
    const id = wiederherstellenId(aktion.rueckgaengigId);
    if (eigenes(state, id) !== undefined) {
      return gesperrt('schonWiederhergestellt');
    }
    return {
      ziel,
      ereignis: {
        id,
        type: ziel.type,
        actor: akteur,
        at: jetzt,
        section: ziel.section,
        clockMs: ziel.clockMs,
        teamId: ziel.teamId ?? null,
        payload: angabenAlsPayload(state, ziel),
      },
    };
  }
  return {
    ziel: null,
    ereignis: {
      id: 'probe-nachtragen',
      type: aktion.typ,
      actor: akteur,
      at: jetzt,
      section: aktion.section,
      clockMs: aktion.clockMs,
      teamId: aktion.teamId,
      payload: {},
    },
  };
}

function grundFuerAblehnung(state: MatchState, code: ErrorCode, ziel: EngineEvent | null): AnbietenGrund {
  const istTor = ziel !== null && TOR_TYPEN.has(ziel.type);
  switch (state.status) {
    case 'decision_pending':
      return 'entscheidungOffen';
    case 'shootout':
      return 'strafstossschiessen';
    case 'section_break':
      return state.phase === 'overtime' ? 'pauseVorVerlaengerung' : 'halbzeitpause';
    case 'finished':
      if (code === ERROR_CODES.FORBIDDEN_ACTOR) {
        return 'nurTurnierleitung';
      }
      return istTor && code === ERROR_CODES.INVALID_PAYLOAD ? 'beendetKeineTore' : 'beendetKeinNeuerEintrag';
    default:
      break;
  }
  if (code === ERROR_CODES.STALE_BASE) {
    return 'veralteterStand';
  }
  if (code === ERROR_CODES.ALREADY_RETRACTED) {
    return 'schonZurueckgenommen';
  }
  if (code === ERROR_CODES.INVALID_PAYLOAD && istTor && state.phase === 'overtime') {
    const tor = state.goals.find((goal) => goal.id === ziel.id);
    if (tor?.phase === 'regular') {
      return 'regulaeresTorInVerlaengerung';
    }
  }
  return 'nichtErlaubt';
}

/**
 * Bietet die Oberfläche die Aktion an? `{ ok: true }` nur, wenn `applyEvent` das Probe-Ereignis annimmt;
 * sonst `{ ok: false, grund }` mit einem Grund aus `AnbietenGrund`.
 */
export function anbieten(
  state: MatchState,
  ctx: MatchContext,
  aktion: AnbietenAktion,
  akteur: Actor,
  jetzt: number,
): AnbietenErgebnis {
  const probe = anbietenEreignis(state, aktion, akteur, jetzt);
  if ('ok' in probe) {
    return probe;
  }
  const ergebnis = applyEvent(state, probe.ereignis, ctx);
  if (ergebnis.status === 'rejected') {
    return gesperrt(grundFuerAblehnung(state, ergebnis.code, probe.ziel));
  }
  if (ergebnis.status === 'noop') {
    return gesperrt('nichtErlaubt');
  }
  if (aktion.art === 'rueckgaengig' && state.status === 'finished' && probe.ziel !== null && NACH_ABPFIFF_GESPERRT.has(probe.ziel.type)) {
    return gesperrt('beendetKarteWechselGesperrt');
  }
  return { ok: true };
}
