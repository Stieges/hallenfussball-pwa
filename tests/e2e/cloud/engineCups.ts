/**
 * tests/e2e/cloud/engineCups.ts — EINZIGE Quelle für die "Engine-Cups" der Cloud-E2E (A-23,
 * übernimmt C3b-3a, S5): je schreibendem Test ein eigenes Turnier mit genau EINEM Spiel, dessen
 * Spalten (Ergebnis, Status, Uhr, `live_state`) nur die RPC `append_match_events` gesetzt hat.
 * `scripts/e2e-seed.ts` und die Tests lesen nur aus dieser Tabelle; `testData.ts` re-exportiert sie.
 *
 * Zeiten: `atOffsetMs` ist relativ zur SERVERZEIT des Seed-Laufs (`seedNow`, S3), immer <= 0 und
 * streng aufsteigend. Ereignis-IDs sind fest (`engineEventId`), damit ein Test den Seed-Stand
 * exakt wiedererkennt ("Seed verbraucht", `expectSeededEngineMatch`).
 */

import type { EventType } from '../../../src/core/match';
import { e2eUuid } from './e2eUuid';
import type { E2EUserKey } from './testData';

export type EngineCupForm = 'running' | 'finished' | 'untouched';

export interface EngineSeedEventSpec {
  /** Schlüssel innerhalb des Cups (ergibt mit dem Slug die feste Ereignis-ID). */
  key: string;
  type: EventType;
  /** Mannschaft des Ereignisses (Tor, Karte …); bei MATCH_START/MATCH_END weglassen. */
  side?: 'home' | 'away';
  /** Zeitpunkt relativ zur Serverzeit des Seed-Laufs (<= 0, streng aufsteigend je Cup). */
  atOffsetMs: number;
  payload?: Record<string, unknown>;
  /** Schlüssel des Zielereignisses (RETRACT/AMEND). */
  targetKey?: string;
}

export interface EngineCupSpec {
  slug: string;
  title: string;
  form: EngineCupForm;
  events: readonly EngineSeedEventSpec[];
  /** Erwarteter Stand der Spalten nach dem Seed. */
  expected: { status: 'scheduled' | 'running' | 'paused' | 'finished'; scoreA: number; scoreB: number };
  /** Zusätzliche Mitglieder (Rolle `collaborator`); der Owner ist immer Mitglied. */
  helper: boolean;
}

const START_OFFSET_MS = -60_000;
const GOAL_OFFSET_MS = -30_000;

const START: EngineSeedEventSpec = { key: 'start', type: 'MATCH_START', atOffsetMs: START_OFFSET_MS };
const GOAL_HOME: EngineSeedEventSpec = { key: 'goal-home', type: 'GOAL', side: 'home', atOffsetMs: GOAL_OFFSET_MS };

/** Standardform "running": Anpfiff vor 60 s, Tor Heim vor 30 s -> 1:0. */
const RUNNING_1_0 = [START, GOAL_HOME] as const;

function runningCup(slug: string, helper = true, events: readonly EngineSeedEventSpec[] = RUNNING_1_0, status: 'running' | 'paused' = 'running'): EngineCupSpec {
  return {
    slug,
    title: `Engine-Cup ${slug}`,
    form: 'running',
    events,
    // nach einem PAUSE setzt der Server `match_status` auf `paused` (match_event_log, Übergang running/PAUSE)
    expected: { status, scoreA: 1, scoreB: 0 },
    helper,
  };
}

/** Tor Heim mit Nr. 7 (fester Schlüssel `goal-home`), Grundlage für AMEND/RETRACT-Cups. */
const GOAL_HOME_NR7: EngineSeedEventSpec = { ...GOAL_HOME, payload: { playerNumber: 7 } };

