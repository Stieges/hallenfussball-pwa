/**
 * Tournament Importer Utility (US-005)
 *
 * Handles import of external tournament data from JSON and CSV formats.
 * FairScheduler constraints are NOT enforced - violations are only warnings.
 */

import {
  Tournament,
  Team,
  Match,
  ImportFormat,
  ImportValidationResult,
  ImportValidationError,
  ImportValidationWarning,
  FinalsPreset,
  TiebreakerMode,
  TiebreakerRoundKey,
  RefereeMode,
  FinalsRefereeMode,
} from '../types/tournament';
import { generateUniqueId } from './idGenerator';
import { parseTeamColors } from './importTeamColors';
import { importedHostFields } from './importHostTeams';
import { teamSlot, pendingSlot, matchSideTeamId } from '../core/models/matchSlot';
import type { MatchSlot } from '../core/models/schemas/MatchSlotSchema';
import { FILE_SOURCE_KEY, checkImportedFinalsPlan, parseFileSource, parseFinalsPhase, type FileSide } from './importFinalsPlan';
import { defaultPlacementLogic, withPointsAlwaysOn } from '../core/standings/placementDefaults';
import { localDateIso } from '../core/view/time';
import { IMPORT_SOURCE_COMPLETE, IMPORT_SOURCE_TEAMS_ONLY } from './importSource';
import {
  isTiebreakerMode,
  isTiebreakerRoundKey,
} from '../core/match/tiebreakDecision';


/** Feldnamen der Seiten im Dateiformat (Importvorlagen) – nicht das Spielmodell (dort `slotA/slotB`). */
const FILE_SIDE_KEY = { A: 'teamA', B: 'teamB' } as const;

/** Nur gesetzte Häkchen übernehmen. */
function optionalFlags<K extends string>(data: Record<string, unknown>, keys: readonly K[]): Partial<Record<K, boolean>> {
  return Object.fromEntries(keys.filter((key) => data[key] !== undefined).map((key) => [key, Boolean(data[key])])) as Partial<Record<K, boolean>>;
}

/** Platzwahl der Finalrunde (auch die leere Liste), nur als Liste ganzer Zahlen. */
function parsePlacements(value: unknown): { placements?: number[] } {
  return Array.isArray(value) && value.every((place) => Number.isInteger(place)) ? { placements: value as number[] } : {};
}

/**
 * Entscheidungsregeln je Runde (B-04c Fixrunde 3 / F3-1): nur Paare mit gültigem
 * Rundenschlüssel UND gültigem Regelwert werden übernommen; sonst `undefined`.
 */
function parseTiebreakerByRound(
  raw: unknown,
): Partial<Record<TiebreakerRoundKey, TiebreakerMode>> | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined;
  }
  const paare = Object.entries(raw).filter(
    (paar): paar is [TiebreakerRoundKey, TiebreakerMode] =>
      isTiebreakerRoundKey(paar[0]) && isTiebreakerMode(paar[1]),
  );
  return paare.length > 0 ? Object.fromEntries(paare) : undefined;
}

/** Eine nicht leere Zeichenkette (ohne Randleerzeichen) oder `undefined` – alles andere gilt als „fehlt“. */
function nonEmptyText(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const text = value.trim();
  return text === '' ? undefined : text;
}

/**
 * Main entry point for importing tournaments
 */
export function validateAndParseTournamentImport(
  content: string,
  format: ImportFormat
): ImportValidationResult {
  const errors: ImportValidationError[] = [];
  const warnings: ImportValidationWarning[] = [];

  try {
    if (format === 'json') {
      return parseJSONTournament(content);
    }
    // format === 'csv' - ImportFormat type only allows 'json' | 'csv'
    return parseCSVTeamsToTournament(content);
  } catch (error) {
    errors.push({
      code: 'PARSE_ERROR',
      field: 'content',
      message: error instanceof Error ? error.message : 'Unbekannter Fehler beim Parsen',
    });
    return { isValid: false, errors, warnings };
  }
}

/**
 * Parse JSON tournament data
 */
