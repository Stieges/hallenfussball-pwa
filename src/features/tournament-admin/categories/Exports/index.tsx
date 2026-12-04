/**
 * ExportsCategory - Export and Backup Functions
 *
 * Central hub for all export and backup/restore functionality.
 * Implements PDF export using existing pdfExporter, JSON backup/restore.
 *
 * @see docs/concepts/TOURNAMENT-ADMIN-CENTER-KONZEPT-v1.2.md Section 5.3
 */

import { CSSProperties, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../../design-tokens';
import { CategoryPage, CollapsibleSection } from '../shared';
import { PDFExportDialog } from '../../../../components/dialogs/PDFExportDialog';
import { useCan } from '../../../auth/hooks/useCan';
import { RightSlot } from '../../components/RightSlot';
import { useTournamentClosed } from '../../../../hooks/useTournamentClosed';
import { TournamentClosedHint } from '../../../../components/ui/molecules/TournamentClosedHint';
import { generateFullSchedule } from '../../../../core/generators';
import { calculateStandingsPerGroup, eventsForMatch, type EngineEventsById } from '../../../../utils/calculations';
import { cardKindOf } from '../../../../utils/cardKind';
import { useMatchEngineContextOptional } from '../../../../features/match-engine/useMatchEngineContext';
import { loadEngineEventsForExport } from '../../../../features/match-engine/loadEngineEventsForExport';
import { captureFeatureError } from '../../../../lib/sentry';
import type { Match, Tournament } from '../../../../types/tournament';
import { slotLabel } from '../../../../core/models/slotLabel';
import { matchInvolvesTeam, matchSideTeamId } from '../../../../core/models/matchSlot';
import type { MatchUpdate } from '../../../../core/models/types';
import { useMatchEntryGuard } from '../../../../hooks/useMatchEntryGuard';
import { keepResultsOnRestore } from './restoreKeepingResults';
import { exportStatisticsToPDF } from '../../../../lib/pdfStatisticsExporter';
import i18next from 'i18next';
import { exportMinute } from './exportMinute';
import { minutenRegelnOf } from '../../../../core/view/tournamentView';

// =============================================================================
// PROPS
// =============================================================================

interface ExportsCategoryProps {
  tournamentId: string;
  tournament: Tournament;
  onTournamentUpdate: (tournament: Tournament) => void | Promise<void>;
  /** A-08f3e4: ungenutzt -- Wiederherstellen schreibt keine Ergebnisse mehr gezielt (@FU-091, F2); Weiterleitung entfällt mit dem Aufräumen. */
  onMatchesUpdate?: (updates: MatchUpdate[]) => void;
}

// =============================================================================
// STYLES
// =============================================================================

const styles = {
  optionGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: cssVars.spacing.sm,
    marginBottom: cssVars.spacing.md,
  } as CSSProperties,

  label: {
    fontSize: cssVars.fontSizes.labelSm,
    color: cssVars.colors.textSecondary,
    marginBottom: cssVars.spacing.xs,
  } as CSSProperties,

  select: {
    padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`,
    background: cssVars.colors.inputBg,
    border: `1px solid ${cssVars.colors.borderControl}`,
    borderRadius: cssVars.borderRadius.md,
    color: cssVars.colors.textPrimary,
    fontSize: cssVars.fontSizes.bodyMd,
    width: '100%',
  } as CSSProperties,

  checkboxGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: cssVars.spacing.xs,
  } as CSSProperties,

  checkbox: {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.sm,
    fontSize: cssVars.fontSizes.bodySm,
    color: cssVars.colors.textPrimary,
    cursor: 'pointer',
  } as CSSProperties,

  button: {
    padding: `${cssVars.spacing.sm} ${cssVars.spacing.lg}`,
    background: cssVars.colors.primary,
    border: 'none',
    borderRadius: cssVars.borderRadius.md,
    color: cssVars.colors.onPrimary,
    fontSize: cssVars.fontSizes.bodyMd,
    fontWeight: cssVars.fontWeights.medium,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
    marginTop: cssVars.spacing.md,
  } as CSSProperties,

  buttonDisabled: {
    opacity: 0.6,
    cursor: 'not-allowed',
  } as CSSProperties,

  dropZone: {
    padding: cssVars.spacing.xl,
    border: `2px dashed ${cssVars.colors.borderControl}`,
    borderRadius: cssVars.borderRadius.lg,
    textAlign: 'center',
    color: cssVars.colors.textMuted,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  } as CSSProperties,

  dropZoneActive: {
    borderColor: cssVars.colors.primary,
    background: cssVars.colors.primarySubtle,
  } as CSSProperties,

  warning: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: cssVars.spacing.sm,
    padding: cssVars.spacing.md,
    background: cssVars.colors.warningSubtle,
    border: `1px solid ${cssVars.colors.warningBorder}`,
    borderRadius: cssVars.borderRadius.md,
    fontSize: cssVars.fontSizes.bodySm,
    color: cssVars.colors.warning,
    marginTop: cssVars.spacing.md,
  } as CSSProperties,

  success: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: cssVars.spacing.sm,
    padding: cssVars.spacing.md,
    background: cssVars.colors.successLight,
    border: `1px solid ${cssVars.colors.success}`,
    borderRadius: cssVars.borderRadius.md,
    fontSize: cssVars.fontSizes.bodySm,
    color: cssVars.colors.success,
    marginTop: cssVars.spacing.md,
  } as CSSProperties,

  badge: {
    display: 'inline-block',
    padding: `${cssVars.spacing.xs} ${cssVars.spacing.md}`,
    background: cssVars.colors.primarySubtle,
    color: cssVars.colors.primary,
    borderRadius: cssVars.borderRadius.full,
    fontSize: cssVars.fontSizes.labelSm,
    fontWeight: cssVars.fontWeights.medium,
    marginTop: cssVars.spacing.sm,
  } as CSSProperties,

  hiddenInput: {
    display: 'none',
  } as CSSProperties,
} as const;

// =============================================================================
// COMPONENT
// =============================================================================

export function ExportsCategory({
  tournament,
  onTournamentUpdate,
}: ExportsCategoryProps) {
  const { t } = useTranslation('admin');
  const canNotice = useCan('tournamentSettings', tournament.id, { openAfterClose: true }); // A-11 @ZM-019: Aushang nur mit Turniereinstellungen; bleibt nach dem Abschluss (druckt den Link der öffentlichen Ansicht, schreibt nichts, @LZ-037 Z. 5)
  const canFinal = useCan('writeMatchData', tournament.id, { openAfterClose: true }); // @DR-048: Leitung, Co-Admin und Helfer; druckt nur
  const closed = useTournamentClosed(tournament.id); // R3-3 (@LZ-036): Wiederherstellen überschriebe ein abgeschlossenes Turnier
  const { t: tSport } = useTranslation('sport');
  const { t: tTournament } = useTranslation('tournament');
  // F3b2 (M8/U1): EIN Lauf beim Klick auf "Exportieren" statt eines Dauer-Abos -- s.
  // loadEngineEventsForExport. Kein eigener State: jeder Export-Knopf laedt sich seine eigene
  // frische Karte, damit ein Export direkt nach App-Start (Cockpit nie geoeffnet) nicht still
  // ohne Engine-Ereignisse liefert.
  const matchEngineContext = useMatchEngineContextOptional();
  const entryGuard = useMatchEntryGuard(); // A-08f3e4 (@FU-091)
  // State
  const [showPDFDialog, setShowPDFDialog] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Export Settings
  const [exportFormat, setExportFormat] = useState<'csv' | 'json'>('csv');
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);

  // Initialize selected teams with all teams once tournament loads
  useEffect(() => {
    if (tournament.teams.length > 0 && selectedTeamIds.length === 0) {
      setSelectedTeamIds(tournament.teams.map(t => t.id));
    }
  }, [tournament.teams, selectedTeamIds.length]); // Only run when teams change

  const [selectedEventTypes, setSelectedEventTypes] = useState<string[]>([
    'GOAL', 'YELLOW_CARD', 'RED_CARD', 'TIME_PENALTY', 'SUBSTITUTION'
  ]);

  // Generate schedule and standings for PDF export
  const schedule = useMemo(() => {
    return generateFullSchedule(tournament);
  }, [tournament]);

  const standings = useMemo(() => {
    return calculateStandingsPerGroup(tournament);
  }, [tournament]);

  // Backup download handler
  const handleBackupDownload = useCallback(() => {
    try {
      setIsExporting(true);
      setExportError(null);

      // Create backup data
      const backupData = {
        version: '1.0',
        exportedAt: new Date().toISOString(),
        tournament: tournament,
      };

      // Create and download file
      const blob = new Blob([JSON.stringify(backupData, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${tournament.title.replace(/[^a-zA-Z0-9]/g, '_')}_backup_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setExportSuccess(t('exports.backupSuccess'));
      setTimeout(() => setExportSuccess(null), 3000);
    } catch (error) {
      console.error('Backup download failed:', error);
      setExportError(t('exports.backupError'));
    } finally {
      setIsExporting(false);
    }
  }, [tournament, t]);

  // Restore handler
  const handleRestore = useCallback(
    async (file: File) => {
      try {
        setIsExporting(true);
        setExportError(null);

        const text = await file.text();
        const data = JSON.parse(text) as { version?: string; tournament?: Tournament };

        // Validate backup data
        if (!data.tournament?.id) {
          throw new Error(t('exports.invalidBackupFormat'));
        }

        // Create automatic backup before restore
        const preRestoreBackup = {
          version: '1.0',
          exportedAt: new Date().toISOString(),
          tournament: tournament,
          note: 'Auto-Backup vor Wiederherstellung',
        };
        const preRestoreBlob = new Blob([JSON.stringify(preRestoreBackup, null, 2)], {
          type: 'application/json',
        });
        const preRestoreUrl = URL.createObjectURL(preRestoreBlob);
        const preRestoreLink = document.createElement('a');
        preRestoreLink.href = preRestoreUrl;
        preRestoreLink.download = `${tournament.title.replace(/[^a-zA-Z0-9]/g, '_')}_pre_restore_${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(preRestoreLink);
        preRestoreLink.click();
        document.body.removeChild(preRestoreLink);
        URL.revokeObjectURL(preRestoreUrl);

        // Apply restored data (keep the current tournament ID). A-08f3e4 (@FU-091): Ergebnisse von Spielen mit Einträgen
        // bleiben (F2: bei Konto-Turnieren alle), Hinweis mit Anzahl; Spielplan-/Turnierdaten wie bisher über das Speichern.
        const { restored, keptCount, serverLedCount } = keepResultsOnRestore(tournament, { ...data.tournament, id: tournament.id, updatedAt: new Date().toISOString() },
          await entryGuard.read(tournament), entryGuard.isGuest);
        await onTournamentUpdate(restored);
        if (keptCount > 0) { entryGuard.notify(tTournament('schedule.entriesGuard.restoreKept', { count: keptCount })); }
        if (serverLedCount > 0) { entryGuard.notify(tTournament('schedule.entriesGuard.restoreServerLed')); } // F-c
        setExportSuccess(t('exports.restoreSuccess'));
        setTimeout(() => setExportSuccess(null), 3000);
      } catch (error) {
        console.error('Restore failed:', error);
        setExportError(
          error instanceof Error
            ? t('exports.errorWithMessage', { message: error.message })
            : t('exports.restoreError')
        );
      } finally {
        setIsExporting(false);
      }
    },
    [tournament, onTournamentUpdate, entryGuard, t, tTournament]
  );

  // File input change handler
  const handleFileSelect = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (file) {
        void handleRestore(file);
      }
      // Reset input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    },
    [handleRestore]
  );

  // Drag and drop handlers
  const handleDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      setIsDragOver(false);

      const file = event.dataTransfer.files[0];
       
      if (file?.type === 'application/json') {
        void handleRestore(file);
      } else {
        setExportError(t('exports.selectJsonOnly'));
      }
    },
    [handleRestore, t]
  );

  // Click on drop zone
  const handleDropZoneClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  // F3b2 (M8/U1): EIN Lauf beim Klick auf "Exportieren" (ensureMatch/Sammelabfrage/catchUpLoaded/
  // Lesen, s. loadEngineEventsForExport) statt eines Dauer-Abos. Wirft der Lauf, faengt der
  // Aufrufer das selbst (bestehender exportError-Pfad) -- kein stiller Teil-Export.
  const loadEngineEvents = useCallback(async (): Promise<EngineEventsById> => {
    try {
      if (!matchEngineContext) {
        throw new Error('Kein Engine-Kontext verfügbar.');
      }
      return await loadEngineEventsForExport(tournament, matchEngineContext);
    } catch (error) {
      const normalizedError = error instanceof Error ? error : new Error(String(error));
      captureFeatureError(normalizedError, 'tournament', 'loadEngineEventsForExport');
      throw normalizedError;
    }
  }, [matchEngineContext, tournament]);

  return (
    <CategoryPage
      icon="📤"
      title={t('exports.title')}
      description={t('exports.description')}
    >
      {/* Spielplan als PDF (@DR-029: steht oben) */}
      <CollapsibleSection icon="📄" title={t('exports.summaryTitle')} defaultOpen>
        <p style={{ color: cssVars.colors.textSecondary, marginBottom: cssVars.spacing.md }}>
          {t('exports.summaryDescription')}
        </p>
        <button style={styles.button} onClick={() => setShowPDFDialog(true)}>
          {t('exports.createPdf')}
        </button>
      </CollapsibleSection>

      {/* Game Events Export */}
      <CollapsibleSection icon="📋" title={t('exports.eventsTitle')}>
        <p style={{ color: cssVars.colors.textSecondary, marginBottom: cssVars.spacing.md }}>
          {t('exports.eventsDescription')}
        </p>

        {/* Format Selection */}
        <div style={styles.optionGroup}>
          <label style={styles.label}>{t('exports.format')}</label>
          <div style={{ display: 'flex', gap: cssVars.spacing.md }}>
            <label style={styles.checkbox}>
              <input
                type="radio"
                name="exportFormat"
                checked={exportFormat === 'csv'}
                onChange={() => setExportFormat('csv')}
              />
              {t('exports.formatCsv')}
            </label>
            <label style={styles.checkbox}>
              <input
                type="radio"
                name="exportFormat"
                checked={exportFormat === 'json'}
                onChange={() => setExportFormat('json')}
              />
              {t('exports.formatJson')}
            </label>
          </div>
        </div>

        {/* Event Types Selection */}
        <div style={styles.optionGroup}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: cssVars.spacing.xs }}>
            <label style={{ ...styles.label, marginBottom: 0 }}>{t('exports.events')}</label>
            <div style={{ display: 'flex', gap: cssVars.spacing.sm }}>
              <button
                type="button"
                style={{ ...styles.badge, border: 'none', cursor: 'pointer', fontSize: cssVars.fontSizes.labelSm }}
                onClick={() => setSelectedEventTypes(['GOAL', 'YELLOW_CARD', 'RED_CARD', 'TIME_PENALTY', 'SUBSTITUTION'])}
              >
                {t('exports.all')}
              </button>
              <button
                type="button"
                style={{ ...styles.badge, background: cssVars.colors.background, border: `1px solid ${cssVars.colors.borderControl}`, cursor: 'pointer', fontSize: cssVars.fontSizes.labelSm }}
                onClick={() => setSelectedEventTypes([])}
              >
                {t('exports.none')}
              </button>
            </div>
          </div>
          <div style={styles.checkboxGroup}>
            {[
              { id: 'GOAL', label: t('exports.goals') },
              { id: 'YELLOW_CARD', label: t('exports.yellowCards') },
              { id: 'RED_CARD', label: t('exports.redCards') },
              { id: 'TIME_PENALTY', label: t('exports.timePenalties') },
              { id: 'SUBSTITUTION', label: t('exports.substitutions') },
            ].map((type) => (
              <label key={type.id} style={styles.checkbox}>
                <input
                  type="checkbox"
                  checked={selectedEventTypes.includes(type.id)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedEventTypes([...selectedEventTypes, type.id]);
                    } else {
                      setSelectedEventTypes(selectedEventTypes.filter((t) => t !== type.id));
                    }
                  }}
                />
                {type.label}
              </label>
            ))}
          </div>
        </div>

        {/* Teams Selection (Multi-Select) */}
        <div style={styles.optionGroup}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: cssVars.spacing.xs }}>
            <label style={{ ...styles.label, marginBottom: 0 }}>{t('exports.teamsFilter')}</label>
            <div style={{ display: 'flex', gap: cssVars.spacing.sm }}>
              <button
                type="button"
                style={{ ...styles.badge, border: 'none', cursor: 'pointer', fontSize: cssVars.fontSizes.labelSm }}
                onClick={() => setSelectedTeamIds(tournament.teams.map(t => t.id))}
              >
                {t('exports.all')}
              </button>
              <button
                type="button"
                style={{ ...styles.badge, background: cssVars.colors.background, border: `1px solid ${cssVars.colors.borderControl}`, cursor: 'pointer', fontSize: cssVars.fontSizes.labelSm }}
                onClick={() => setSelectedTeamIds([])}
              >
                {t('exports.none')}
              </button>
            </div>
          </div>

          <div style={{
            maxHeight: '150px',
            overflowY: 'auto',
            border: `1px solid ${cssVars.colors.border}`,
            borderRadius: cssVars.borderRadius.md,
            padding: cssVars.spacing.sm,
            background: cssVars.colors.inputBg
          }}>
            {tournament.teams.length === 0 && <span style={{ color: cssVars.colors.textMuted, fontSize: cssVars.fontSizes.bodySm }}>{t('exports.noTeams')}</span>}
            {tournament.teams.map((team) => (
              <label key={team.id} style={{ ...styles.checkbox, marginBottom: 4 }}>
                <input
                  type="checkbox"
                  checked={selectedTeamIds.includes(team.id)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedTeamIds([...selectedTeamIds, team.id]);
                    } else {
                      setSelectedTeamIds(selectedTeamIds.filter((id) => id !== team.id));
                    }
                  }}
                />
                {team.name}
              </label>
            ))}
          </div>
          <div style={{ fontSize: cssVars.fontSizes.labelSm, color: cssVars.colors.textMuted, marginTop: 4 }}>
            {t('exports.selectedCount', { selected: selectedTeamIds.length, total: tournament.teams.length })}
          </div>
        </div>

        <button
          style={{
            ...styles.button,
            ...(isExporting ? styles.buttonDisabled : {})
          }}
          onClick={() => {
            const runEventsExport = async () => {
              try {
                setIsExporting(true);
                setExportError(null); // Clear previous errors

                // F3b2 (M8/U1): EIN frischer Lauf je Klick statt eines Dauer-Abos.
                const engineEventsById = await loadEngineEvents();

                const getTeamName = (id?: string) => tournament.teams.find(t => t.id === id)?.name ?? 'Unbekannt';
                const slotContext = { teams: tournament.teams, matches: tournament.matches, groups: tournament.groups };

                // Filter Matches Logic: Include if AT LEAST ONE selected team is involved
                // If no teams are selected, effectively exporting nothing (unless we want 'All' logic when empty? Typically explicit selection implies restriction)
                // Correction: If selectedTeamIds is empty, we export nothing. User must select teams. (Or default to all initially)

                const matchesToExport = tournament.matches.filter(m => {
                  if (selectedTeamIds.length === 0) {return false;}
                  return selectedTeamIds.some(teamId => matchInvolvesTeam(m, teamId));
                });

                if (matchesToExport.length === 0) {
                  setExportError(t('exports.noMatchesFound'));
                  setIsExporting(false);
                  return;
                }

                // Collect Data - Improved JSON structure with metadata
                interface ExportEventItem {
                  matchId: string;
                  round: number;
                  homeTeam: { id: string | null; name: string };
                  guestTeam: { id: string | null; name: string };
                  minute: number | string;
                  type: string;
                  team: { id?: string; name: string };
                  playerNumber?: number;
                  // Structured details instead of string
                  scoreAfter?: { home: number; away: number };
                  assists?: number[];
                  penaltyDuration?: number;
                  playersIn?: number[];
                  playersOut?: number[];
                  /** F3b2 (Ruling PC30): 'YELLOW' | 'YELLOW_RED' | 'RED', nur bei Karten gesetzt. */
                  cardType?: string;
                }
                const exportData: ExportEventItem[] = [];
                const csvRows: string[] = [];

                // Summary counters for JSON export
                const summary = {
                  totalEvents: 0,
                  goals: 0,
                  yellowCards: 0,
                  yellowRedCards: 0,
                  redCards: 0,
                  timePenalties: 0,
                  substitutions: 0,
                };

                matchesToExport.forEach(match => {
                  const homeTeamName = slotLabel(match.slotA, slotContext);
                  const guestTeamName = slotLabel(match.slotB, slotContext);

                  // Filter Events Logic
                  const relevantEvents = eventsForMatch(match, engineEventsById).filter(e => selectedEventTypes.includes(e.type));
                  const sortedEvents = [...relevantEvents].sort((a, b) => a.timestampSeconds - b.timestampSeconds);
                  const minutenRegeln = minutenRegelnOf(match, tournament);

                  sortedEvents.forEach(event => {
                    let details = '';
                    let eventTypeLabel = event.type as string;
                    let player = event.payload.playerNumber ? `#${event.payload.playerNumber}` : '';
                    const teamName = getTeamName(event.payload.teamId);
                    // @SL-022: Ein Eigentor nennt in der CSV-Zeile das schiessende Team (ownGoalTeamId); die Zaehlung bleibt beim beguenstigten Team.
                    const csvTeamName = event.type === 'GOAL' && event.payload.ownGoal
                      ? getTeamName(event.payload.ownGoalTeamId)
                      : teamName;

                    // F3b2 (Ruling PC30): Gelb-Rot NUR ueber cardKindOf unterscheiden.
                    const cardKind = cardKindOf(event);

                    // Update summary counters
                    summary.totalEvents++;
                    if (event.type === 'GOAL') {summary.goals++;}
                    else if (event.type === 'YELLOW_CARD') {summary.yellowCards++;}
                    else if (event.type === 'RED_CARD' && cardKind === 'YELLOW_RED') {summary.yellowRedCards++;}
                    else if (event.type === 'RED_CARD') {summary.redCards++;}
                    else if (event.type === 'TIME_PENALTY') {summary.timePenalties++;}
                    else if (event.type === 'SUBSTITUTION') {summary.substitutions++;}

                    // Formatting details for CSV
                    if (event.type === 'GOAL') {
                      // @SL-022 / Befund C-EXPORT-EIGENTOR-ALS-TOR: Eigentor ist eine eigene Art, nicht „Tor“.
                      eventTypeLabel = event.payload.ownGoal ? 'Eigentor' : 'Tor';
                      details = `Stand: ${event.scoreAfter.home}:${event.scoreAfter.away}`;
                      if (event.payload.assists && event.payload.assists.length > 0) {
                        details += ` (Vorlage: ${event.payload.assists.map(a => '#' + a).join(', ')})`;
                      }
                    } else if (event.type === 'YELLOW_CARD') {
                      eventTypeLabel = 'Gelbe Karte';
                    } else if (event.type === 'RED_CARD') {
                      eventTypeLabel = cardKind === 'YELLOW_RED' ? t('exports.eventYellowRedCard') : t('exports.eventRedCard');
                    } else if (event.type === 'TIME_PENALTY') {
                      eventTypeLabel = tSport('events.timePenalty');
                      details = `${event.payload.penaltyDuration ?? 120}s`;
                    } else if (event.type === 'SUBSTITUTION') {
                      eventTypeLabel = 'Wechsel';
                      const inPlayers = event.payload.playersIn?.map(p => `#${p}`).join(', ') ?? '';
                      const outPlayers = event.payload.playersOut?.map(p => `#${p}`).join(', ') ?? '';
                      details = `Raus: ${outPlayers} -> Rein: ${inPlayers}`;
                      player = '';
                    }

                    // JSON Structure - clean, structured data (no rawEvent)
                    if (exportFormat === 'json') {
                      const eventItem: ExportEventItem = {
                        matchId: match.id,
                        round: match.round,
                        homeTeam: { id: matchSideTeamId(match, 'A') ?? null, name: homeTeamName },
                        guestTeam: { id: matchSideTeamId(match, 'B') ?? null, name: guestTeamName },
                        minute: exportMinute(event, minutenRegeln).json,
                        type: event.type,
                        team: { id: event.payload.teamId, name: teamName },
                        playerNumber: event.payload.playerNumber,
                      };

                      // Add type-specific structured data
                      if (event.type === 'GOAL') {
                        eventItem.scoreAfter = { home: event.scoreAfter.home, away: event.scoreAfter.away };
                        if (event.payload.assists && event.payload.assists.length > 0) {
                          eventItem.assists = event.payload.assists;
                        }
                      } else if (event.type === 'TIME_PENALTY') {
                        eventItem.penaltyDuration = event.payload.penaltyDuration ?? 120;
                      } else if (event.type === 'SUBSTITUTION') {
                        eventItem.playersIn = event.payload.playersIn;
                        eventItem.playersOut = event.payload.playersOut;
                      } else if (cardKind) {
                        eventItem.cardType = cardKind;
                      }

                      exportData.push(eventItem);
                    } else {
                      // CSV Row
                      csvRows.push([
                        match.id,
                        match.round,
                        homeTeamName,
                        guestTeamName,
                        exportMinute(event, minutenRegeln).csv,
                        eventTypeLabel,
                        csvTeamName,
                        player,
                        details
                      ].map(field => `"${String(field).replace(/"/g, '""')}"`).join(';'));
                    }
                  });
                });

                // Generate File
                const timestamp = new Date().toISOString().split('T')[0];
                const safeTitle = tournament.title.replace(/[^a-zA-Z0-9]/g, '_');

                if (exportFormat === 'json') {
                  // Create wrapper with metadata, filters, and summary
                  const exportWrapper = {
                    version: '1.0',
                    exportedAt: new Date().toISOString(),
                    tournament: {
                      id: tournament.id,
                      name: tournament.title,
                    },
                    filters: {
                      teams: selectedTeamIds.map(id => ({
                        id,
                        name: getTeamName(id),
                      })),
                      eventTypes: selectedEventTypes,
                    },
                    summary,
                    events: exportData,
                  };

                  const blob = new Blob([JSON.stringify(exportWrapper, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement('a');
                  link.href = url;
                  link.download = `${safeTitle}_events_${timestamp}.json`;
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                } else {
                  const headers = ['Match ID', 'Runde', 'Heimmannschaft', 'Gastmannschaft', 'Spielminute', 'Ereignis', 'Team', 'Spieler', 'Details'];
                  const csvContent = [headers.join(';'), ...csvRows].join('\n');
                  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement('a');
                  link.href = url;
                  link.download = `${safeTitle}_events_${timestamp}.csv`;
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                }

                setIsExporting(false);
                setExportSuccess(t('exports.eventsExportSuccess'));
                setTimeout(() => setExportSuccess(null), 3000);

              } catch (e) {
                console.error(e);
                setExportError(t('exports.eventsExportError'));
                setIsExporting(false);
              }
            };
            void runEventsExport();
          }}
          disabled={isExporting}
        >
          {isExporting ? t('exports.exporting') : t('exports.downloadAs', { format: exportFormat.toUpperCase() })}
        </button>
      </CollapsibleSection>

      {/* Audit Log Export */}
      <CollapsibleSection icon="📋" title={t('exports.auditTitle')}>
        <p style={{ color: cssVars.colors.textSecondary, marginBottom: cssVars.spacing.md }}>
          {t('exports.auditDescription')}
        </p>
        <button
          style={{
            ...styles.button,
            ...(isExporting ? styles.buttonDisabled : {})
          }}
          onClick={() => {
            try {
              setIsExporting(true);

              // Define interface for local aggregation
              interface AuditEntry {
                timestamp: string;
                type: string;
                matchLabel: string;
                description: string;
                details: string;
                oldValue: string;
                newValue: string;
              }

              const entries: AuditEntry[] = [];
              const slotContext = { teams: tournament.teams, matches: tournament.matches, groups: tournament.groups };
              const getMatchLabel = (m: Match) => `${slotLabel(m.slotA, slotContext)} ${i18next.t('sport:tournament.versus')} ${slotLabel(m.slotB, slotContext)}`;

              // 1. Tournament Creation
              if (tournament.createdAt) {
                entries.push({
                  timestamp: tournament.createdAt,
                  type: 'tournament_created',
                  matchLabel: '-',
                  description: 'Turnier erstellt',
                  details: tournament.title,
                  oldValue: '-',
                  newValue: '-'
                });
              }

              // 2. Match Events (Finished, Corrections, Result Entered)
              tournament.matches.forEach(match => {
                const label = getMatchLabel(match);

                if (match.finishedAt) {
                  entries.push({
                    timestamp: match.finishedAt,
                    type: 'match_finished',
                    matchLabel: label,
                    description: 'Spiel beendet',
                    details: '',
                    oldValue: '-',
                    newValue: `${match.scoreA}:${match.scoreB}`
                  });
                }

                interface CorrectionHistoryItem {
                  timestamp: string;
                  reason?: string;
                  note?: string;
                  previousScoreA: number;
                  previousScoreB: number;
                  newScoreA: number;
                  newScoreB: number;
                }

                if (match.correctionHistory && match.correctionHistory.length > 0) {
                  match.correctionHistory.forEach((item: unknown) => {
                    const c = item as CorrectionHistoryItem;
                    entries.push({
                      timestamp: c.timestamp,
                      type: 'result_changed',
                      matchLabel: label,
                      description: 'Ergebnis korrigiert',
                      // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- Empty reason/note should use fallback
                      details: c.reason || c.note || '',
                      oldValue: `${c.previousScoreA}:${c.previousScoreB}`,
                      newValue: `${c.newScoreA}:${c.newScoreB}`
                    });
                  });
                } else if (match.matchStatus === 'finished' && match.scoreA !== undefined) {
                  // Initial result (inferred)
                  entries.push({
                    timestamp: match.finishedAt ?? new Date().toISOString(),
                    type: 'result_entered',
                    matchLabel: label,
                    description: 'Ergebnis eingetragen',
                    details: '',
                    oldValue: '-',
                    newValue: `${match.scoreA}:${match.scoreB}`
                  });
                }
              });

              // Sort by timestamp
              entries.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

              // Generate CSV
              const headers = ['Zeitstempel', 'Typ', 'Match', 'Beschreibung', 'Details', 'Alt', 'Neu'];
              const csvRows: string[] = entries.map(e => [
                e.timestamp,
                e.type,
                e.matchLabel,
                e.description,
                e.details,
                e.oldValue,
                e.newValue
              ].map(field => `"${String(field).replace(/"/g, '""')}"`).join(';'));

              const csvContent = [headers.join(';'), ...csvRows].join('\n');
              const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = `${tournament.title.replace(/[^a-zA-Z0-9]/g, '_')}_audit_log_${new Date().toISOString().split('T')[0]}.csv`;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);

              setIsExporting(false);
              setExportSuccess(t('exports.auditExportSuccess'));
              setTimeout(() => setExportSuccess(null), 3000);

            } catch (e) {
              console.error(e);
              setExportError(t('exports.auditExportError'));
              setIsExporting(false);
            }
          }}
          disabled={isExporting}
        >
          {isExporting ? t('exports.exporting') : t('exports.downloadCsv')}
        </button>
      </CollapsibleSection>

      {/* Statistics Export */}
      <CollapsibleSection icon="📊" title={t('exports.statisticsTitle')}>
        <p style={{ color: cssVars.colors.textSecondary, marginBottom: cssVars.spacing.md }}>
          {t('exports.statisticsDescription')}
        </p>
        <button
          style={{
            ...styles.button,
            ...(isExporting ? styles.buttonDisabled : {})
          }}
          onClick={() => {
            const runExport = async () => {
              try {
                setIsExporting(true);
                // F3b2 (M8/U1): EIN frischer Lauf je Klick statt eines Dauer-Abos.
                const engineEventsById = await loadEngineEvents();
                await exportStatisticsToPDF(tournament, engineEventsById);
                setIsExporting(false);
                setExportSuccess(t('exports.statisticsExportSuccess'));
                setTimeout(() => setExportSuccess(null), 3000);
              } catch (e) {
                console.error(e);
                setExportError(t('exports.statisticsExportError'));
                setIsExporting(false);
              }
            };
            void runExport();
          }}
          disabled={isExporting}
        >
          {isExporting ? t('exports.creating') : t('exports.exportPdf')}
        </button>
      </CollapsibleSection>

      {/* Backup & Restore */}
      <CollapsibleSection icon="💾" title={t('exports.backupTitle')} defaultOpen>
        <h4 style={{ ...styles.label, marginTop: 0 }}>{t('exports.createBackup')}</h4>
        <p style={{ color: cssVars.colors.textSecondary, marginBottom: cssVars.spacing.md }}>
          {t('exports.backupDescription')}
        </p>
        <button
          style={{
            ...styles.button,
            ...(isExporting ? styles.buttonDisabled : {}),
          }}
          onClick={handleBackupDownload}
          disabled={isExporting}
        >
          {isExporting ? t('exports.exporting') : t('exports.downloadBackup')}
        </button>

        {exportSuccess && (
          <div style={styles.success}>
            <span>✅</span>
            <span>{exportSuccess}</span>
          </div>
        )}

        {exportError && (
          <div style={styles.warning}>
            <span>❌</span>
            <span>{exportError}</span>
          </div>
        )}

        {closed ? (
          <div style={{ marginTop: cssVars.spacing.xl }}><TournamentClosedHint /></div>
        ) : (
        <RightSlot permission="tournamentSettings" tournamentId={tournament.id}>
        <div style={{ marginTop: cssVars.spacing.xl }}>
          <h4 style={styles.label}>{t('exports.restoreBackup')}</h4>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileSelect}
            style={styles.hiddenInput}
          />
          <div
            style={{
              ...styles.dropZone,
              ...(isDragOver ? styles.dropZoneActive : {}),
            }}
            onClick={handleDropZoneClick}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                handleDropZoneClick();
              }
            }}
          >
            <p>{t('exports.selectJsonFile')}</p>
            <p style={{ fontSize: cssVars.fontSizes.labelSm }}>{t('exports.orDragDrop')}</p>
          </div>
          <div style={styles.warning}>
            <span>⚠️</span>
            <span>
              {t('exports.restoreWarning')}
            </span>
          </div>
        </div>
        </RightSlot>
        )}
      </CollapsibleSection>

      {/* PDF Export Dialog */}
      <PDFExportDialog isOpen={showPDFDialog} onClose={() => setShowPDFDialog(false)} tournament={tournament} schedule={schedule}
        standings={standings} canCreateNotice={canNotice} canCreateFinal={canFinal} />
    </CategoryPage>
  );
}

export default ExportsCategory;
