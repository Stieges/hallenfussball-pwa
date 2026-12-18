/**
 * ShortcutHelp – Übersicht der Tastenkürzel (Plan Cockpit v2 K1, @SL-153): Knopf „Tastenkürzel“ im schmalen Kopf und die Taste `?`.
 * Zeigt die Belegung für die links und rechts **angezeigten** Teams (nach „Seiten tauschen“ gilt die Anzeige, nicht Heim/Gast) und sagt,
 * dass in Eingabefeldern nichts auslöst und wie der Abpfiff per Tastatur geht (Knopf mit Tab wählen, Leertaste oder Eingabetaste etwa eine
 * Sekunde halten). Abschnitt „Strafstoßschießen“: die Tasten im Strafstoß-Dialog (@SL-286). Der Schalter zum Abschalten steht in den Einstellungen des Cockpits (@SL-189).
 */
import type { CSSProperties, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import { Button } from '../../ui/Button';
import { DialogSurface } from '../../ui/molecules/DialogSurface';
import { OEFFNEN_TASTE } from '../model/strafstossTaste';
import { istApple } from '../model/plattform';

export interface ShortcutHelpProps { isOpen: boolean; onClose: () => void }

const flaeche: CSSProperties = { display: 'flex', flexDirection: 'column', gap: cssVars.spacing.md, padding: cssVars.spacing.lg };
const liste: CSSProperties = { display: 'grid', gridTemplateColumns: 'auto 1fr', gap: `${cssVars.spacing.sm} ${cssVars.spacing.md}`, margin: 0, alignItems: 'center' };
const kbdStil: CSSProperties = {
  display: 'inline-block', minWidth: cssVars.spacing.lg, boxSizing: 'border-box', textAlign: 'center', padding: `0 ${cssVars.spacing.sm}`,
  border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.borderControl}`, borderRadius: cssVars.borderRadius.sm, fontFamily: 'inherit',
  fontSize: cssVars.fontSizes.md, fontWeight: cssVars.fontWeights.bold, color: cssVars.colors.textPrimary,
};
const notiz: CSSProperties = { margin: 0, color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.sm, lineHeight: cssVars.lineHeights.bodyMd };

const kopf: CSSProperties = { fontSize: cssVars.fontSizes.lg, margin: 0, padding: `${cssVars.spacing.md} ${cssVars.spacing.lg}`, borderBottom: `${cssVars.borderWidth.thin} solid ${cssVars.colors.border}` };
const abschnitt: CSSProperties = { display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm };

function Zeilen({ zeilen }: { zeilen: Array<[string, string]> }): ReactElement {
  return (
    <dl style={liste}>
      {zeilen.map(([taste, wirkung]) => (
        <div key={taste} style={{ display: 'contents' }}>
          <dt><kbd style={kbdStil}>{taste}</kbd></dt>
          <dd style={{ margin: 0 }}>{wirkung}</dd>
        </div>
      ))}
    </dl>
  );
}

function plattform(): string {
  if (typeof navigator === 'undefined') { return ''; }
  const n = navigator as Navigator & { userAgentData?: { platform?: string } };
  return n.userAgentData?.platform ?? n.platform ?? '';
}

export function ShortcutHelp({ isOpen, onClose }: ShortcutHelpProps): ReactElement | null {
  const { t } = useTranslation('cockpit');
  if (!isOpen) { return null; }
  const zeilen: Array<[string, string]> = [
    [t('tasten.leertaste'), t('tasten.uhr')],
    ['1', t('tasten.torLinks')],
    ['2', t('tasten.torRechts')],
    ['F', t('tasten.foulLinks')],
    ['J', t('tasten.foulRechts')],
    [istApple(plattform()) ? t('tasten.rueckgaengigCmd') : t('tasten.rueckgaengigStrg'), t('tasten.rueckgaengig')],
    ['?', t('tasten.uebersicht')],
  ];
  const apple = istApple(plattform());
  const strafstoss: Array<[string, string]> = [
    [OEFFNEN_TASTE, t('tasten.strafstoss.oeffnen')],
    [t('tasten.torOderEnter'), t('tasten.strafstoss.tor')],
    ['D', t('tasten.strafstoss.daneben')],
    ['Esc', t('tasten.strafstoss.schliessen')],
    [apple ? t('tasten.rueckgaengigCmd') : t('tasten.rueckgaengigStrg'), t('tasten.strafstoss.rueckgaengig')],
  ];
  return (
    <DialogSurface
      isOpen onClose={onClose} ariaLabel={t('tasten.titel')} testId="shortcut-help"
      header={<h2 style={kopf}>{t('tasten.titel')}</h2>}
      footer={<Button variant="primary" onClick={onClose} style={{ minHeight: cssVars.touchTargets.minimum, width: '100%' }}>{t('tasten.schliessen')}</Button>}
    >
      {/* tabIndex: der Inhalt scrollt bei niedrigen Fenstern, die Rollfläche braucht Tastaturzugang (axe scrollable-region-focusable) */}
      <div
        style={flaeche} tabIndex={0} role="region" aria-label={t('tasten.titel')} data-testid="shortcut-help-inhalt"
        data-overlap-ok="Scrollbereich des Dialogs: der Inhalt läuft unter dem festen Fuß weiter, keine Überdeckung"
      >
        <Zeilen zeilen={zeilen} />
        <section aria-labelledby="shortcut-help-strafstoss-titel" style={abschnitt} data-testid="shortcut-help-strafstoss">
          <h3 id="shortcut-help-strafstoss-titel" style={{ fontSize: cssVars.fontSizes.md, margin: 0 }}>{t('tasten.strafstossTitel')}</h3>
          <Zeilen zeilen={strafstoss} />
        </section>
        <p style={notiz}>{t('tasten.eingabefeld')}</p>
        <p style={notiz}>{t('tasten.abpfiff')}</p>
        <p style={notiz}>{t('tasten.abschalten')}</p>
      </div>
    </DialogSurface>
  );
}