function parseJSONTournament(content: string): ImportValidationResult {
  const errors: ImportValidationError[] = [];
  const warnings: ImportValidationWarning[] = [];

  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    errors.push({
      code: 'JSON_PARSE_ERROR',
      field: 'content',
      message: 'Ungültiges JSON-Format',
    });
    return { isValid: false, errors, warnings };
  }

  if (typeof data !== 'object' || data === null) {
    errors.push({
      code: 'INVALID_STRUCTURE',
      field: 'content',
      message: 'JSON muss ein Objekt sein',
    });
    return { isValid: false, errors, warnings };
  }

  const json = data as Record<string, unknown>;

  // Validate required fields
  if (!json.title || typeof json.title !== 'string') {
    errors.push({
      code: 'MISSING_TITLE',
      field: 'title',
      message: 'Turniername ist erforderlich',
    });
  }

  if (!json.teams || !Array.isArray(json.teams) || json.teams.length === 0) {
    errors.push({
      code: 'MISSING_TEAMS',
      field: 'teams',
      message: 'Mindestens ein Team ist erforderlich',
    });
  }

  // @W1-042: Datum und Startzeit werden nie still ergänzt – fehlen sie, scheitert der Import mit Klartext
  const startDate = nonEmptyText(json.startDate) ?? nonEmptyText(json.date);
  const startTime = nonEmptyText(json.startTime) ?? nonEmptyText(json.timeSlot);
  if (startDate === undefined) {
    errors.push({
      code: 'MISSING_DATE',
      field: 'date',
      message: 'In der Datei fehlt das Turnierdatum',
    });
  }
  if (startTime === undefined) {
    errors.push({
      code: 'MISSING_START_TIME',
      field: 'startTime',
      message: 'In der Datei fehlt die Startzeit des Turniers',
    });
  }

  if (errors.length > 0 || startDate === undefined || startTime === undefined) {
    return { isValid: false, errors, warnings };
  }

  // Create ID mappings for teams and matches
  const teamIdMap = new Map<string, string>();
  const teams: Team[] = (json.teams as Array<Record<string, unknown>>).map((t, index) => {
    const oldId = String(t.id ?? `imported-${index}`);
    const newId = generateUniqueId();
    teamIdMap.set(oldId, newId);
    const name = String(t.name ?? `Team ${index + 1}`);

    return {
      id: newId,
      name,
      group: t.group ? String(t.group) : undefined,
      ...parseTeamColors(t.colors, name, index, errors),
    };
  });

  // @W1-043: eine ungültige Farbangabe wird genannt, nicht still weggelassen
  if (errors.length > 0) {
    return { isValid: false, errors, warnings };
  }

  // Parse matches if provided
  let matches: Match[] = [];
  if (json.matches && Array.isArray(json.matches)) {
    const rawMatches = json.matches as Array<Record<string, unknown>>;
    // A-12b: Verweise auf Spiele der Datei (`sourceX.match`) brauchen die neue Spiel-ID, deshalb vorab vergeben.
    const matchIdMap = new Map<string, string>();
    const newMatchIds = rawMatches.map((m) => {
      const newId = generateUniqueId();
      if (typeof m.id === 'string') { matchIdMap.set(m.id, newId); }
      return newId;
    });

    /** Eine Seite: Team-ID der Datei (A-03) ODER Herkunft (A-12b); beides oder keins ist ein Fehler. */
    const parseSide = (m: Record<string, unknown>, index: number, side: FileSide): MatchSlot | undefined => {
      const rawSource = m[FILE_SOURCE_KEY[side]];
      if (rawSource !== undefined) {
        if (m[FILE_SIDE_KEY[side]] !== undefined) {
          errors.push({
            code: 'AMBIGUOUS_SIDE',
            field: `matches[${index}].${FILE_SOURCE_KEY[side]}`,
            message: `Seite ${side} in Spiel ${index + 1} hat ein Team und eine Herkunft – nur eins von beiden ist erlaubt`,
          });
          return undefined;
        }
        const source = parseFileSource(rawSource, matchIdMap, { index, side }, errors);
        return source === undefined ? undefined : pendingSlot(source);
      }
      // A-03: Die Seiten eines Spiels sind Team-IDs aus der Datei, abgebildet auf die neuen Team-IDs.
      // Eine ID, die in der Teamliste fehlt, ist ein Fehler – ein Slot ohne Team ist nicht darstellbar.
      const teamId = teamIdMap.get(String(m[FILE_SIDE_KEY[side]]));
      if (teamId === undefined) {
        errors.push({
          code: 'UNKNOWN_TEAM',
          field: `matches[${index}].${FILE_SIDE_KEY[side]}`,
          message: `Team ${side} in Spiel ${index + 1} nicht gefunden`,
        });
        return undefined;
      }
      return teamSlot(teamId);
    };

    const parsed = rawMatches.map((m, index): Match | null => {
      const slotA = parseSide(m, index, 'A');
      const slotB = parseSide(m, index, 'B');
      if (slotA === undefined || slotB === undefined) {
        return null;
      }
      const phase = parseFinalsPhase(m.phase);

      return {
        id: newMatchIds[index],
        round: Number(m.round) || 1,
        field: Number(m.field) || 1,
        slot: m.slot ? Number(m.slot) : undefined,
        slotA,
        slotB,
        scoreA: m.scoreA !== undefined ? Number(m.scoreA) : undefined,
        scoreB: m.scoreB !== undefined ? Number(m.scoreB) : undefined,
        group: m.group ? String(m.group) : undefined,
        isFinal: Boolean(m.isFinal),
        finalType: m.finalType as Match['finalType'],
        label: m.label ? String(m.label) : undefined,
        ...(phase === undefined ? {} : { phase }),
      };
    });
    if (errors.length > 0) {
      return { isValid: false, errors, warnings };
    }
    matches = parsed.filter((m): m is Match => m !== null);

    // A-12b (@TM-013, @TM-002): eine fehlerhafte Herkunft in der Finalrunde wird nicht übernommen und nennt Spiel und Seite.
    const planErrors = checkImportedFinalsPlan(matches, teams);
    if (planErrors.length > 0) {
      return { isValid: false, errors: planErrors, warnings };
    }
  }

  // Check fairness warnings (non-blocking)
  const fairnessWarnings = checkFairnessWarnings(matches, teams);
  warnings.push(...fairnessWarnings);

  // Determine number of groups
  const groups = new Set(teams.filter(t => t.group).map(t => t.group));
  const numberOfGroups = groups.size || 1;

  // Parse location object
  const locationData = json.location as Record<string, unknown> | undefined;
  const location = locationData && typeof locationData === 'object'
    ? {
        name: String(locationData.name ?? 'Importierter Ort'),
        street: locationData.street ? String(locationData.street) : undefined,
        postalCode: locationData.postalCode ? String(locationData.postalCode) : undefined,
        city: locationData.city ? String(locationData.city) : undefined,
        country: locationData.country ? String(locationData.country) : undefined,
      }
    : { name: 'Importierter Ort' };

  // Parse contact info
  const contactData = json.contactInfo as Record<string, unknown> | undefined;
  const contactInfo = contactData && typeof contactData === 'object'
    ? {
        name: contactData.name ? String(contactData.name) : undefined,
        email: contactData.email ? String(contactData.email) : undefined,
        phone: contactData.phone ? String(contactData.phone) : undefined,
        website: contactData.website ? String(contactData.website) : undefined,
      }
    : undefined;

  // Parse placement logic or use defaults (ohne Liste: Voreinstellung BFV privat, @W2A-046, wie im Assistenten)
  const placementLogic = withPointsAlwaysOn(json.placementLogic && Array.isArray(json.placementLogic) // @W2A-084
    ? (json.placementLogic as Array<Record<string, unknown>>).map(p => ({
        id: String(p.id),
        label: String(p.label),
        enabled: Boolean(p.enabled),
      }))
    : undefined);

  // Parse point system
  const pointSystemData = json.pointSystem as Record<string, unknown> | undefined;
  const pointSystem = pointSystemData && typeof pointSystemData === 'object'
    ? {
        win: Number(pointSystemData.win ?? 3),
        draw: Number(pointSystemData.draw ?? 1),
        loss: Number(pointSystemData.loss ?? 0),
      }
    : { win: 3, draw: 1, loss: 0 };

  // Parse finals config
  const finalsConfigData = json.finalsConfig as Record<string, unknown> | undefined;
  const finalsConfig = finalsConfigData && typeof finalsConfigData === 'object'
    ? {
        preset: (finalsConfigData.preset as FinalsPreset | undefined) ?? 'none',
        // Fehlende Häkchen bleiben weg (Vorgabe „gleichzeitig“), statt als „nein“ gelesen zu werden
        ...optionalFlags(finalsConfigData, ['parallelSemifinals', 'parallelQuarterfinals', 'parallelRoundOf16']),
        ...parsePlacements(finalsConfigData.placements),
        tiebreaker: isTiebreakerMode(finalsConfigData.tiebreaker)
          ? finalsConfigData.tiebreaker
          : undefined,
        tiebreakerDuration:
          typeof finalsConfigData.tiebreakerDuration === 'number'
            ? finalsConfigData.tiebreakerDuration
            : undefined,
        tiebreakerByRound: parseTiebreakerByRound(finalsConfigData.tiebreakerByRound),
      }
    : undefined;

  // Parse legacy finals
  const finalsData = json.finals as Record<string, unknown> | undefined;
  const finals = finalsData && typeof finalsData === 'object'
    ? {
        final: Boolean(finalsData.final),
        thirdPlace: Boolean(finalsData.thirdPlace),
        fifthSixth: Boolean(finalsData.fifthSixth),
        seventhEighth: Boolean(finalsData.seventhEighth),
      }
    : { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false };

  // Parse referee config
  const refereeData = json.refereeConfig as Record<string, unknown> | undefined;
  const refereeConfig = refereeData && typeof refereeData === 'object'
    ? {
        mode: (refereeData.mode as RefereeMode | undefined) ?? 'none',
        numberOfReferees: refereeData.numberOfReferees ? Number(refereeData.numberOfReferees) : undefined,
        maxConsecutiveMatches: refereeData.maxConsecutiveMatches ? Number(refereeData.maxConsecutiveMatches) : undefined,
        refereeNames: refereeData.refereeNames as Record<number, string> | undefined,
        finalsRefereeMode: refereeData.finalsRefereeMode as FinalsRefereeMode | undefined,
      }
    : { mode: 'none' as const };

  // Determine import completeness
  const hasMatches = matches.length > 0;
  const externalSource = hasMatches ? IMPORT_SOURCE_COMPLETE : IMPORT_SOURCE_TEAMS_ONLY;

  // If JSON has complete match data, set status to 'published' (skip wizard/scheduler)
  // If only teams, set to 'draft' (needs wizard to generate schedule)
  const importStatus: Tournament['status'] = hasMatches ? 'published' : 'draft';

  // Build the tournament object
  const tournament: Tournament = {
    id: generateUniqueId(),
    status: importStatus,
    isExternal: true,
    externalSource,

    // Step 1: Sport & Type
    sport: (json.sport as Tournament['sport'] | undefined) ?? 'football',
    tournamentType: (json.tournamentType as Tournament['tournamentType'] | undefined) ?? 'classic',

    // Step 2: Mode & System
    mode: (json.mode as Tournament['mode'] | undefined) ?? 'classic',
    numberOfFields: json.numberOfFields ? Number(json.numberOfFields) : Math.max(1, ...matches.map(m => m.field)),
    numberOfTeams: teams.length,
    groupSystem: (json.groupSystem as Tournament['groupSystem'] | undefined) ?? (numberOfGroups > 1 ? 'groupsAndFinals' : 'roundRobin'),
    numberOfGroups,

    // Timing - Group Phase
    groupPhaseGameDuration: json.groupPhaseGameDuration ? Number(json.groupPhaseGameDuration) : 10,
    groupPhaseBreakDuration: json.groupPhaseBreakDuration ? Number(json.groupPhaseBreakDuration) : 2,
    gamePeriods: json.gamePeriods ? Number(json.gamePeriods) : 1,
    halftimeBreak: json.halftimeBreak ? Number(json.halftimeBreak) : 1,

    // Timing - Finals
    finalRoundGameDuration: json.finalRoundGameDuration ? Number(json.finalRoundGameDuration) : undefined,
    finalRoundBreakDuration: json.finalRoundBreakDuration ? Number(json.finalRoundBreakDuration) : undefined,
    breakBetweenPhases: json.breakBetweenPhases ? Number(json.breakBetweenPhases) : undefined,
    minRestSlots: json.minRestSlots ? Number(json.minRestSlots) : 1,

    // Placement & Points
    placementLogic,
    pointSystem,

    // Finals Configuration
    finalsConfig,
    finals,

    // Referee Configuration
    refereeConfig,

    // Bambini Settings
    isKidsTournament: Boolean(json.isKidsTournament),
    hideScoresForPublic: Boolean(json.hideScoresForPublic),
    hideRankingsForPublic: Boolean(json.hideRankingsForPublic),
    resultMode: (json.resultMode as Tournament['resultMode'] | undefined) ?? 'goals',

    // Step 3: Metadata
    title: String(json.title),
    ageClass: typeof json.ageClass === 'string' ? json.ageClass : '',
    date: nonEmptyText(json.date) ?? startDate,
    timeSlot: nonEmptyText(json.timeSlot) ?? startTime,
    startDate: nonEmptyText(json.startDate) ?? startDate,
    startTime: nonEmptyText(json.startTime) ?? startTime,
    location,
    organizer: json.organizer ? String(json.organizer) : undefined,
    contactInfo,

    // Step 4: Teams
    teams,
    ...importedHostFields(json, teamIdMap, teams), // @W4-034: Mannschaften des Veranstalters und Eröffnung

    // Generated data
    matches,

    // Timestamps
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // Add info warning about import
  warnings.push({
    code: 'EXTERNAL_IMPORT',
    message: 'Dieses Turnier wurde importiert. Schiedsrichter- und Pausenregeln wurden nicht geprüft.',
    severity: 'info',
  });

  return {
    isValid: true,
    errors,
    warnings,
    tournament,
  };
}

