/**
 * MatchProtocolNotice (@SL-288): Zustand des Protokolls im Spielplan, solange es lädt oder nicht geladen werden konnte (kein Netz) –
 * ein Satz statt einer leeren Liste, bei Fehler mit „Erneut versuchen“.
 */
import { BottomSheet } from '../../ui/BottomSheet';
import { Button } from '../../ui/Button';
import { cssVars } from '../../../design-tokens';

export interface MatchProtocolNoticeProps {
  title: string;
  text: string;
  /** Beschriftung der Wiederholen-Taste; ohne sie keine Taste (Laden) */
  retryLabel?: string;
  onRetry: () => void;
  onClose: () => void;
}

export function MatchProtocolNotice({ title, text, retryLabel, onRetry, onClose }: MatchProtocolNoticeProps) {
  return (
    <BottomSheet isOpen onClose={onClose} title={title} testId="event-log-sheet">
      <div
        data-testid={retryLabel === undefined ? 'protocol-loading' : 'protocol-load-failed'}
        role={retryLabel === undefined ? 'status' : 'alert'}
        style={{ textAlign: 'center', padding: cssVars.spacing.xl, color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.md, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: cssVars.spacing.md }}
      >
        <span>{text}</span>
        {retryLabel !== undefined && <Button variant="secondary" onClick={onRetry} data-testid="protocol-retry">{retryLabel}</Button>}
      </div>
    </BottomSheet>
  );
}