/** Beendet 1:1: Tor Heim mit Nr. 7, Tor Gast ohne Nummer (Nachtrag nach Abpfiff, @FU-056). */
function finishedCup(slug: string): EngineCupSpec {
  return {
    slug,
    title: `Engine-Cup ${slug}`,
    form: 'finished',
    events: [
      START,
      { ...GOAL_HOME_NR7, atOffsetMs: -50_000 },
      { key: 'goal-away', type: 'GOAL', side: 'away', atOffsetMs: -40_000 },
      { key: 'end', type: 'MATCH_END', atOffsetMs: -20_000 },
    ],
    expected: { status: 'finished', scoreA: 1, scoreB: 1 },
    helper: true,
  };
}

/** Leibchen 2b-2: Cup mit gleicher Trikotfarbe (Blau gegen Blau); Monitor und Zuschauer-Seite legt der Seed an (`seedOneEngineCup`). */
export const E2E_LEIBCHEN_TRIKOT = '#1565C0';
export const E2E_LEIBCHEN_SHARE_CODES = { LEIBCHENA: 'E2ELBA', LEIBCHENB: 'E2ELBB', LEIBCHENC: 'E2ELBC', LEIBCHENLIVE: 'E2ELBL' } as const;
export type LeibchenCupSlug = keyof typeof E2E_LEIBCHEN_SHARE_CODES;
export const leibchenMonitorId = (slug: LeibchenCupSlug): string => e2eUuid(`monitor:engine-cup:${slug}:feld-1`);

function leibchenCup(slug: LeibchenCupSlug, form: 'untouched' | 'running'): EngineCupSpec {
  return form === 'running'
    ? runningCup(slug)
    : { slug, title: `Engine-Cup ${slug}`, form: 'untouched', events: [], expected: { status: 'scheduled', scoreA: 0, scoreB: 0 }, helper: true };
}

