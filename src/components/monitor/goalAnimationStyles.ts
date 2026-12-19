/**
 * Stile der Tor-Einblendung (@ZM-083): Inline-Stile je Baustein und das CSS mit den Keyframes.
 * Die Dauer der Einblendung kommt aus EINER Quelle: dem Prop `animationDuration` der Komponente.
 * Die Komponente setzt sie als CSS-Variable `--goal-dauer` am Kasten; das CSS liest nur diese Variable.
 */
import type { CSSProperties } from 'react';
import { cssVars } from '../../design-tokens';

/** Name der CSS-Variable, die die Dauer der Einblendung trägt (gesetzt aus dem Prop). */
export const GOAL_DAUER_VAR = '--goal-dauer';

export function goalOverlayStyle(isHomeSide: boolean): CSSProperties {
  return {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: isHomeSide ? 'flex-start' : 'flex-end',
    padding: '8%',
    pointerEvents: 'none',
    zIndex: 2000,
  };
}

/** Kasten der Einblendung inkl. Dauer-Variable (aus dem Prop, nicht fest im CSS). */
export function goalCelebrationContainerStyle(isHomeSide: boolean, animationDurationMs: number): CSSProperties {
  return {
    [GOAL_DAUER_VAR]: `${animationDurationMs}ms`,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: cssVars.spacing.md,
    padding: 'clamp(24px, 4vw, 48px)',
    background: 'linear-gradient(135deg, rgba(0, 230, 118, 0.97) 0%, rgba(0, 180, 90, 0.97) 100%)',
    borderRadius: cssVars.borderRadius.xl,
    boxShadow: '0 0 100px rgba(0, 230, 118, 0.7), 0 20px 60px rgba(0, 0, 0, 0.5)',
    transformOrigin: isHomeSide ? 'left center' : 'right center',
    maxWidth: 'clamp(300px, 30vw, 450px)',
    textAlign: 'center',
  } as CSSProperties;
}

// Die Tor-Einblendung ist eine Animation, kein Symbol – eigene Grafik erlaubt (Entscheidung 16.11.); Überarbeitung der Animation nach dem Turnier.
// Die Grafik (`TorBallGrafik`, Noto Emoji, Apache-2.0) füllt den Kasten, der wie bisher mit der Fensterbreite wächst.
export const goalIconStyle: CSSProperties = {
  width: 'clamp(60px, 8vw, 100px)',
  height: 'clamp(60px, 8vw, 100px)',
};

export const goalTextStyle: CSSProperties = {
  fontSize: 'clamp(40px, 6vw, 72px)',
  fontWeight: cssVars.fontWeights.bold,
  color: cssVars.colors.onPrimary,
  fontFamily: cssVars.fontFamilies.heading,
  textTransform: 'uppercase',
  letterSpacing: '0.1em',
  textShadow: '2px 2px 4px rgba(255, 255, 255, 0.3)',
};

export const goalTeamNameStyle: CSSProperties = {
  fontSize: 'clamp(20px, 3vw, 32px)',
  fontWeight: cssVars.fontWeights.bold,
  color: cssVars.colors.onPrimary,
  opacity: 0.9,
};

export const goalScoreStyle: CSSProperties = {
  fontSize: 'clamp(28px, 4vw, 48px)',
  fontWeight: cssVars.fontWeights.bold,
  color: cssVars.colors.onPrimary,
  fontFamily: cssVars.fontFamilies.heading,
  marginTop: cssVars.spacing.xs,
};

/** CSS der Einblendung; die Dauer des Kastens liest `var(--goal-dauer)`, nie eine feste Zahl. */
export const GOAL_ANIMATION_CSS = `
  .goal-celebration-box {
    animation: goalPop var(${GOAL_DAUER_VAR}) ease-out forwards;
  }

  .goal-icon {
    animation: goalBounce 0.5s ease-out;
  }

  .confetti-piece {
    animation: confettiFall 1.5s ease-out forwards;
    will-change: transform, opacity;
  }

  @keyframes goalPop {
    0% {
      transform: scale(0);
      opacity: 0;
    }
    12% {
      transform: scale(1.1);
      opacity: 1;
    }
    20% {
      transform: scale(1);
    }
    80% {
      transform: scale(1);
      opacity: 1;
    }
    100% {
      transform: scale(0.95);
      opacity: 0;
    }
  }

  @keyframes goalBounce {
    0% {
      transform: translateY(0) scale(1);
    }
    30% {
      transform: translateY(-25px) scale(1.1);
    }
    60% {
      transform: translateY(0) scale(1);
    }
    80% {
      transform: translateY(-10px) scale(1.03);
    }
    100% {
      transform: translateY(0) scale(1);
    }
  }

  @keyframes confettiFall {
    0% {
      transform: translateY(0) rotate(0deg);
      opacity: 1;
    }
    100% {
      transform: translateY(80vh) rotate(540deg);
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .goal-celebration-box {
      animation: goalFadeSimple var(${GOAL_DAUER_VAR}) ease-out forwards;
    }

    .goal-icon {
      animation: none;
    }

    .confetti-piece {
      animation: none;
      opacity: 0;
    }

    @keyframes goalFadeSimple {
      0% { opacity: 0; }
      15% { opacity: 1; }
      85% { opacity: 1; }
      100% { opacity: 0; }
    }
  }
`;
