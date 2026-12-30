/**
 * Eine Karte „Nicht übernommen“ (@LZ-102): worum es geht, was passiert ist, was zu tun ist, wann. „Erledigt“ hakt nur ab; bei einer
 * Gruppe ist „Zur Tabelle“ die Haupttaste und führt dorthin, wo sie neu abgeschlossen wird. Keine Personennamen (wie die Folgen-Hinweise).
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { Icons } from '../../components/ui/Icons';
import { cssVars, iconSizeValues } from '../../design-tokens';
import { useLooseT } from '../klaerungsliste/useLooseT';
import type { KlaerungBeschreibung } from './klaerungText';

export interface KlaerungKarteProps {
  id: number;
  beschreibung: KlaerungBeschreibung;
  createdAt: string;
  hervorgehoben: boolean;
  /** Ohne Netz: Taste sichtbar, aber gesperrt. */
  gesperrt: boolean;
  busy: boolean;
  onErledigen: () => void;
  onZurTabelle?: () => void;
}

const karte = (hervorgehoben: boolean): CSSProperties => ({
  display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm, minWidth: 0, padding: cssVars.spacing.md,
  borderRadius: cssVars.borderRadius.md, background: cssVars.colors.surface,
  border: `${hervorgehoben ? cssVars.borderWidth.medium : cssVars.borderWidth.thin} solid ${hervorgehoben ? cssVars.colors.warningBorderStrong : cssVars.colors.border}`,
});
const kopf: CSSProperties = { display: 'flex', alignItems: 'center', gap: cssVars.spacing.sm, color: cssVars.colors.textPrimary, fontWeight: cssVars.fontWeights.semibold, fontSize: cssVars.fontSizes.md };
const satzStil: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.md, color: cssVars.colors.textPrimary, overflowWrap: 'break-word' };
const wann: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textSecondary };
const reihe: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: cssVars.spacing.sm };

export function KlaerungKarte(p: KlaerungKarteProps) {
  const t = useLooseT();
  const { i18n } = useTranslation('tournament');
  const wurzel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (p.hervorgehoben) {
      wurzel.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [p.hervorgehoben]);
  const zeit = new Date(p.createdAt).toLocaleString(i18n.language, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return (
    <div ref={wurzel} style={karte(p.hervorgehoben)} data-testid={`konflikt-karte-${p.id}`} data-hervorgehoben={String(p.hervorgehoben)}>
      <div style={kopf}>
        <span style={{ color: cssVars.colors.warning, display: 'flex' }} aria-hidden="true"><Icons.AlertTriangle size={iconSizeValues.sm} /></span>
        <span data-testid="konflikt-titel">{p.beschreibung.titel}</span>
      </div>
      <p style={satzStil} data-testid={`konflikt-satz-${p.id}`}>{p.beschreibung.satz}</p>
      <p style={satzStil} data-testid={`konflikt-hinweis-${p.id}`}>{p.beschreibung.hinweis}</p>
      <p style={wann}>{t('tournament:offenePunkte.konflikte.wann', { zeit })}</p>
      <div style={reihe}>
        {p.onZurTabelle !== undefined && (
          <Button variant="primary" onClick={p.onZurTabelle} data-testid={`konflikt-tabelle-${p.id}`}>
            {t('tournament:offenePunkte.konflikte.zurTabelle')}
          </Button>
        )}
        <Button variant="secondary" disabled={p.gesperrt || p.busy} onClick={p.onErledigen} data-testid={`konflikt-erledigt-${p.id}`}>
          {t('tournament:offenePunkte.konflikte.erledigt')}
        </Button>
      </div>
    </div>
  );
}