export const E2E_ENGINE_CUPS = [
  runningCup('TOR'),
  runningCup('FINISH'),
  runningCup('FINISHAUSGANG'),
  runningCup('A2'),
  runningCup('UNDO'),
  runningCup('SYNC'),
  runningCup('REJECT'),
  // C-SYNC Teil A: ein vom Server abgelehnter Eintrag ist sichtbar und lässt sich mit „Verstanden“ abhaken.
  runningCup('VERSTANDEN'),
  runningCup('RECONNECT'),
  // A-06l: Offline-Robustheit (WLAN ohne Internet, hängende Anfrage, Rückkehr aus dem Ruhezustand).
  runningCup('OFFLINEWLAN'),
  runningCup('HAENGT'),
  runningCup('RUHEZUSTAND'),
  // A-06m: genau einmal (@FU-010), Einzel-Ablehnung (@FU-011), Realtime unterbrochen (@FU-025), Tab-Wechsel.
  runningCup('DOPPELT'),
  runningCup('DOPPELTLIVE'),
  runningCup('TEILABLEHNUNG'),
  runningCup('ALLEDREI'),
  runningCup('REALTIME'),
  runningCup('TABWECHSEL'),
  runningCup('TABSCHNELL'),
  // @SL-168: „Verbinden“ im Kopf bei Netz ohne Durchkommen (der Test schreibt nichts, je Test ein eigener Cup).
  runningCup('KOPFVERBINDEN'),
  runningCup('KOPFNORMAL'),
  // A-07g: Neustart ohne Netz (@FU-007) -- die Einträge bleiben im Gerätespeicher, der Server wird nie erreicht.
  runningCup('NEUSTART'),
  runningCup('QUEUE', false),
  runningCup('AMEND', true, [START, GOAL_HOME_NR7]),
  // Zusätzlich eine Gelbe Karte VOR dem Tor: das Protokoll zeigt Zurückgenommenes nur im Zeitfenster
  // gezeigter wirksamer Einträge (U5, protocolEntries.takeRecent) -- ohne einen wirksamen Eintrag
  // bliebe es nach der Rücknahme leer ("Noch keine Ereignisse").
  runningCup('RETRACT', true, [START, { key: 'card-away', type: 'YELLOW_CARD', side: 'away', atOffsetMs: -40_000 }, GOAL_HOME_NR7]),
  runningCup('GELBROT'),
  // A-08g: Server-Nachweise (Schreibweg nur über Ereignisse, Nachtrag) und Spielplan-Lesen (@FU-087).
  runningCup('SCHREIBWEGLAUF'),
  runningCup('SPIELPLANOWNER'),
  // R5 PR 1 (@ZM-084, @FU-001): Sofort-Kanal – je Messung ein eigener Cup mit Monitor (monitor-sofort.cloud.spec.ts).
  runningCup('MONSOFORT'),
  runningCup('MONSCHLECHT'),
  // R5 PR 2 (@ZM-176, @ZM-084): Uhr am Monitor folgt der Cockpit-Uhr (monitor-sofort.cloud.spec.ts, Fall „Uhr“).
  runningCup('MONUHR'),
  // @ZM-139: Umschalten der Zählrichtung im laufenden Spiel – eigener Cup, weil der Test die Turnier-Einstellung ändert (parallele Läufe).
  runningCup('MONZAEHL'),
  // @ZM-182/@ZM-183/@ZM-184/@ZM-192: Zeitstrafe am Monitor und auf der Zuschauer-Seite über die echte Server-Antwort
  // (monitor-zeitstrafe.cloud.spec.ts); öffentlich mit festem Share-Code, der Test schaltet die Zuschauer-Schalter um.
  runningCup('MONZEITSTRAFE'),
  // @SL-047: Tor und Rücknahme ohne Netz, danach am Hallenmonitor über die echte Server-Antwort (ohne-netz-ruecknahme.cloud.spec.ts).
  runningCup('MONRUECKNAHME'),
  runningCup('SPIELPLANKANAL'),
  // @SL-147: Abpfiff mit Netz, „Spiel fortsetzen“ ohne Netz, danach wieder Netz (fortsetzen-pruefung.cloud.spec.ts).
  runningCup('FORTSETZENPRUEF'),
  // Leibchen 2b-2 (@SL-202, @SL-229, @SL-150, @ZM-200, @ZM-201): Blau gegen Blau, ein Feld-Monitor und die Zuschauer-Seite über einen festen Share-Code
  // (leibchen.cloud.spec.ts). A bestätigen, B Keine Leibchen, C fremdes Gerät hält das Feld, LIVE Nachtrag im laufenden Spiel.
  leibchenCup('LEIBCHENA', 'untouched'),
  leibchenCup('LEIBCHENB', 'untouched'),
  leibchenCup('LEIBCHENC', 'untouched'),
  leibchenCup('LEIBCHENLIVE', 'running'),
  runningCup('SPIELPLANHELFER'),
  // @AP-018, @AP-020: die Leitung hat die Uhr vor 23 s (seit dem Seed-Lauf) angehalten -- zwei Geräte zeigen Rahmen und „angehalten seit …“
  // aus demselben PAUSE-Ereignis (uhr-angehalten.cloud.spec.ts; der Test schreibt nichts).
  runningCup('UHRSTEHT', true, [START, GOAL_HOME, { key: 'pause', type: 'PAUSE', atOffsetMs: -23_000 }], 'paused'),
  finishedCup('SCHREIBWEG'),
  // @FU-084 (präzisiert 24.10.) / @FU-116 Z. 2: ein Tor nach dem Ende legt der Server zur Klärung ab -- der Test
  // hinterlässt einen Klärungseintrag und braucht deshalb ein eigenes Turnier (der Cup SCHREIBWEG bleibt unberührt).
  finishedCup('SCHREIBWEGENDE'),
  finishedCup('NACHTRAG'),
  // @AB-071 Zeile 2 (Vorsorge @ZM-180): Kein Spiel mehr; Abpfiff 20 s vor dem Seed-Lauf, die Tafel erscheint nie (arbeitsplatz-beendet.cloud.spec.ts; der Test schreibt nichts).
  finishedCup('ARBEITSPLATZENDE'),
  // B2b @TM-077, @TM-076, @LZ-029: ein offener Folgen-Hinweis (vom Test per Service-Role eingefügt) sperrt den Abschluss; die Liste führt zum Erledigen (folgenhinweise.cloud.spec.ts).
  finishedCup('FOLGENHINWEIS'),
  {
    slug: 'HELPERAMEND',
    title: 'Engine-Cup HELPERAMEND',
    form: 'finished',
    events: [
      START,
      { ...GOAL_HOME_NR7, atOffsetMs: -50_000 },
      { key: 'goal-away', type: 'GOAL', side: 'away', atOffsetMs: -40_000 },
      { key: 'end', type: 'MATCH_END', atOffsetMs: -20_000 },
    ],
    expected: { status: 'finished', scoreA: 1, scoreB: 1 },
    helper: true,
  },
  {
    slug: 'HELPERSTART',
    title: 'Engine-Cup HELPERSTART',
    form: 'untouched',
    events: [],
    expected: { status: 'scheduled', scoreA: 0, scoreB: 0 },
    helper: true,
  },
  {
    // A-08f3e2 (@FU-080): geplantes Spiel mit zwei Teams, auf Papier geleitet -- Direkteintrag im Spielplan.
    slug: 'DIREKTEINTRAG',
    title: 'Engine-Cup DIREKTEINTRAG',
    form: 'untouched',
    events: [],
    expected: { status: 'scheduled', scoreA: 0, scoreB: 0 },
    helper: false,
  },
  {
    // UR (@FU-080, @FU-065): geplantes Spiel, Olli trägt im Spielplan ein; das Protokoll nennt den Urheber, auch beim Helfer.
    slug: 'URHEBER',
    title: 'Engine-Cup URHEBER',
    form: 'untouched',
    events: [],
    expected: { status: 'scheduled', scoreA: 0, scoreB: 0 },
    helper: true,
  },
  {
    // A-08f3e3 Fixrunde 1 (I-4): Kopf-Hinweis bei 360 px; der Server bekommt nie einen Eintrag (abgefangen/abgelehnt).
    slug: 'KOPFHINWEIS',
    title: 'Engine-Cup KOPFHINWEIS',
    form: 'untouched',
    events: [],
    expected: { status: 'scheduled', scoreA: 0, scoreB: 0 },
    helper: false,
  },
  {
    slug: 'NSTART',
    title: 'Engine-Cup NSTART',
    form: 'untouched',
    events: [],
    expected: { status: 'scheduled', scoreA: 0, scoreB: 0 },
    helper: false,
  },
  {
    // Fixture für C3b-3b/C4 (kein Test darauf): Turniere mit AMEND- und RETRACT-Zeilen müssen
    // löschbar sein (FK target_event_id ON DELETE RESTRICT, 20260928_001:127).
    slug: 'LOESCHPROBE',
    title: 'Engine-Cup LOESCHPROBE',
    form: 'running',
    events: [
      START,
      { key: 'goal-home', type: 'GOAL', side: 'home', atOffsetMs: -50_000, payload: { playerNumber: 7 } },
      { key: 'amend', type: 'AMEND', atOffsetMs: -40_000, targetKey: 'goal-home', payload: { playerNumber: 8 } },
      { key: 'goal-away', type: 'GOAL', side: 'away', atOffsetMs: -30_000 },
      { key: 'retract', type: 'RETRACT', atOffsetMs: -20_000, targetKey: 'goal-away' },
    ],
    expected: { status: 'running', scoreA: 1, scoreB: 0 },
    helper: false,
  },
] as const satisfies readonly EngineCupSpec[];

