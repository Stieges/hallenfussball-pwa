/**
 * TournamentPreview - Vorschau des generierten Turniers vor der Freigabe
 *
 * Zeigt:
 * - Turnier-Metadaten
 * - Generierter Spielplan mit Zeiten (ScheduleDisplay)
 * - Aktionen: "Bearbeiten" oder "Freigeben"
 */

import { CSSProperties, useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Tournament, FinalsConfig } from '../../types/tournament';
import { GeneratedSchedule, generateFullSchedule } from '../../core/generators';
import { withEffectiveFinals } from '../../core/generators/finalsChoice';
import { NO_REFEREE, resolveHandReferees, withHandReferee } from '../../core/generators/handReferees';
import { handGameName } from './utils/handGameNames';
import { HandRefereeHint } from './components/HandRefereeHint';
import { RefereePlanHints } from './components/RefereePlanHints';
import { IncompleteScheduleError } from '../../core/generators/incompleteScheduleError';
import { ScheduleDisplay } from '../../components/ScheduleDisplay';
import { RefereeAssignmentEditor } from '../../components/RefereeAssignmentEditor';
import { Button, Card } from '../../components/ui';
import { cssVars } from '../../design-tokens'
import { PreviewPdfButton } from '../../components/PreviewPdfButton';
import { getLocationName, getLocationAddressLine } from '../../utils/locationHelpers';
import { PreviewFacts } from './components/PreviewFacts';
import { PreviewFinalsBox } from './components/PreviewFinalsBox';
import { visibilityAfterPublish } from '../../core/services/TournamentCreationService';
import { useMatchEntryGuard } from '../../hooks/useMatchEntryGuard';
import { useIsOnline } from '../../hooks/useOnlineStatus';
import { AuthContext } from '../auth/context/authContextInstance';
import { isSupabaseConfigured } from '../../lib/supabase';
import { usesCloudRepository } from '../../core/repositories/usesCloudRepository';
import { publishNoticeKey } from './utils/publishNotice';
import { joinMeta } from '../../core/view';
import { appTranslator } from '../../lib/pdf/appTranslator';
import { dayWithWeekday } from '../../lib/pdf/headerFacts';
import { buildPdfTexts, resolvePdfLocale } from '../../lib/pdf/translations';
import { finalsErrorText } from './utils/finalsErrorText';

interface TournamentPreviewProps {
  tournament: Tournament;
  schedule: GeneratedSchedule;
  onEdit: () => void;
  onPublish: () => void;
  onTournamentChange?: (tournament: Tournament) => void;
  isPublishing?: boolean;
}

