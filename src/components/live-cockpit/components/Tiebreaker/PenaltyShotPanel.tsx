/**
 * Block über der Fußleiste des Strafstoß-Dialogs: Ansage „Runde n: X schießt“, Schützennummer, TOR/DANEBEN (bzw. die Siegerzeile).
 * Er scrollt nicht mit: die Haupttaste bleibt bei jeder Rundenzahl und auf kleinen Fenstern (360×640) ohne Scrollen erreichbar.
 */
import type { CSSProperties, ReactElement } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { cssVars } from '../../../../design-tokens';
import { useIsMobile } from '../../../../hooks/useIsMobile';
import { dialogStile } from './penaltyShootoutDialogStyles';
import { PenaltyShooterNumber } from './PenaltyShooterNumber';

interface PenaltyShotPanelProps {
  entschieden: boolean;
  siegerText: string;
  runde: number;
  team: string;
  nummer: string;
  onNummer: (wert: string) => void;
  busy: boolean;
  onShot: (scored: boolean) => void;
}

export function PenaltyShotPanel({ entschieden, siegerText, runde, team, nummer, onNummer, busy, onShot }: PenaltyShotPanelProps): ReactElement {
  const { t } = useTranslation('cockpit');
  const isMobile = useIsMobile();
  const { promptStyle, actionsStyle, actionButtonStyle } = dialogStile(isMobile);
  const blockStil: CSSProperties = {
    flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: cssVars.spacing.sm, width: '100%',
    padding: isMobile ? cssVars.spacing.md : cssVars.spacing.lg, background: cssVars.colors.surfaceElevated, borderTop: `1px solid ${cssVars.colors.border}`,
  };
  return (
    <div style={blockStil} data-testid="penalty-shot-panel">
      {entschieden ? (
        <div style={{ ...promptStyle, background: cssVars.colors.primaryLight, color: cssVars.colors.primary }}>✓ {siegerText}</div>
      ) : (
        <>
          <div style={promptStyle}>
            <Trans ns="cockpit" i18nKey="strafstoss.schiesst" values={{ runde, team }} components={{ strong: <strong /> }} />
          </div>
          <PenaltyShooterNumber value={nummer} onChange={onNummer} />
          <div style={actionsStyle}>
            <button style={actionButtonStyle('goal')} onClick={() => { onShot(true); }} disabled={busy} type="button" data-testid="penalty-shot-scored" data-primary>
              <span>⚽</span>
              <span>{t('strafstoss.tor')}</span>
            </button>
            <button style={actionButtonStyle('miss')} onClick={() => { onShot(false); }} disabled={busy} type="button" data-testid="penalty-shot-missed">
              <span>✖</span>
              <span>{t('strafstoss.daneben')}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