/**
 * A-07d3: je ein laufendes Engine-Spiel für die drei Fälle von `abmelden-geraete.cloud.spec.ts`.
 * Jeder Fall hat sein EIGENES Konto als Eigentümer (siehe `E2E_ABMELDEN_OWNER`, `testData.ts`),
 * damit kein Fall die Sitzung eines anderen beendet. `E2E_ENGINE_CUPS` (Eigentümer `owner`) bleibt
 * unverändert.
 */
export const E2E_ABMELDEN_CUP_SLUGS = ['ABMELDEN1', 'ABMELDEN2', 'ABMELDEN3'] as const;
export type AbmeldenCupSlug = (typeof E2E_ABMELDEN_CUP_SLUGS)[number];
export const E2E_ABMELDEN_CUPS: readonly EngineCupSpec[] = E2E_ABMELDEN_CUP_SLUGS.map((slug) => runningCup(slug, false));
/** Eigentümer-Konto je Abmelde-Cup: ABMELDEN1 = AN-023, ABMELDEN2 = AN-024, ABMELDEN3 = FU-006. */
export const E2E_ABMELDEN_OWNER: Record<AbmeldenCupSlug, E2EUserKey> = {
  ABMELDEN1: 'abmelden',
  ABMELDEN2: 'abmeldenAn024',
  ABMELDEN3: 'abmeldenFu006',
};

