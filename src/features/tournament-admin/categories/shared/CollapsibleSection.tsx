/**
 * CollapsibleSection - Expandable Content Section
 *
 * Collapsible card section with header, toggle, and content area.
 * Used throughout admin center for organizing settings.
 */

import { useState, ReactNode, CSSProperties } from 'react';
import { cssVars, iconSizeValues } from '../../../../design-tokens';
import { Icons } from '../../../../components/ui/Icons';

// =============================================================================
// STYLES
// =============================================================================

const styles = {
  container: {
    background: cssVars.colors.surface,
    border: `1px solid ${cssVars.colors.border}`,
    borderRadius: cssVars.borderRadius.lg,
    overflow: 'hidden',
  } as CSSProperties,

  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: cssVars.spacing.md,
    cursor: 'pointer',
    userSelect: 'none',
    transition: 'background 0.15s ease',
  } as CSSProperties,

  headerHover: {
    background: cssVars.colors.surfaceHover,
  } as CSSProperties,

  headerContent: {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.sm,
    flex: 1,
  } as CSSProperties,

  icon: {
    display: 'flex',
    flexShrink: 0,
    color: cssVars.colors.textSecondary,
  } as CSSProperties,

  title: {
    fontSize: cssVars.fontSizes.bodyMd,
    fontWeight: cssVars.fontWeights.medium,
    color: cssVars.colors.textPrimary,
  } as CSSProperties,

  badge: {
    background: cssVars.colors.primarySubtle,
    color: cssVars.colors.primary,
    fontSize: cssVars.fontSizes.labelSm,
    fontWeight: cssVars.fontWeights.medium,
    padding: '2px 8px',
    borderRadius: cssVars.borderRadius.full,
    marginLeft: cssVars.spacing.sm,
  } as CSSProperties,

  toggle: {
    display: 'flex',
    flexShrink: 0,
    color: cssVars.colors.textSecondary,
  } as CSSProperties,

  content: {
    padding: cssVars.spacing.md,
    paddingTop: 0,
    borderTop: `1px solid ${cssVars.colors.border}`,
  } as CSSProperties,

  contentInner: {
    paddingTop: cssVars.spacing.md,
  } as CSSProperties,
} as const;

// =============================================================================
// PROPS
// =============================================================================

interface CollapsibleSectionProps {
  /** Nur wenn das Symbol einen Zustand zeigt (gesperrter Abschnitt: Schloss); sonst steht nur das Wort (@OB-038). */
  icon?: ReactNode;
  title: string;
  badge?: string;
  defaultOpen?: boolean;
  /** Inhalt darf über den Rand ragen (Aufklapp-Farbwähler); die Rundungen trägt dann die Kopfzeile selbst. Vorgabe: abgeschnitten. */
  overflowVisible?: boolean;
  children: ReactNode;
}

// =============================================================================
// COMPONENT
// =============================================================================

export function CollapsibleSection({
  icon,
  title,
  badge,
  defaultOpen = false,
  overflowVisible = false,
  children,
}: CollapsibleSectionProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div style={overflowVisible ? { ...styles.container, overflow: 'visible' } : styles.container}>
      <div
        style={{
          ...styles.header,
          ...(overflowVisible ? { borderRadius: isOpen ? `${cssVars.borderRadius.lg} ${cssVars.borderRadius.lg} 0 0` : cssVars.borderRadius.lg } : {}),
          ...(isHovered ? styles.headerHover : {}),
        }}
        onClick={() => setIsOpen(!isOpen)}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsOpen(!isOpen);
          }
        }}
        aria-expanded={isOpen}
      >
        <div style={styles.headerContent}>
          {icon && <span style={styles.icon}>{icon}</span>}
          <span style={styles.title}>{title}</span>
          {badge && <span style={styles.badge}>{badge}</span>}
        </div>
        <span style={styles.toggle}>
          {isOpen ? <Icons.ChevronUp size={iconSizeValues.md} /> : <Icons.ChevronDown size={iconSizeValues.md} />}
        </span>
      </div>
      {isOpen && (
        <div style={styles.content}>
          <div style={styles.contentInner}>{children}</div>
        </div>
      )}
    </div>
  );
}

export default CollapsibleSection;