export const TournamentPreview: React.FC<TournamentPreviewProps> = ({
  tournament,
  schedule: initialSchedule,
  onEdit,
  onPublish,
  onTournamentChange,
  isPublishing = false,
}) => {
  const { t, i18n } = useTranslation('wizard');
  const [currentTournament, setCurrentTournament] = useState(tournament);
  const [schedule, setSchedule] = useState(initialSchedule);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const entryGuard = useMatchEntryGuard();
  // @W1-037: der Satz richtet sich nach Anmelde- und Verbindungsstand, nicht nur nach der Sichtbarkeit.
  // useContext statt useAuth: useAuth wirft ohne Provider, die Vorschau läuft aber auch ohne (dann: kein Konto).
  const user = useContext(AuthContext)?.user ?? null;
  const isOnline = useIsOnline();
  // Dieselbe Regel wie die Repository-Wahl (RepositoryContext): Cloud oder nur dieses Gerät.
  const toCloud = usesCloudRepository(user, isSupabaseConfigured);

  // F-211: shared regeneration helper — keeps the previous schedule visible
  // on failure and surfaces the error in the UI without crashing the wizard.
  const regenerateSchedule = (updatedTournament: Tournament): boolean => {
    try {
      const newSchedule = generateFullSchedule(withEffectiveFinals(updatedTournament));
      setSchedule(newSchedule);
      setScheduleError(null);
      return true;
    } catch (err) {
      const message = err instanceof IncompleteScheduleError
        ? t('schedule.incomplete', { count: err.missingMatches })
        : finalsErrorText(err, t) ?? (err instanceof Error ? err.message : String(err));
      console.error('[TournamentPreview] Schedule generation failed:', err);
      setScheduleError(message);
      return false;
    }
  };

  // A-08f3e4 (@FU-090): jede Änderung erzeugt den Spielplan neu -- hat ein Spiel Einträge, nicht ausführen (Hinweis).
  const applyChange = (updatedTournament: Tournament): void => {
    const apply = () => { setCurrentTournament(updatedTournament); regenerateSchedule(updatedTournament); onTournamentChange?.(updatedTournament); };
    if (updatedTournament.matches.length === 0) { apply(); return; }
    void entryGuard.blocks(updatedTournament).then((blocked) => { if (!blocked) { apply(); } });
  };

  const handleFinalsConfigChange = (config: FinalsConfig) => {
    applyChange({ ...currentTournament, finalsConfig: config });
  };

  // @W3-036: die Wahl merkt sich das Spiel, nicht die Spiel-ID (die ist nach jeder Neuerzeugung eine andere)
  const applyRefereeConfig = (refereeConfig: Tournament['refereeConfig']): void => {
    applyChange({ ...currentTournament, refereeConfig });
  };

  const handleRefereeAssignment = (matchId: string, refereeNumber: number | null) => {
    applyRefereeConfig(withHandReferee(currentTournament, schedule.allMatches, matchId, refereeNumber ?? NO_REFEREE));
  };

  const handleResetRefereeAssignments = () => {
    const config = currentTournament.refereeConfig;
    if (config) { applyRefereeConfig({ ...config, manualAssignments: undefined, handAssignments: undefined }); }
  };

  const handleDismissStaleReferees = () => {
    const config = currentTournament.refereeConfig;
    const stale = new Set(resolveHandReferees(currentTournament, schedule.allMatches).stale);
    if (config) { applyRefereeConfig({ ...config, handAssignments: config.handAssignments?.filter((hand) => !stale.has(hand)) }); }
  };

  const handleFieldChange = (matchId: string, fieldNumber: number) => {
    applyChange({ ...currentTournament, fieldAssignments: { ...(currentTournament.fieldAssignments ?? {}), [matchId]: fieldNumber } });
  };

  // Datum wie im Kopf des PDFs und in der Zusammenfassung (eine Quelle: dayWithWeekday); ohne Datum entfällt die Angabe
  const locale = resolvePdfLocale(i18n.language);
  const dayText = currentTournament.date ? dayWithWeekday(currentTournament.date, buildPdfTexts(appTranslator(locale), locale)) : '';

  const containerStyle: CSSProperties = {
    maxWidth: '1600px',
    margin: '0 auto',
    padding: '24px',
  };

  const headerStyle: CSSProperties = {
    background: `linear-gradient(135deg, ${cssVars.colors.primary} 0%, ${cssVars.colors.secondary} 100%)`,
    padding: '32px',
    borderRadius: cssVars.borderRadius.lg,
    marginBottom: '24px',
    color: cssVars.colors.background,
  };

  const titleStyle: CSSProperties = {
    fontSize: '28px',
    fontWeight: cssVars.fontWeights.bold,
    margin: '0 0 8px 0',
  };

  const subtitleStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.lg,
    opacity: 0.9,
    margin: 0,
  };

  const actionsStyle: CSSProperties = {
    display: 'flex',
    gap: '16px',
    justifyContent: 'center',
    marginTop: '24px',
    paddingTop: '24px',
    borderTop: `1px solid ${cssVars.colors.border}`,
    flexWrap: 'wrap',
  };

  return (
    <div style={containerStyle} className="tournament-preview-container">
      {/* Header mit Status-Badge */}
      <div style={headerStyle} className="tournament-preview-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
          <span
            style={{
              padding: '6px 12px',
              background: cssVars.colors.accentBadgeSolid,
              color: cssVars.colors.onWarning,
              borderRadius: cssVars.borderRadius.sm,
              fontSize: cssVars.fontSizes.sm,
              fontWeight: cssVars.fontWeights.bold,
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
            }}
          >
            {t('preview.badge')}
          </span>
        </div>
        <h1 style={titleStyle}>{currentTournament.title}</h1>
        <p style={subtitleStyle}>
          {joinMeta([currentTournament.ageClass, dayText, getLocationName(currentTournament)], ' • ')}
        </p>
        {getLocationAddressLine(currentTournament) && (
          <p style={{ ...subtitleStyle, fontSize: cssVars.fontSizes.md, marginTop: '4px', opacity: 0.8 }}>
            {getLocationAddressLine(currentTournament)}
          </p>
        )}

        <PreviewFacts tournament={currentTournament} schedule={schedule} />
      </div>

      {/* F-211: Schedule-Generation Error Banner */}
      {scheduleError && (
        <div
          role="alert"
          data-testid="schedule-error-banner"
          style={{
            marginBottom: '24px',
            padding: '16px 20px',
            background: cssVars.colors.errorLight,
            border: `1px solid ${cssVars.colors.errorBorder}`,
            borderRadius: cssVars.borderRadius.md,
            display: 'flex',
            alignItems: 'flex-start',
            gap: '12px',
          }}
        >
          <span style={{ fontSize: cssVars.fontSizes.lg, flexShrink: 0 }} aria-hidden="true">⚠️</span>
          <div style={{ flex: 1 }}>
            <div style={{ color: cssVars.colors.error, fontWeight: cssVars.fontWeights.semibold, fontSize: cssVars.fontSizes.md, marginBottom: '4px' }}>
              Spielplan konnte nicht neu generiert werden
            </div>
            <div style={{ color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.sm, marginBottom: '8px' }}>
              {scheduleError}
            </div>
            <div style={{ color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.sm }}>
              Der vorherige Spielplan ist weiterhin sichtbar. Bitte gehe zurück auf "Bearbeiten" und passe die Konfiguration an.
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setScheduleError(null)}>
            Schließen
          </Button>
        </div>
      )}

      {/* Spielplan-Vorschau */}
      <Card className="tournament-preview-card">
        <div style={{ marginBottom: '24px' }}>
          <h2
            style={{
              fontSize: '20px',
              fontWeight: cssVars.fontWeights.semibold,
              color: cssVars.colors.primary,
              margin: '0 0 8px 0',
            }}
          >
            {t('preview.heading')}
          </h2>
          <p style={{ fontSize: cssVars.fontSizes.md, color: cssVars.colors.textSecondary, margin: 0 }}>
            {t('preview.intro')}
          </p>
        </div>

        {/* Finals Configuration (if applicable) */}
        {currentTournament.groupSystem === 'groupsAndFinals' &&
         currentTournament.finalsConfig?.preset &&
         currentTournament.finalsConfig.preset !== 'none' && (
          <PreviewFinalsBox
            config={currentTournament.finalsConfig}
            shownPreset={withEffectiveFinals(currentTournament).finalsConfig?.preset ?? 'none'}
            numberOfFields={currentTournament.numberOfFields}
            hasQuarterfinals={schedule.allMatches.some((match) => match.phase === 'quarterfinal')}
            onChange={handleFinalsConfigChange}
          />
        )}

        <RefereePlanHints config={currentTournament.refereeConfig} teams={currentTournament.teams} matches={schedule.allMatches} chosenWithout={schedule.noRefereeByHand} />
        <HandRefereeHint
          count={schedule.staleHandReferees ?? 0}
          games={schedule.staleHandGames?.map((game) => handGameName(game, currentTournament.teams))}
          onDismiss={handleDismissStaleReferees}
        />

        <ScheduleDisplay
          schedule={schedule}
          tournamentTeams={currentTournament.teams}
          editable={false} showRestReason
          onRefereeChange={handleRefereeAssignment}
          onFieldChange={handleFieldChange}
        />

        {/* Manuelle SR-Zuweisung (wenn SR aktiv) */}
        {currentTournament.refereeConfig && currentTournament.refereeConfig.mode !== 'none' && (
          <RefereeAssignmentEditor
            matches={schedule.allMatches}
            refereeConfig={schedule.refereeConfig ?? currentTournament.refereeConfig} teams={currentTournament.teams}
            onAssignmentChange={handleRefereeAssignment}
            onResetAssignments={handleResetRefereeAssignments}
          />
        )}

        {/* Aktionen */}
        <div style={actionsStyle} className="tournament-actions">
          <Button variant="secondary" onClick={onEdit} data-testid="preview-edit">
            {t('preview.edit')}
          </Button>
          <PreviewPdfButton tournament={currentTournament} schedule={schedule} />
          <p
            data-testid="publish-explanation"
            style={{
              flexBasis: '100%',
              margin: 0,
              fontSize: cssVars.fontSizes.sm,
              color: cssVars.colors.textSecondary,
              textAlign: 'center',
            }}
          >
            {t(publishNoticeKey({ visibility: visibilityAfterPublish(currentTournament), toCloud, isOnline, isAnonymous: user?.isAnonymous === true }))}
            {' '}
            {t('publish.explanationChangeable')}
          </p>
          <Button
            variant="primary"
            onClick={onPublish}
            disabled={isPublishing}
            style={{
              fontSize: cssVars.fontSizes.lg,
              padding: `${cssVars.spacing.md} ${cssVars.spacing.lg}`,
              minHeight: cssVars.touchTargets.primary,
              maxWidth: '100%',
              fontWeight: cssVars.fontWeights.bold,
            }}
            data-testid="preview-publish"
          >
            {isPublishing ? (
              <span data-testid="preview-publish-loading">{t('publish.loading')}</span>
            ) : (
              t('publish.button')
            )}
          </Button>
        </div>
      </Card>

      {/* Info-Box */}
      <div
        style={{
          marginTop: '24px',
          padding: '16px',
          background: cssVars.colors.secondaryBadge,
          border: `1px solid ${cssVars.colors.secondaryBorder}`,
          borderRadius: cssVars.borderRadius.md,
        }}
      >
        <p
          style={{
            fontSize: cssVars.fontSizes.sm,
            color: cssVars.colors.textSecondary,
            margin: 0,
            lineHeight: '1.6',
          }}
        >
          <strong>{t('preview.hintLabel')}</strong> {t('preview.hintBody')}
        </p>
      </div>

      {/* Mobile-first responsive styles */}
      <style>{`
        @media (max-width: 768px) {
          /* Container padding for mobile */
          .tournament-preview-container {
            padding: 16px 12px !important;
          }

          /* Header adjustments for mobile */
          .tournament-preview-header {
            padding: 24px 16px !important;
            border-radius: ${cssVars.borderRadius.md} !important;
          }

          .tournament-preview-header h1 {
            font-size: 22px !important;
          }

          .tournament-preview-header p {
            font-size: 14px !important;
          }

          /* Info grid - stack on mobile */
          .tournament-info-grid {
            grid-template-columns: repeat(2, 1fr) !important;
            gap: 12px !important;
          }

          /* Action buttons - full width on mobile */
          .tournament-actions {
            flex-direction: column !important;
            gap: 12px !important;
          }

          .tournament-actions button {
            width: 100% !important;
            min-height: 48px !important;
            font-size: 16px !important;
          }

          /* Finals config box */
          .finals-config-box {
            padding: 12px !important;
          }

          .finals-config-box h3 {
            font-size: 12px !important;
          }

          .finals-config-box p {
            font-size: 12px !important;
          }

          .finals-config-box label {
            font-size: 12px !important;
          }

          .finals-config-box input[type="checkbox"] {
            min-width: 20px !important;
            min-height: 20px !important;
          }
        }

        @media (max-width: 480px) {
          /* Extra small screens */
          .tournament-preview-container {
            padding: 12px 8px !important;
          }

          .tournament-preview-header {
            padding: 20px 12px !important;
          }

          /* Karte in Karte: ohne den Seitenabstand des Spielplans bleibt den Spielkarten Platz für lange Namen (C-VORSCHAU-ASSISTENT-OPTIKRESTE) */
          .tournament-preview-card {
            padding-left: ${cssVars.spacing.md} !important;
            padding-right: ${cssVars.spacing.md} !important;
          }

          .tournament-preview-container .schedule-display {
            padding-left: 0 !important;
            padding-right: 0 !important;
          }

          .tournament-preview-header h1 {
            font-size: 20px !important;
          }

          .tournament-preview-header p {
            font-size: 12px !important;
          }

          /* Stack info grid vertically on very small screens */
          .tournament-info-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
};
