/**
 * Zustandszeile der Finalrunde über der Gesamtplatzierung (@ET-084). Sie spricht nur von den Spielen der Finalrunde –
 * „abgeschlossen“ ist das Turnier erst, wenn die Turnierleitung es abschließt (dann gibt es diese Ansicht nicht mehr).
 */
import { useTranslation } from 'react-i18next';
import { Icons } from '../../../components/ui/Icons';
import { cssVars, iconSizeValues } from '../../../design-tokens';
import type { Match } from '../../../types/tournament';
import { isFinalMatchDecided } from '../../../utils/calculations';

export interface FinalRoundStatusLineProps {
  matches: readonly Match[];
  isMobile: boolean;
}

const hasStarted = (match: Match): boolean =>
  match.matchStatus === 'running' || match.matchStatus === 'paused' || match.matchStatus === 'finished';

export function FinalRoundStatusLine({ matches, isMobile }: FinalRoundStatusLineProps) {
  const { t } = useTranslation('tournament');
  const finals = matches.filter((m) => m.isFinal === true);
  const completed = finals.filter(isFinalMatchDecided).length;
  const total = finals.length;

  const view = total > 0 && completed === total
    ? {
      Icon: Icons.Check,
      iconColor: cssVars.colors.primary,
      text: t('ranking.finalsDecided'),
      background: cssVars.colors.editorEditModeBg,
      borderColor: cssVars.colors.primaryBorderStrong,
    }
    : completed > 0 || finals.some(hasStarted)
      ? {
        Icon: Icons.Play,
        iconColor: cssVars.colors.warning,
        text: t('ranking.playoffInProgress', { completed, total }),
        background: cssVars.colors.warningBannerBgStrong,
        borderColor: cssVars.colors.warningBorderStrong,
      }
      : {
        Icon: Icons.Clock,
        iconColor: cssVars.colors.textSecondary,
        text: t('ranking.playoffNotStarted'),
        background: cssVars.colors.neutralStatusBg,
        borderColor: cssVars.colors.borderSubtle,
      };

  return (
    <div
      data-testid="final-round-status"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: cssVars.spacing.sm,
        marginBottom: cssVars.spacing.lg,
        padding: isMobile ? cssVars.spacing.sm : cssVars.spacing.md,
        background: view.background,
        borderRadius: cssVars.borderRadius.md,
        border: `${cssVars.borderWidth.thin} solid ${view.borderColor}`,
      }}
    >
      {/* Farbe nur an Symbol, Fläche und Rand; der Text bleibt in textPrimary (Kontrast ≥ 4,5 : 1). Gezeichnete Symbole statt Emoji (@OB-038) */}
      <span aria-hidden="true" style={{ display: 'inline-flex', flexShrink: 0, color: view.iconColor }}>
        <view.Icon size={isMobile ? iconSizeValues.sm : iconSizeValues.md} />
      </span>
      <span style={{
        fontSize: isMobile ? cssVars.fontSizes.sm : cssVars.fontSizes.md,
        color: cssVars.colors.textPrimary,
        fontWeight: cssVars.fontWeights.semibold,
      }}>
        {view.text}
      </span>
    </div>
  );
}
