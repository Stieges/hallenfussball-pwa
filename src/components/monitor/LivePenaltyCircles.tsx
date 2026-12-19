/**
 * LivePenaltyCircles – laufende Zeitstrafen am Kasten der Live-Folie (@ZM-182, @ZM-183, @ZM-192; Mockup zeitstrafe-monitor
 * Variante A, Daniel 05.11.): innen in der Ecke unten links des Kastens, so groß wie der Pokal-Kreis, die älteste Strafe in
 * der Ecke, weitere rechts daneben ohne Lücke. Liegt absolut im Kasten: Kästen, Stand und Uhr verschieben sich nie (@ZM-151).
 * Die Restzeit rechnet `laufendeZeitstrafen` (core/view) in Serverzeit; der Ring tickt im Sekundentakt.
 */
import type { CSSProperties, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { displayLayout, mixHex } from '../../design-tokens';
import type { monitorThemes } from '../../design-tokens';
import { zeitstrafeRestText, type OeffentlicheZeitstrafen } from '../../core/view';
import { StrafKreis } from '../ui/atoms/StrafKreis';

const layout = displayLayout.scoreArea;
/** Höchstens so viele Kreise je Kasten (drei passen im freien Band unter der Ziffer, @ZM-192) */
const MAX_KREISE = 3;

/**
 * Kennt der Browser `color-mix`? Chromium 109 (alter Hallen-PC) kennt es nicht und verwirft die ganze Verlaufsangabe, der Ring
 * fehlte (@ZM-222). Ohne `CSS.supports` bleibt es bei der bisherigen Angabe. Bei jedem Aufruf geprüft, damit Tests den Browser nachstellen können.
 */
function kenntFarbMischung(): boolean {
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') {
    return true;
  }
  return CSS.supports('color', 'color-mix(in srgb, red, blue)');
}

export interface LivePenaltyCirclesProps {
  side: 'home' | 'away';
  zeitstrafen: OeffentlicheZeitstrafen;
  themeColors: (typeof monitorThemes)[keyof typeof monitorThemes];
}

export function LivePenaltyCircles({ side, zeitstrafen, themeColors }: LivePenaltyCirclesProps): ReactElement | null {
  const { t } = useTranslation('monitor');
  const liste = zeitstrafen[side].slice(0, MAX_KREISE);
  if (liste.length === 0) {
    return null;
  }
  const reihe: CSSProperties = {
    position: 'absolute',
    left: layout.penaltyInset,
    bottom: layout.penaltyInset,
    display: 'flex',
    gap: layout.penaltyGap,
    pointerEvents: 'none',
  };
  const farben = {
    ring: themeColors.text,
    // Alter Browser (@ZM-222): dieselbe deckende Mischfarbe, die der aktuelle Browser aus `color-mix` macht, in JS gerechnet
    spur: kenntFarbMischung()
      ? `color-mix(in srgb, ${themeColors.text} ${layout.penaltyTrackMix}, ${themeColors.background})`
      : mixHex(themeColors.background, themeColors.text, layout.penaltyTrackShare),
    scheibe: themeColors.background,
    text: themeColors.text,
  };
  return (
    <div style={reihe} data-testid={`live-penalties-${side}`}>
      {liste.map((strafe) => {
        const rest = zeitstrafeRestText(strafe);
        return (
          <StrafKreis
            key={strafe.id}
            nummer={strafe.nummer}
            anteil={strafe.anteil}
            durchmesser={layout.monitorCup}
            rand={layout.frameWidthSubtle}
            ringAnteil={layout.penaltyRingShare}
            zifferAnteil={layout.penaltyNumberShare}
            farben={farben}
            steht={zeitstrafen.steht}
            ariaLabel={strafe.nummer === null
              ? t('liveMatch.penaltyAriaNoNumber', { rest })
              : t('liveMatch.penaltyAria', { number: strafe.nummer, rest })}
          />
        );
      })}
    </div>
  );
}
