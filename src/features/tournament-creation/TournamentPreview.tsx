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
import { IncompleteScheduleError } from '../../core/generators/incompleteScheduleError';
import { ScheduleDisplay } from '../../components/ScheduleDisplay';
import { RefereeAssignmentEditor } from '../../components/RefereeAssignmentEditor';
import { Button, Card } from '../../components/ui';
import { cssVars } from '../../design-tokens'
import { PreviewPdfButton } from '../../components/PreviewPdfButton';
import { getLocationName, getLocationAddressLine } from '../../utils/locationHelpers';
import { activeTeams } from './utils/replanTeams';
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
import i18next from 'i18next';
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
      const newSchedule = generateFullSchedule(updatedTournament);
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

  const handleRefereeAssignment = (matchId: string, refereeNumber: number | null) => {
    const updatedTournament = { ...currentTournament };

    // Update manual assignments
    if (!updatedTournament.refereeConfig) {
      return;
    }

    const manualAssignments = { ...(updatedTournament.refereeConfig.manualAssignments ?? {}) };

    if (refereeNumber === null) {
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- Intentional cleanup of manual assignment
      delete manualAssignments[matchId];
    } else {
      manualAssignments[matchId] = refereeNumber;
    }

    updatedTournament.refereeConfig = {
      ...updatedTournament.refereeConfig,
      manualAssignments,
    };
    applyChange(updatedTournament);
  };

  const handleResetRefereeAssignments = () => {
    const updatedTournament = { ...currentTournament };

    if (updatedTournament.refereeConfig) {
      updatedTournament.refereeConfig = {
        ...updatedTournament.refereeConfig,
        manualAssignments: {},
      };
      applyChange(updatedTournament);
    }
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

  const infoGridStyle: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    gap: '16px',
    marginTop: '16px',
  };

  const infoItemStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  };

  const labelStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    opacity: 0.7,
  };

  const valueStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.lg,
    fontWeight: cssVars.fontWeights.semibold,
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
            Entwurf - Vorschau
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

        {/* Turnier-Infos Grid */}
        <div style={infoGridStyle} className="tournament-info-grid">
          <div style={infoItemStyle}>
            <span style={labelStyle}>Sportart</span>
            <span style={valueStyle}>
              {currentTournament.sport === 'football' ? 'Fußball' : 'Andere'}
            </span>
          </div>
          <div style={infoItemStyle}>
            <span style={labelStyle}>Modus</span>
            <span style={valueStyle}>
              {currentTournament.groupSystem === 'roundRobin' ? 'Jeder gegen Jeden' : 'Gruppen + Finale'}
            </span>
          </div>
          <div style={infoItemStyle}>
            <span style={labelStyle}>Teams</span>
            <span style={valueStyle}>{activeTeams(currentTournament.teams).length}</span>
          </div>
          <div style={infoItemStyle}>
            <span style={labelStyle}>Spiele</span>
            <span style={valueStyle}>{schedule.allMatches.length}</span>
          </div>
          <div style={infoItemStyle}>
            <span style={labelStyle}>Start</span>
            <span style={valueStyle}>{currentTournament.timeSlot}</span>
          </div>
          <div style={infoItemStyle}>
            <span style={labelStyle}>Spieldauer</span>
            <span style={valueStyle}>{i18next.t('sport:zeit.minuteCount', { count: currentTournament.groupPhaseGameDuration })}</span>
          </div>
        </div>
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
      <Card>
        <div style={{ marginBottom: '24px' }}>
          <h2
            style={{
              fontSize: '20px',
              fontWeight: cssVars.fontWeights.semibold,
              color: cssVars.colors.primary,
              margin: '0 0 8px 0',
            }}
          >
            Generierter Spielplan
          </h2>
          <p style={{ fontSize: cssVars.fontSizes.md, color: cssVars.colors.textSecondary, margin: 0 }}>
            Überprüfe den Spielplan und gib das Turnier frei, um es in der Übersicht sichtbar zu
            machen.
          </p>
        </div>

        {/* Finals Configuration (if applicable) */}
        {currentTournament.groupSystem === 'groupsAndFinals' &&
         currentTournament.finalsConfig?.preset &&
         currentTournament.finalsConfig.preset !== 'none' && (
          <div className="finals-config-box" style={{ marginBottom: '24px', padding: '16px', background: cssVars.colors.accentBadge, borderRadius: cssVars.borderRadius.md, border: `1px solid ${cssVars.colors.accentLight}` }}>
            <h3 style={{ color: cssVars.colors.accent, fontSize: cssVars.fontSizes.md, margin: '0 0 12px 0', fontWeight: cssVars.fontWeights.semibold }}>
              Finalrunden-Einstellungen
            </h3>
            <p style={{ fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textSecondary, margin: '0 0 12px 0' }}>
              Preset: <strong>{
                currentTournament.finalsConfig.preset === 'final-only' ? 'Nur Finale' :
                currentTournament.finalsConfig.preset === 'top-4' ? 'Top 4 (Halbfinale + Finale)' :
                currentTournament.finalsConfig.preset === 'top-8' ? 'Top 8 (mit Viertelfinale)' :
                currentTournament.finalsConfig.preset === 'all-places' ? 'Alle Plätze' :
                currentTournament.finalsConfig.preset
              }</strong>
            </p>

            {/* Warnung: Top-8 benötigt mindestens 4 Gruppen */}
            {currentTournament.finalsConfig.preset === 'top-8' && (currentTournament.numberOfGroups ?? 2) < 4 && (
              <div style={{ marginTop: '12px', padding: '10px 12px', background: cssVars.colors.correctionBg, borderRadius: cssVars.borderRadius.sm, border: `1px solid ${cssVars.colors.warningBorder}` }}>
                <p style={{ fontSize: cssVars.fontSizes.xs, color: cssVars.colors.textPrimary, margin: 0, lineHeight: '1.5' }}>
                  ⚠️ <strong>Hinweis:</strong> Top-8 mit Viertelfinale benötigt mindestens 4 Gruppen (8 Teams).
                  Mit {currentTournament.numberOfGroups ?? 2} Gruppen wird automatisch Top-4 (Halbfinale) verwendet.
                </p>
              </div>
            )}

            {/* Info: Alle Plätze */}
            {currentTournament.finalsConfig.preset === 'all-places' && (
              <div style={{ marginTop: '12px', padding: '10px 12px', background: cssVars.colors.secondaryMedium, borderRadius: cssVars.borderRadius.sm, border: `1px solid ${cssVars.colors.secondaryBorderActive}` }}>
                <p style={{ fontSize: cssVars.fontSizes.xs, color: cssVars.colors.textPrimary, margin: 0, lineHeight: '1.5' }}>
                  ℹ️ <strong>Info:</strong> Es werden alle möglichen Platzierungen ausgespielt.
                  {(currentTournament.numberOfGroups ?? 2) === 2 && ' Bei 2 Gruppen: Halbfinale + Plätze 3, 5 und 7.'}
                  {(currentTournament.numberOfGroups ?? 2) >= 4 && ' Bei 4+ Gruppen: Viertelfinale + alle Platzierungen.'}
                </p>
              </div>
            )}

            {['top-4', 'top-8', 'all-places'].includes(currentTournament.finalsConfig.preset) && currentTournament.numberOfFields > 1 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={currentTournament.finalsConfig.parallelSemifinals ?? true}
                    onChange={(e) => {
                      handleFinalsConfigChange({
                        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- Checked in parent conditional
                        ...currentTournament.finalsConfig!,
                        parallelSemifinals: e.target.checked,
                      });
                    }}
                    style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: cssVars.colors.accent }}
                  />
                  <span style={{ color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.sm }}>
                    Halbfinale gleichzeitig austragen
                  </span>
                </label>

                {['top-8', 'all-places'].includes(currentTournament.finalsConfig.preset) && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={currentTournament.finalsConfig.parallelQuarterfinals ?? true}
                      onChange={(e) => {
                        handleFinalsConfigChange({
                          // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- Checked in parent conditional
                          ...currentTournament.finalsConfig!,
                          parallelQuarterfinals: e.target.checked,
                        });
                      }}
                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: cssVars.colors.accent }}
                    />
                    <span style={{ color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.sm }}>
                      Viertelfinale gleichzeitig austragen
                    </span>
                  </label>
                )}
              </div>
            )}
          </div>
        )}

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
            refereeConfig={currentTournament.refereeConfig} teams={currentTournament.teams}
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
