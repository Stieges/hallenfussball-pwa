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
import { PenaltyKeyChip } from './PenaltyKeyChip';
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
  /** Feld der Schützennummer (der Dialog setzt den Fokus dorthin, wenn per Taste „Treffer“/„Fehlschuss“ gewählt wurde). */
  nummerRef?: Ref<HTMLInputElement>;
  /** Tasten sind an (@SL-286): `T`/`Enter` und `D` gelten; nur dann stehen Hinweise da. */
  tasten?: boolean;
  /** Mit Maus oder Trackpad: Tasten-Hinweise in den Knöpfen. */
  hinweise?: boolean;
  /** Per Taste gewählt, die Nummer steht aus: `true` = Treffer, `false` = Fehlschuss. */
  wartet?: boolean | null;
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
const tasteStil: CSSProperties = { position: 'relative', minHeight: cssVars.touchTargets.primary, width: '100%', fontSize: cssVars.fontSizes.xl, fontWeight: cssVars.fontWeights.bold };
const siegerStil: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: cssVars.spacing.md, padding: cssVars.spacing.md, border: `${cssVars.borderWidth.medium} solid ${cssVars.colors.medalGold}`,
  borderRadius: cssVars.borderRadius.md, background: cssVars.colors.surfaceLight, fontSize: cssVars.fontSizes.xl, fontWeight: cssVars.fontWeights.extrabold, lineHeight: 1.25, color: cssVars.colors.textPrimary,
};

const wartetStil: CSSProperties = { position: 'absolute', width: cssVars.sizing.hairline, height: cssVars.sizing.hairline, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap', margin: 0, padding: 0, border: 0 };

export function PenaltyShotPanel({ entschieden, siegerText, runde, team, suddenDeath, nummer, onNummer, busy, onShot, hauptRef, nummerRef, tasten = false, hinweise = false, wartet = null }: PenaltyShotPanelProps): ReactElement {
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
      <PenaltyShooterNumber value={nummer} onChange={onNummer} inputRef={nummerRef} chips={hinweise && wartet !== null} />
      {/* Live-Region von Anfang an im DOM, nur der Text wechselt (Bildschirmleser lesen eingefügte Regionen nicht immer vor); nur für Vorleser, kein sichtbarer Hinweis */}
      <p style={wartetStil} role="status" data-testid="penalty-nummer-hinweis">{wartet === null ? '' : t(wartet ? 'strafstoss.tasten.wartetTor' : 'strafstoss.tasten.wartetDaneben')}</p>
      <div style={tastenStil} data-schusstaste>
        <Button ref={hauptRef} variant="primary" size="lg" style={tasteStil} icon={<MatchIcons.Ball size={cssVars.iconSizes.md} />} disabled={busy}
          onClick={() => { onShot(true); }} data-testid="penalty-shot-scored" data-primary aria-keyshortcuts={tasten ? 'T Enter' : undefined}>
          {t('strafstoss.tor')}{hinweise && <PenaltyKeyChip taste="T" testId="penalty-taste-tor" />}
        </Button>
        <Button variant="secondary" size="lg" style={tasteStil} icon={<span style={{ color: cssVars.colors.error, display: 'inline-flex' }}><Icons.X size={cssVars.iconSizes.md} /></span>} disabled={busy}
          onClick={() => { onShot(false); }} data-testid="penalty-shot-missed" aria-keyshortcuts={tasten ? 'D' : undefined}>
          {t('strafstoss.daneben')}{hinweise && <PenaltyKeyChip taste="D" testId="penalty-taste-daneben" />}
        </Button>
      </div>
    </section>
  );
}
