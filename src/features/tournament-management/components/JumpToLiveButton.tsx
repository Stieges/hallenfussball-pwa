/**
 * JumpToLiveButton – die schwebende Taste „Zum laufenden Spiel“ (@ZP-109, Variante B, Daniel 09.11.): eine dunkle Pille mit heller
 * Schrift, einzeilig, unten mittig. Sie erscheint nur unter 1280 Bildpunkten, nur wenn die Karte des laufenden Spiels aus dem Bild
 * gescrollt ist und die Seite mehr als `SHOW_AFTER_SCROLL` Bildpunkte gescrollt wurde; sie springt zur Karte und verschwindet,
 * sobald die Karte wieder im Bild ist; danach hat die Karte den Fokus. Sie liegt nie über Fußzeile, Navigationsleiste und der Leiste „Teilen · Als PDF“.
 * Solange ein Blatt oder Dialog offen ist, steht sie nicht (sie verdeckt nie eine Taste des Blatts).
 * Beobachtet wird die Karte (`IntersectionObserver`), kein Wartezeit-Raten.
 */
import { useEffect, useState, type CSSProperties, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars, iconSizeValues } from '../../../design-tokens';
import { breakpointValues } from '../../../design-tokens/breakpoints';
import { Icons } from '../../../components/ui/Icons';
import { useIstBlattOffen } from '../../../components/ui/molecules/dialogScrollLock';
import { footerLiftOf, jumpButtonBottom } from './jumpToLivePosition';
import { ueberBalken } from '../../../components/offlineBalken';

/** Erst nach so viel Scrollen (Bildpunkte) kann die Taste erscheinen (@ZP-109) */
export const SHOW_AFTER_SCROLL = 200;

export interface JumpToLiveButtonProps {
  /** Die Karte des laufenden Spiels, auf die die Taste springt */
  targetId: string;
}

const buttonStyle: CSSProperties = {
  position: 'fixed',
  left: '50%',
  transform: 'translateX(-50%)',
  zIndex: cssVars.zIndex.floating,
  display: 'inline-flex',
  alignItems: 'center',
  gap: cssVars.spacing.xs,
  minHeight: cssVars.touchTargets.primary,
  padding: `0 ${cssVars.spacing.lg}`,
  border: 'none',
  borderRadius: cssVars.borderRadius.full,
  background: cssVars.colors.textPrimary,
  color: cssVars.colors.background,
  fontSize: cssVars.fontSizes.md,
  fontWeight: cssVars.fontWeights.bold,
  fontFamily: 'inherit',
  whiteSpace: 'nowrap',
  boxShadow: cssVars.shadows.md,
  cursor: 'pointer',
};

const narrow = (): boolean => window.innerWidth < breakpointValues.wide;
const phone = (): boolean => window.innerWidth < breakpointValues.tablet;

export function JumpToLiveButton({ targetId }: JumpToLiveButtonProps): ReactElement | null {
  const { t } = useTranslation('tournament');
  const [visible, setVisible] = useState(false);
  const [onPhone, setOnPhone] = useState(false);
  const [footerLift, setFooterLift] = useState(0);
  const blattOffen = useIstBlattOffen();

  useEffect(() => {
    const target = document.querySelector(`[data-testid="${targetId}"]`);
    if (target === null || typeof IntersectionObserver === 'undefined') {
      setVisible(false);
      return undefined;
    }
    let inView = true;
    const update = (): void => {
      setVisible(narrow() && !inView && window.scrollY > SHOW_AFTER_SCROLL);
      setOnPhone(phone());
      setFooterLift(footerLiftOf(document.querySelectorAll('footer'), window.innerHeight));
    };
    const observer = new IntersectionObserver((entries) => {
      inView = entries[0]?.isIntersecting ?? true;
      update();
    });
    observer.observe(target);
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [targetId]);

  if (!visible || blattOffen) {
    return null;
  }
  const jump = (): void => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const target = document.querySelector<HTMLElement>(`[data-testid="${targetId}"]`);
    target?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    // Tastatur und Bildschirmleser landen auf der Karte (sie trägt tabIndex -1 und einen Namen), ohne dass der Fokus das Scrollen stört
    target?.focus({ preventScroll: true });
  };
  return (
    <button type="button" style={{ ...buttonStyle, bottom: `max(${jumpButtonBottom(onPhone, footerLift)}, ${ueberBalken(jumpButtonBottom(onPhone))})` }} onClick={jump} data-testid="schedule-jump-to-live">
      <Icons.ArrowUp size={iconSizeValues.sm} />
      {t('scheduleCurrent.jumpToLive')}
    </button>
  );
}
