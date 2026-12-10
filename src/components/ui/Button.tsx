import React, { CSSProperties, ReactNode, useState, useEffect } from 'react';
import { cssVars } from '../../design-tokens'
import { transitions } from '../../styles/motion';

interface ButtonProps {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: ReactNode;
  iconPosition?: 'left' | 'right';
  disabled?: boolean;
  fullWidth?: boolean;
  style?: CSSProperties;
  /** Accessible label for screen readers (required for icon-only buttons) */
  'aria-label'?: string;
  /** Tastenkürzel des Knopfs für Hilfstechnik, z. B. „1“ (Cockpit, @SL-153) */
  'aria-keyshortcuts'?: string;
  /** Umschalt-Taste: gewählt oder nicht (z. B. Leibchen-Seite im Cockpit, @SL-137) */
  'aria-pressed'?: boolean;
  /** Id eines Hinweises, der zur Taste gehört (z. B. „Erst Ergebnis eintragen“ bei gesperrter Taste, @FU-145) */
  'aria-describedby'?: string;
  /** Tooltip (z. B. Klartext zu einem reinen Symbol-Knopf, @OB-021) */
  title?: string;
  /** Button type attribute */
  type?: 'button' | 'submit' | 'reset';
  /** Enable press effect (scale down on press). Default: true */
  pressEffect?: boolean;
  /**
   * Die Aktion läuft, die Beschriftung bleibt sichtbar (anders als `loading`, das nur den Kreisel zeigt): `aria-busy`, nicht
   * antippbar, der Fokus bleibt auf der Taste. Vorgabe: folgt `loading`.
   */
  busy?: boolean;
  /** Loading state - shows spinner and disables button */
  loading?: boolean;
  /** Test ID for E2E testing */
  'data-testid'?: string;
  /** Markiert die Haupttaste einer Ansicht für die visuelle Prüfung (Skill visuelle-pruefung) */
  'data-primary'?: boolean;
  /** Ref auf das nativ gerenderte Button-Element (z. B. Fokus-Ziele, G2) */
  ref?: React.Ref<HTMLButtonElement>;
}

/** Loading spinner - declared outside component to prevent recreation on each render */
const LoadingSpinner = () => (
  <span
    style={{
      display: 'inline-block',
      width: '1em',
      height: '1em',
      border: '2px solid currentColor',
      borderRightColor: 'transparent',
      borderRadius: '50%',
      animation: 'spin 1s linear infinite',
    }}
    aria-hidden="true"
  />
);