/**
 * Parse CSV with team list (simple format: Team,Gruppe)
 */
export function parseCSVTeamsToTournament(content: string): ImportValidationResult {
  const errors: ImportValidationError[] = [];
  const warnings: ImportValidationWarning[] = [];

  const lines = content.trim().split('\n').map(line => line.trim()).filter(line => line.length > 0);

  if (lines.length < 2) {
    errors.push({
      code: 'INSUFFICIENT_DATA',
      field: 'content',
      message: 'CSV muss mindestens eine Header-Zeile und ein Team enthalten',
    });
    return { isValid: false, errors, warnings };
  }

  // Parse header
  const header = lines[0].split(/[,;]/).map(h => h.trim().toLowerCase());
  const teamIndex = header.findIndex(h => h === 'team' || h === 'name' || h === 'teamname');
  const groupIndex = header.findIndex(h => h === 'gruppe' || h === 'group');

  if (teamIndex === -1) {
    errors.push({
      code: 'MISSING_HEADER',
      field: 'header',
      message: 'CSV muss eine Spalte "Team" oder "Name" enthalten',
    });
    return { isValid: false, errors, warnings };
  }

  // Parse teams
  const teams: Team[] = [];
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(/[,;]/).map(v => v.trim());
    const teamName = values[teamIndex];

    if (!teamName) {
      warnings.push({
        code: 'EMPTY_TEAM',
        field: `row[${i}]`,
        message: `Zeile ${i + 1} hat keinen Teamnamen`,
        severity: 'warning',
      });
      continue;
    }

    teams.push({
      id: generateUniqueId(),
      name: teamName,
      group: groupIndex !== -1 && values[groupIndex] ? values[groupIndex] : undefined,
    });
  }

  if (teams.length === 0) {
    errors.push({
      code: 'NO_TEAMS',
      field: 'content',
      message: 'Keine gültigen Teams gefunden',
    });
    return { isValid: false, errors, warnings };
  }

  // Determine groups
  const groups = new Set(teams.filter(t => t.group).map(t => t.group));
  const numberOfGroups = groups.size || 1;

  // Create tournament with teams only (no matches)
  const tournament: Tournament = {
    id: generateUniqueId(),
    status: 'draft',
    isExternal: true,
    externalSource: IMPORT_SOURCE_TEAMS_ONLY,

    title: `Importiertes Turnier (${teams.length} Teams)`,
    sport: 'football',
    tournamentType: 'classic',
    mode: 'classic',

    teams,
    numberOfTeams: teams.length,
    numberOfFields: 1,
    numberOfGroups,
    groupSystem: numberOfGroups > 1 ? 'groupsAndFinals' : 'roundRobin',

    date: localDateIso(),
    timeSlot: '09:00',
    startDate: localDateIso(),
    startTime: '09:00',
    groupPhaseGameDuration: 10,
    groupPhaseBreakDuration: 2,

    location: { name: '' },
    ageClass: '',

    matches: [], // No matches from CSV

    isKidsTournament: false,
    hideScoresForPublic: false,
    hideRankingsForPublic: false,
    resultMode: 'goals',
    pointSystem: { win: 3, draw: 1, loss: 0 },
    placementLogic: defaultPlacementLogic(),
    finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false },

    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  warnings.push({
    code: 'CSV_TEAMS_ONLY',
    message: 'CSV enthält nur Teams. Der Spielplan muss manuell erstellt oder generiert werden.',
    severity: 'info',
  });

  warnings.push({
    code: 'EXTERNAL_IMPORT',
    message: 'Dieses Turnier wurde importiert.',
    severity: 'info',
  });

  return {
    isValid: true,
    errors,
    warnings,
    tournament,
  };
}