export type EngineCupSlug = (typeof E2E_ENGINE_CUPS)[number]['slug'] | AbmeldenCupSlug;

export interface EngineCupIds {
  tournamentId: string;
  matchId: string;
  homeTeamId: string;
  awayTeamId: string;
  homeTeamName: string;
  awayTeamName: string;
}

export function engineCupIds(slug: EngineCupSlug): EngineCupIds {
  return {
    tournamentId: e2eUuid(`tournament:engine-cup:${slug}`),
    matchId: e2eUuid(`match:engine-cup:${slug}`),
    homeTeamId: e2eUuid(`team:engine-cup:${slug}:home`),
    awayTeamId: e2eUuid(`team:engine-cup:${slug}:away`),
    homeTeamName: `Heim ${slug}`,
    awayTeamName: `Gast ${slug}`,
  };
}

export function engineEventId(slug: EngineCupSlug, key: string): string {
  return e2eUuid(`event:engine-cup:${slug}:${key}`);
}

export function getEngineCup(slug: EngineCupSlug): EngineCupSpec {
  const cup = [...E2E_ENGINE_CUPS, ...E2E_ABMELDEN_CUPS].find((candidate) => candidate.slug === slug);
  if (!cup) {
    throw new Error(`Engine-Cup ${slug} ist nicht definiert.`);
  }
  return cup;
}

/** Seed-IDs aller Engine-Ereignisse eines Cups (für `expectSeededEngineMatch`, exakter Vergleich). */
export function engineCupSeedEventIds(slug: EngineCupSlug): string[] {
  return getEngineCup(slug).events.map((event) => engineEventId(slug, event.key));
}

export const ENGINE_CUP_SEED_NOW_START_OFFSET_MS = START_OFFSET_MS;

// =============================================================================
// ALTSPIEL-CUPS (S8): nur Fixtures für C3b-3b, Tests darauf folgen dort.
// =============================================================================

export const E2E_LEGACY_CUPS = [
  { slug: 'FERTIG', title: 'Altspiel-Cup Fertig', rawStatus: 'finished', scoreA: 3, scoreB: 1 },
  { slug: 'GHOST', title: 'Altspiel-Cup Ghost', rawStatus: 'running', scoreA: 1, scoreB: 0 },
] as const;
export type LegacyCupSlug = (typeof E2E_LEGACY_CUPS)[number]['slug'];

export function legacyCupIds(slug: LegacyCupSlug): EngineCupIds {
  return {
    tournamentId: e2eUuid(`tournament:legacy-cup:${slug}`),
    matchId: e2eUuid(`match:legacy-cup:${slug}`),
    homeTeamId: e2eUuid(`team:legacy-cup:${slug}:home`),
    awayTeamId: e2eUuid(`team:legacy-cup:${slug}:away`),
    homeTeamName: `Alt Heim ${slug}`,
    awayTeamName: `Alt Gast ${slug}`,
  };
}