export const Button: React.FC<ButtonProps> = ({
  children,
  onClick,
  variant = 'primary',
  size = 'md',
  icon,
  iconPosition = 'left',
  disabled = false,
  fullWidth = false,
  style = {},
  'aria-label': ariaLabel,
  'aria-keyshortcuts': ariaKeyshortcuts,
  'aria-pressed': ariaPressed,
  'aria-describedby': ariaDescribedby,
  title,
  type = 'button',
  pressEffect = true,
  busy,
  loading = false,
  'data-testid': testId,
  'data-primary': isPrimaryMarker,
  ref,
}) => {
  const [isPressed, setIsPressed] = useState(false);
  const [isFocusVisible, setIsFocusVisible] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Check for reduced motion preference
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mediaQuery.matches);

    const handleChange = (e: MediaQueryListEvent) => {
      setPrefersReducedMotion(e.matches);
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const isDisabled = disabled || loading;
  const blocked = isDisabled || busy === true; // `busy`: nicht antippbar, aber nicht „disabled“ – der Fokus bleibt auf der Taste (Review #395 m-3)
  const shouldAnimate = pressEffect && !prefersReducedMotion && !isDisabled;

  const handlePressStart = () => {
    if (shouldAnimate) {
      setIsPressed(true);
    }
  };

  const handlePressEnd = () => {
    setIsPressed(false);
  };

  // Focus-visible detection (keyboard focus only)
  const handleFocus = (e: React.FocusEvent) => {
    // Check if focus was triggered by keyboard (not mouse/touch)
    if (e.target.matches(':focus-visible')) {
      setIsFocusVisible(true);
    }
  };

  const handleBlur = () => {
    setIsFocusVisible(false);
  };

  const baseStyles: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: cssVars.spacing.sm,
    border: 'none',
    borderRadius: cssVars.borderRadius.md,
    fontWeight: cssVars.fontWeights.bold,
    cursor: isDisabled ? 'not-allowed' : 'pointer',
    transition: `all 0.2s ease, ${transitions.buttonPress}`,
    fontFamily: cssVars.fontFamilies.body,
    width: fullWidth ? '100%' : 'auto',
    opacity: isDisabled ? 0.5 : 1,
    transform: isPressed ? 'scale(0.97)' : 'scale(1)',
    touchAction: 'manipulation', // Disable 300ms tap delay on mobile
    outline: 'none',
    boxShadow: isFocusVisible ? `0 0 0 3px ${cssVars.colors.focusRing}` : 'none',
  };

  const sizeStyles: Record<string, CSSProperties> = {
    sm: {
      padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`,
      fontSize: cssVars.fontSizes.sm,
      minHeight: '44px', // WCAG: 44px minimum touch target
    },
    md: {
      padding: `${cssVars.spacing.md} ${cssVars.spacing.lg}`,
      fontSize: cssVars.fontSizes.md,
      minHeight: '44px', // WCAG: 44px minimum touch target
    },
    lg: {
      padding: `${cssVars.spacing.lg} ${cssVars.spacing.xl}`,
      fontSize: cssVars.fontSizes.lg,
      minHeight: '48px', // Larger touch target for primary actions
    },
  };

  const variantStyles: Record<string, CSSProperties> = {
    primary: {
      background: cssVars.colors.primary,
      color: cssVars.colors.onPrimary, // C-PRIMAER-VERLAUF-KONTRAST: Vollfläche, >= 4,5 : 1 in jeder Darstellung
    },
    secondary: {
      background: cssVars.colors.surface,
      color: cssVars.colors.textPrimary,
      border: `1px solid ${cssVars.colors.borderControl}`,
    },
    ghost: {
      background: 'transparent',
      color: cssVars.colors.textSecondary,
    },
    danger: {
      background: cssVars.colors.error,
      color: cssVars.colors.onError, // C-DANGER-KONTRAST: >= 4,5 : 1 in jeder Darstellung
    },
  };

  const combinedStyles: CSSProperties = {
    ...baseStyles,
    ...sizeStyles[size],
    ...variantStyles[variant],
    ...style,
  };

  return (
    <button
      ref={ref}
      type={type}
      onClick={blocked ? undefined : onClick}
      disabled={isDisabled}
      style={combinedStyles}
      aria-label={ariaLabel}
      aria-keyshortcuts={ariaKeyshortcuts}
      aria-pressed={ariaPressed}
      aria-describedby={ariaDescribedby}
      title={title}
      aria-disabled={blocked}
      aria-busy={busy ?? loading}
      data-testid={testId}
      data-primary={isPrimaryMarker ? '' : undefined}
      onMouseDown={handlePressStart}
      onMouseUp={handlePressEnd}
      onMouseLeave={handlePressEnd}
      onTouchStart={handlePressStart}
      onTouchEnd={handlePressEnd}
      onTouchCancel={handlePressEnd}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      {loading ? (
        <LoadingSpinner />
      ) : (
        <>
          {icon && iconPosition === 'left' && (
            <span style={{ display: 'flex' }} aria-hidden="true">{icon}</span>
          )}
          {children}
          {icon && iconPosition === 'right' && (
            <span style={{ display: 'flex' }} aria-hidden="true">{icon}</span>
          )}
        </>
      )}
    </button>
  );
};
