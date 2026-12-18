/**
 * Aufgabe des Strafstoß-Dialogs (Variante A „Aufgabe zuerst“): oben groß „Runde n · Team schießt“, darunter Schützennummer und
 * TOR/DANEBEN (bzw. die Siegerzeile). TOR trägt `data-primary` und bekommt beim Öffnen den Fokus (`hauptRef`).
 */
import type { CSSProperties, ReactElement, Ref } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { cssVars } from '../../../../design-tokens';
import { Button } from '../../../ui/Button';
import { Icons } from '../../../ui/Icons';
import { MatchIcons } from '../../../ui/IconsMatch';
import { PenaltyShooterNumber } from './PenaltyShooterNumber';

interface PenaltyShotPanelProps {
  entschieden: boolean;
  siegerText: string;
  runde: number;
  team: string;
  suddenDeath: boolean;
  nummer: string;
  onNummer: (wert: string) => void;
  busy: boolean;
  onShot: (scored: boolean) => void;
  hauptRef: Ref<HTMLButtonElement>;
}

const abschnittStil: CSSProperties = { display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm };
const ansageStil: CSSProperties = {
  margin: 0, fontSize: cssVars.fontSizes.xxl, lineHeight: 1.2, fontWeight: cssVars.fontWeights.extrabold, color: cssVars.colors.textPrimary,
  overflowWrap: 'anywhere', textWrap: 'balance',
};
const sdStil: CSSProperties = {
  display: 'inline-block', marginLeft: cssVars.spacing.sm, padding: `2px ${cssVars.spacing.sm}`, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.warningBorder}`,
  background: cssVars.colors.warningSubtle, borderRadius: cssVars.borderRadius.sm, fontSize: cssVars.fontSizes.sm, fontWeight: cssVars.fontWeights.bold, verticalAlign: 'middle',
};
const tastenStil: CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: cssVars.spacing.sm };
const tasteStil: CSSProperties = { minHeight: cssVars.touchTargets.primary, width: '100%', fontSize: cssVars.fontSizes.xl, fontWeight: cssVars.fontWeights.bold };
const siegerStil: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: cssVars.spacing.md, padding: cssVars.spacing.md, border: `${cssVars.borderWidth.medium} solid ${cssVars.colors.medalGold}`,
  borderRadius: cssVars.borderRadius.md, background: cssVars.colors.surfaceLight, fontSize: cssVars.fontSizes.xl, fontWeight: cssVars.fontWeights.extrabold, lineHeight: 1.25, color: cssVars.colors.textPrimary,
};

export function PenaltyShotPanel({ entschieden, siegerText, runde, team, suddenDeath, nummer, onNummer, busy, onShot, hauptRef }: PenaltyShotPanelProps): ReactElement {
  const { t } = useTranslation('cockpit');
  if (entschieden) {
    return (
      <section style={abschnittStil} data-testid="penalty-shot-panel">
        <div style={siegerStil} role="status" data-testid="penalty-winner">
          <span style={{ color: cssVars.colors.medalGold, display: 'inline-flex' }}><Icons.Trophy size={cssVars.iconSizes.lg} /></span>
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{siegerText}</span>
        </div>
      </section>
    );
  }
  return (
    <section style={abschnittStil} data-testid="penalty-shot-panel">
      <h2 style={ansageStil} aria-live="polite" data-testid="penalty-prompt">
        <Trans ns="cockpit" i18nKey="strafstoss.schiesst" values={{ runde, team }} components={{ strong: <strong /> }} />
        {suddenDeath && <span style={sdStil} data-testid="penalty-sudden-death">{t('strafstoss.suddenDeath')}</span>}
      </h2>
      <PenaltyShooterNumber value={nummer} onChange={onNummer} />
      <div style={tastenStil}>
        <Button ref={hauptRef} variant="primary" size="lg" style={tasteStil} icon={<MatchIcons.Ball size={cssVars.iconSizes.md} />} disabled={busy}
          onClick={() => { onShot(true); }} data-testid="penalty-shot-scored" data-primary>
          {t('strafstoss.tor')}
        </Button>
        <Button variant="secondary" size="lg" style={tasteStil} icon={<span style={{ color: cssVars.colors.error, display: 'inline-flex' }}><Icons.X size={cssVars.iconSizes.md} /></span>} disabled={busy}
          onClick={() => { onShot(false); }} data-testid="penalty-shot-missed">
          {t('strafstoss.daneben')}
        </Button>
      </div>
    </section>
  );
}