/**
 * Check for fairness warnings (non-blocking)
 * These are informational only - FairScheduler constraints are NOT enforced
 */
export function checkFairnessWarnings(matches: Match[], teams: Team[]): ImportValidationWarning[] {
  const warnings: ImportValidationWarning[] = [];

  if (matches.length === 0) {
    return warnings;
  }

  // Check for consecutive matches per team
  const teamMatches = new Map<string, number[]>();

  matches.forEach((match, index) => {
    for (const teamId of [matchSideTeamId(match, 'A'), matchSideTeamId(match, 'B')]) {
      if (teamId === undefined) { continue; } // offene Seite: kein Team
      teamMatches.set(teamId, [...(teamMatches.get(teamId) ?? []), index]);
    }
  });

  // Check for back-to-back matches
  for (const [teamId, matchIndices] of teamMatches) {
    const team = teams.find(t => t.id === teamId);
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- Empty name should use teamId
    const teamName = team?.name || teamId;

    for (let i = 1; i < matchIndices.length; i++) {
      if (matchIndices[i] - matchIndices[i - 1] === 1) {
        warnings.push({
          code: 'CONSECUTIVE_MATCHES',
          message: `${teamName} hat aufeinanderfolgende Spiele (${matchIndices[i - 1] + 1} und ${matchIndices[i] + 1})`,
          severity: 'warning',
        });
      }
    }
  }

  // Check for teams playing against themselves
  for (const match of matches) {
    const idA = matchSideTeamId(match, 'A');
    if (idA !== undefined && idA === matchSideTeamId(match, 'B')) {
      const team = teams.find(t => t.id === idA);
      warnings.push({
        code: 'SELF_MATCH',
        // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- Empty name should use teamId
        message: `Team "${team?.name || idA}" spielt gegen sich selbst`,
        severity: 'warning',
      });
    }
  }

  // Check match count distribution
  const matchCounts = new Map<string, number>();
  for (const match of matches) {
    for (const teamId of [matchSideTeamId(match, 'A'), matchSideTeamId(match, 'B')]) {
      if (teamId !== undefined) { matchCounts.set(teamId, (matchCounts.get(teamId) ?? 0) + 1); }
    }
  }

  const counts = Array.from(matchCounts.values());
  const minMatches = Math.min(...counts);
  const maxMatches = Math.max(...counts);

  if (maxMatches - minMatches > 2) {
    warnings.push({
      code: 'UNEVEN_MATCH_DISTRIBUTION',
      message: `Ungleichmäßige Spielverteilung: Teams haben zwischen ${minMatches} und ${maxMatches} Spiele`,
      severity: 'warning',
    });
  }

  return warnings;
}

/**
 * Detect import format from file extension or content
 */
export function detectImportFormat(filename: string, content: string): ImportFormat | null {
  const ext = filename.toLowerCase().split('.').pop();

  if (ext === 'json') {return 'json';}
  if (ext === 'csv') {return 'csv';}

  // Try to detect from content
  const trimmed = content.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return 'json';
  }
  if (trimmed.includes(',') || trimmed.includes(';')) {
    return 'csv';
  }

  return null;
}
