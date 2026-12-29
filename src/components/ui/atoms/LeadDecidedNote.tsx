/**
 * LeadDecidedNote – „Turnierleitung hat entschieden“ an einem Spiel der Finalrunde (@TM-239, @TM-113).
 *
 * Ruhiger Text in der Textfarbe: keine Warnfarbe, keine Marke, ohne Grund und Namen. Ob er steht, entscheidet der Aufrufer
 * (`MatchView.leadDecided` bzw. `isLeadDecided`). Bricht um, wird nie abgeschnitten.
 */
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';

export interface LeadDecidedNoteProps {
  testId: string;
  zentriert?: boolean;
}

export function LeadDecidedNote({ testId, zentriert = false }: LeadDecidedNoteProps): ReactElement {
  const { t } = useTranslation('tournament');
  return (
    <span
      data-testid={testId}
      style={{
        display: 'block', textAlign: zentriert ? 'center' : undefined, overflowWrap: 'break-word', whiteSpace: 'normal',
        fontSize: cssVars.fontSizes.sm, fontWeight: cssVars.fontWeights.normal, lineHeight: cssVars.lineHeights.bodySm, color: cssVars.colors.textPrimary,
      }}
    >
      {t('advancement.leadDecided')}
    </span>
  );
}
