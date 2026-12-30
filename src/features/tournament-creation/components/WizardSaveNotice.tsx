import { useRef } from 'react';
import { Icons } from '../../../components/ui';
import { cssVars } from '../../../design-tokens';
import { useNoticeClearOf } from '../hooks/useNoticeClearOf';
import styles from './WizardSaveNotice.module.css';

/** Was die Meldung nicht verdecken darf: die Fußleiste (Schritt 1–5) bzw. „Vorschau anzeigen“ (Schritt 6). */
const KEEP_CLEAR = '[data-testid="wizard-footer-bar"], [data-testid="wizard-show-preview"]';

interface WizardSaveNoticeProps {
  visible: boolean;
  step: number;
}

/**
 * Kurze Bestätigung „Gespeichert“. Steht für alle Schritte an derselben Stelle, damit der Ansage-Bereich
 * eingehängt bleibt und Vorlesehilfen den Text ansagen.
 */
export function WizardSaveNotice({ visible, step }: WizardSaveNoticeProps) {
  const noticeRef = useRef<HTMLDivElement>(null);
  useNoticeClearOf(noticeRef, KEEP_CLEAR, visible, step);

  return (
    <div role="status" data-testid="wizard-save-notice" className={styles.status}>
      {visible && (
        <div ref={noticeRef} className={`save-notification ${styles.card}`} style={{ zIndex: cssVars.zIndex.navigation }}>
          <span className={styles.icon} aria-hidden="true">
            <Icons.Check />
          </span>
          Gespeichert
        </div>
      )}
    </div>
  );
}
