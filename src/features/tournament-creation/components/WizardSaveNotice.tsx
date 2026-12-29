import { Icons } from '../../../components/ui';
import { cssVars } from '../../../design-tokens';
import styles from './WizardSaveNotice.module.css';

interface WizardSaveNoticeProps {
  visible: boolean;
  /** Steht in der Fußleiste (deren Kasten muss positioniert sein): Handy und Tablet rücken die Meldung darüber. */
  aboveFooter?: boolean;
}

/** Kurze Bestätigung „Gespeichert“. Der Ansage-Bereich bleibt stehen, damit Vorlesehilfen den Text ansagen. */
export function WizardSaveNotice({ visible, aboveFooter = false }: WizardSaveNoticeProps) {
  return (
    <div role="status" data-testid="wizard-save-notice">
      {visible && (
        <div
          className={`save-notification ${styles.card}${aboveFooter ? ` ${styles.aboveFooter}` : ''}`}
          style={{ zIndex: cssVars.zIndex.navigation }}
        >
          <span className={styles.icon} aria-hidden="true">
            <Icons.Check />
          </span>
          Gespeichert
        </div>
      )}
    </div>
  );
}
