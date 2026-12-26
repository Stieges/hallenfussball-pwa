/**
 * SettingsCategory - Tournament Settings
 *
 * Non-destructive tournament operations and field management.
 * Implements:
 * - Match Cockpit Pro settings (sound, haptic, timer)
 * - Tournament duplication
 * - Field management
 *
 * @see docs/concepts/TOURNAMENT-ADMIN-CENTER-KONZEPT-v1.2.md Section 5.6
 */

import { CSSProperties, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { cssVars, iconSizeValues } from '../../../../design-tokens';
import { Icons } from '../../../../components/ui/Icons';
import { HinweisSymbol } from '../shared/HinweisSymbol';
import { CategoryPage, CollapsibleSection } from '../shared';
import { FieldManagement } from '../../../tournament-management/FieldManagement';
import { GameTimesSection } from './GameTimesSection';
import { useTournaments } from '../../../../hooks';
import { useCopyTournament } from '../../../../hooks/useCopyTournament';
import { useZeitgeber } from '../../../../hooks/useZeitgeber';
import { Input } from '../../../../components/ui/Input';
import { proposeCopyTitle, proposeProbeDate } from '../../../../core/models/tournamentCopy';
import type { Tournament } from '../../../../types/tournament';
import { AdminCategoryIcon } from '../../components/AdminCategoryIcon';

// =============================================================================
// PROPS
// =============================================================================

interface SettingsCategoryProps {
  tournamentId: string;
  tournament: Tournament;
  onTournamentUpdate: (tournament: Tournament) => void;
}

// =============================================================================
// STYLES
// =============================================================================

const styles = {
  formGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: cssVars.spacing.sm,
    marginBottom: cssVars.spacing.md,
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
  } as CSSProperties,

  buttonDisabled: {
    opacity: 0.5,
    cursor: 'not-allowed',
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

  error: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: cssVars.spacing.sm,
    padding: cssVars.spacing.md,
    background: cssVars.colors.errorSubtle,
    border: `1px solid ${cssVars.colors.error}`,
    borderRadius: cssVars.borderRadius.md,
    fontSize: cssVars.fontSizes.bodySm,
    color: cssVars.colors.error,
    marginTop: cssVars.spacing.md,
  } as CSSProperties,
} as const;

// =============================================================================
// COMPONENT
// =============================================================================

export function SettingsCategory({
  tournament,
  onTournamentUpdate,
}: SettingsCategoryProps) {
  const { t } = useTranslation('admin');
  const { t: tCommon } = useTranslation('common');
  const navigate = useNavigate();
  const { saveTournament } = useTournaments();
  const copyTournament = useCopyTournament(saveTournament);

  // State for duplicate function
  const [duplicateName, setDuplicateName] = useState(proposeCopyTitle(tournament.title, tCommon('tournament.copySuffix')));
  const [duplicateDate, setDuplicateDate] = useState(proposeProbeDate(tournament, new Date()));
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [duplicateSuccess, setDuplicateSuccess] = useState<string | null>(null);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const spaeterOeffnen = useZeitgeber();

  const handleTournamentUpdate = async (updatedTournament: Tournament) => {
    onTournamentUpdate(updatedTournament);
  };

  // Handle duplicate tournament
  const handleDuplicate = useCallback(async () => {
    try {
      setIsDuplicating(true);
      setDuplicateError(null);

      // Gleiche Kopierlogik wie im Dashboard (Paket KP): Teams, Gruppen, Spielplan, Regeln; ohne Freigabe,
      // Ergebnisse, Abschluss und Monitore
      const duplicatedTournament = await copyTournament(
        tournament,
        duplicateName.trim() || proposeCopyTitle(tournament.title, tCommon('tournament.copySuffix')),
        duplicateDate || undefined,
      );
      const newId = duplicatedTournament.id;

      setDuplicateSuccess(t('settingsSection.duplicateSuccess', { title: duplicatedTournament.title }));
      spaeterOeffnen(() => {
        // Navigate to the new tournament
        void navigate(`/tournament/${newId}`);
      }, 1500);
    } catch (error) {
      console.error('Duplicate failed:', error);
      setDuplicateError(
        error instanceof Error ? error.message : t('settingsSection.duplicateError')
      );
    } finally {
      setIsDuplicating(false);
    }
  }, [tournament, duplicateName, duplicateDate, copyTournament, navigate, t, tCommon, spaeterOeffnen]);

  return (
    <CategoryPage
      icon={<AdminCategoryIcon id="settings" />}
      title={t('settingsSection.title')}
      description={t('settingsSection.description')}
    >

      {/* Duplicate Tournament - Functional */}
      <CollapsibleSection title={t('settingsSection.duplicateTournament')} defaultOpen>
        <p style={{ color: cssVars.colors.textSecondary, marginBottom: cssVars.spacing.md }}>
          {t('settingsSection.duplicateDesc')}
        </p>

        <div style={styles.formGroup}>
          <Input
            label={t('settingsSection.copyName')}
            value={duplicateName}
            onChange={setDuplicateName}
            data-testid="duplicate-tournament-name"
          />
        </div>

        <div style={styles.formGroup}>
          <Input
            type="date"
            label={tCommon('tournament.copyDialog.dateLabel')}
            value={duplicateDate}
            onChange={setDuplicateDate}
            data-testid="duplicate-tournament-date"
          />
        </div>

        <button
          style={{
            ...styles.button,
            ...(isDuplicating ? styles.buttonDisabled : {}),
          }}
          data-testid="duplicate-tournament-button"
          onClick={() => void handleDuplicate()}
          disabled={isDuplicating}
        >
          {isDuplicating ? t('settingsSection.duplicating') : t('settingsSection.duplicateTournament')}
        </button>

        {duplicateSuccess && (
          <div style={styles.success}>
            <HinweisSymbol><Icons.CheckCircle size={iconSizeValues.sm} /></HinweisSymbol>
            <span>{duplicateSuccess}</span>
          </div>
        )}

        {duplicateError && (
          <div style={styles.error}>
            <HinweisSymbol><Icons.CircleX size={iconSizeValues.sm} /></HinweisSymbol>
            <span>{duplicateError}</span>
          </div>
        )}
      </CollapsibleSection>

      {/* Field Management */}
      <CollapsibleSection title={t('settingsSection.fieldManagement')} defaultOpen>
        <FieldManagement tournament={tournament} onTournamentUpdate={handleTournamentUpdate} />
      </CollapsibleSection>

      {/* Spielzeit und Pause gesperrt mit erklärendem Schloss, Abschnitt „Uhrzeiten“ → Zeiten verschieben (B-26, @ZP-095) */}
      <GameTimesSection tournament={tournament} />
    </CategoryPage>
  );
}

export default SettingsCategory;
