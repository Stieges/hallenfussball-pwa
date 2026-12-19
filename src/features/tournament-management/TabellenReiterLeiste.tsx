/**
 * Leiste der Reiter im Tab „Tabellen“ („Tabelle“ / „Gesamtplatzierung“ / „Endstand“) samt Taste „Vollbild“ der Gesamtplatzierung
 * (@OB-092). Die Taste steht in derselben Leiste rechts neben den Reitern, schwebt nicht (kein `position: fixed`), wandert beim
 * Scrollen mit und heißt nach dem Tippen „Vollbild beenden“. Am Handy bricht die Leiste um, nichts überdeckt etwas.
 */
import React, { type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../design-tokens';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import type { TabellenAnsicht } from './tabellenAnsicht';

export interface TabellenReiterLeisteProps {
  viewMode: TabellenAnsicht;
  onSelect: (view: TabellenAnsicht) => void;
  /** Turniermodus „Jeder gegen jeden“: der erste Reiter heißt „Tabelle“ statt „Gruppen“. */
  singleTable: boolean;
  /** Nach dem Abschluss gibt es die errechnete Gesamtplatzierung nicht mehr (@ET-045). */
  finished: boolean;
  isMobile: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

export const TabellenReiterLeiste: React.FC<TabellenReiterLeisteProps> = ({
  viewMode, onSelect, singleTable, finished, isMobile, isFullscreen, onToggleFullscreen,
}) => {
  const { t } = useTranslation('tournament');
  // Unter dem Tablet-Haltepunkt (1024 px) reicht der Platz neben den mittigen Reitern nicht für die Taste: eigene Zeile (N7)
  const { isMobileOrTablet } = useBreakpoint();
  const eigeneZeile = isMobile || isMobileOrTablet;
  const showFullscreen = viewMode === 'ranking';

  const leiste: CSSProperties = {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: cssVars.spacing.sm,
    marginBottom: cssVars.spacing.lg,
  };
  // Laptop und Tablet: gleich breite Ränder links und rechts, damit die Reiter in der Mitte stehen bleiben und die Taste rechts sitzt
  const rand: CSSProperties = { flex: '1 1 0', minWidth: 0, display: 'flex', justifyContent: 'flex-end' };
  // Der rechte Rand ist mindestens so breit wie die Taste („Vollbild beenden“ ist länger), sonst liefe sie in den letzten Reiter
  const randRechts: CSSProperties = { ...rand, minWidth: 'max-content' };

  const zeileRechts: CSSProperties = { flexBasis: '100%', display: 'flex', justifyContent: 'flex-end' };

  const group: CSSProperties = {
    display: 'inline-flex',
    gap: cssVars.spacing.xs, // F-10: die Segmente berühren sich nicht
    background: cssVars.colors.surface,
    borderRadius: cssVars.borderRadius.lg,
    padding: cssVars.spacing.xs,
    border: `1px solid ${cssVars.colors.borderControl}`,
  };

  const segment = (isActive: boolean): CSSProperties => ({
    padding: isMobile ? `${cssVars.spacing.sm} ${cssVars.spacing.md}` : `${cssVars.spacing.sm} ${cssVars.spacing.lg}`,
    background: isActive ? cssVars.colors.primary : 'transparent',
    color: isActive ? cssVars.colors.background : cssVars.colors.textSecondary,
    border: 'none',
    borderRadius: cssVars.borderRadius.md,
    fontSize: isMobile ? cssVars.fontSizes.sm : cssVars.fontSizes.md,
    fontWeight: isActive ? cssVars.fontWeights.semibold : cssVars.fontWeights.normal,
    cursor: 'pointer',
    transition: 'all 0.2s ease',
    minWidth: isMobile ? '80px' : '120px',
    minHeight: cssVars.touchTargets.minimum, // Touch-Ziel ≥ 44 px (R3-5, visual:metrics touch.min)
  });

  const fullscreenButton: CSSProperties = {
    padding: isMobile ? `${cssVars.spacing.sm} ${cssVars.spacing.md}` : `${cssVars.spacing.sm} ${cssVars.spacing.lg}`,
    minHeight: cssVars.touchTargets.minimum,
    background: cssVars.colors.primaryLight,
    border: `1px solid ${cssVars.colors.primary}`,
    borderRadius: cssVars.borderRadius.lg,
    color: cssVars.colors.primaryDark, // Schrift auf dem getönten Grund: primary erreicht im hellen Thema nur 4,44 : 1 (visual:metrics), primaryDark mehr als 4,5 : 1
    fontSize: isMobile ? cssVars.fontSizes.sm : cssVars.fontSizes.md,
    fontWeight: cssVars.fontWeights.semibold,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    display: 'inline-grid',
    justifyItems: 'center',
    alignItems: 'center', // Text senkrecht mittig in der Mindesthöhe (H1)
    transition: 'all 0.2s ease',
  };

  // Feste Breite für beide Beschriftungen: beide stehen in derselben Zelle, die gerade nicht gültige ist unsichtbar. So springen
  // die Reiter beim Tippen nicht (Review PR #673, N2).
  const zelle: CSSProperties = { gridArea: '1 / 1' };
  const unsichtbar: CSSProperties = { ...zelle, visibility: 'hidden' };
  const label = (text: string, aktiv: boolean) => (
    <span style={aktiv ? zelle : unsichtbar} aria-hidden={aktiv ? undefined : true}>{text}</span>
  );
  const taste = showFullscreen ? (
    <button type="button" onClick={onToggleFullscreen} style={fullscreenButton} data-testid="tabellen-vollbild">
      {label(t('ranking.fullscreen'), !isFullscreen)}
      {label(t('ranking.exitFullscreen'), isFullscreen)}
    </button>
  ) : null;

  return (
    <div style={leiste} data-testid="tabellen-reiter-leiste">
      {!eigeneZeile && <div style={rand} aria-hidden="true" />}
      <div style={group}>
        <button style={segment(viewMode === 'groups')} onClick={() => onSelect('groups')}>
          {singleTable ? t('tables.single') : t('tables.groups')}
        </button>
        {!finished && (
          <button style={segment(viewMode === 'ranking')} onClick={() => onSelect('ranking')}>
            {t('ranking.title')}
          </button>
        )}
        <button style={segment(viewMode === 'final')} onClick={() => onSelect('final')} data-testid="tabellen-view-final">
          {t('finalStandings.tab')}
        </button>
      </div>
      {eigeneZeile
        ? (taste !== null && <div style={zeileRechts}>{taste}</div>) // Handy und Tablet: eigene Zeile, rechtsbündig – die Taste bleibt beim Wechsel der Beschriftung an ihrem rechten Rand
        : <div style={randRechts}>{taste}</div>}
    </div>
  );
};
