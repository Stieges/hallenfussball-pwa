/**
 * @FU-157: „Gespeichert“ erst, wenn der Server die Änderung hat; sonst „Auf dem Gerät gespeichert“ oder „Nicht übernommen“.
 * Ohne Konto liegt das Turnier nur hier – dann „Gespeichert“. Solange das Formular geändert ist: „Ungespeichert“.
 */
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import { useTournamentDataSync } from '../hooks/useTournamentDataSync';

const base: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: cssVars.spacing.xs,
  padding: `${cssVars.spacing.xs} ${cssVars.spacing.sm}`,
  borderRadius: cssVars.borderRadius.sm,
  fontSize: cssVars.fontSizes.sm,
  fontWeight: cssVars.fontWeights.medium,
  // Schrift immer in Textfarbe (Kontrast 4,5:1); den Zustand tragen Wortlaut, Rand und Tönung
  color: cssVars.colors.textPrimary,
};

const tone = (background: string, border: string): CSSProperties => ({ background, border: `${cssVars.borderWidth.thin} solid ${border}` });

const TONES = {
  unsaved: tone(cssVars.colors.dirtyIndicatorBg, cssVars.colors.warning),
  confirmed: tone(cssVars.colors.successLight, cssVars.colors.success),
  onDevice: tone(cssVars.colors.warningBannerBg, cssVars.colors.warningBannerBorder),
  notAccepted: tone(cssVars.colors.errorLight, cssVars.colors.error),
};

const LABELS = {
  unsaved: 'settings.unsavedChanges',
  confirmed: 'settings.saved',
  onDevice: 'settings.savedOnDevice',
  notAccepted: 'settings.notAccepted',
} as const;

export function SettingsSaveState({ tournamentId, isDirty }: { tournamentId: string; isDirty: boolean }) {
  const { t } = useTranslation('tournament');
  const { settings } = useTournamentDataSync(tournamentId);
  const state = isDirty ? 'unsaved' : settings;
  return (
    <span style={{ ...base, ...TONES[state] }} role="status" data-testid="settings-save-state" data-state={state}>
      {t(LABELS[state])}
    </span>
  );
}
