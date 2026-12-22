/**
 * Footer - Global footer with legal links
 *
 * Displays on all screens:
 * - Copyright notice
 * - Links: Impressum, Datenschutz (ohne Anmeldung erreichbar, @RE-001)
 *
 * Design: Konzept §2 (Footer-Komponente)
 */

import { type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cssVars, layoutHeights } from '../../design-tokens';
import { useIsMobile } from '../../hooks/useIsMobile';
import { LegalLinks } from './LegalLinks';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface FooterProps {
  /** @OB-022: am Handy steht eine feste untere Leiste (Dashboard, Turnierseiten); die Fußzeile reserviert ihre Höhe plus Safe-Area,
   *  damit Impressum und Datenschutz am Seitenende nicht darunter liegen. */
  untereLeiste?: boolean;
  /** @RE-001: Zuschauer-Seite – ihre feste untere Leiste (Spiele, Tabellen, Info) steht auf jeder Breite, nicht nur am Handy. */
  untereLeisteJederBreite?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function Footer({ untereLeiste = false, untereLeisteJederBreite = false }: FooterProps) {
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const { t } = useTranslation('common');
  const currentYear = new Date().getFullYear();

  // ---------------------------------------------------------------------------
  // Styles
  // ---------------------------------------------------------------------------

  const randAbstand = isMobile ? cssVars.spacing.md : cssVars.spacing.lg;
  const footerStyle: CSSProperties = {
    marginTop: 'auto',
    paddingTop: randAbstand,
    paddingLeft: randAbstand,
    paddingRight: randAbstand,
    // `--page-action-bar-h`: feste Leiste einer Seite auf jeder Breite (Statistik-Bericht, @DR-073).
    paddingBottom: (isMobile && untereLeiste) || untereLeisteJederBreite
      // die schwebende Leiste „Teilen · Als PDF“ des Spielplans (Höhe aus --schedule-action-bar-h) liegt über der unteren Leiste
      ? `calc(${cssVars.spacing.xl} + ${layoutHeights.bottomNav} + var(--schedule-action-bar-h, 0px) + var(--page-action-bar-h, 0px) + env(safe-area-inset-bottom, 0px))`
      : `calc(${randAbstand} + var(--page-action-bar-h, 0px))`,
    borderTop: `1px solid ${cssVars.colors.border}`,
    backgroundColor: cssVars.colors.background,
    textAlign: 'center',
  };

  const copyrightStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    color: cssVars.colors.textSecondary,
    marginBottom: cssVars.spacing.sm,
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <footer style={footerStyle}>
      <div style={copyrightStyle}>
        {t('footer.copyright', { year: currentYear })}
      </div>
      <LegalLinks testIdPrefix="footer" onOpen={(path) => void navigate(path)} />
    </footer>
  );
}

export default Footer;
