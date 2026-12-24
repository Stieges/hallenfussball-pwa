import React, { useState, useRef, useEffect, CSSProperties } from 'react';
import { HexColorPicker } from 'react-colorful';
import { cssVars, iconSizeValues } from '../../design-tokens';
import { Icons } from './Icons';
import { wizardJerseyPresets } from '../../design-tokens/colors/palette';
import { useTranslation } from 'react-i18next';
import { ColorDot } from './atoms/ColorDot';
import { UnknownColorOption } from './molecules/UnknownColorOption';

/**
 * Default jersey color presets (common team colors)
 */
const JERSEY_COLOR_PRESETS: string[] = [...wizardJerseyPresets];

interface ColorPickerProps {
  /** Label text */
  label?: string;
  /** Current color value (hex); `undefined` = keine Farbe (nur sinnvoll mit `onUnknown`, @W3-042) */
  value: string | undefined;
  /** Called when color changes */
  onChange: (color: string) => void;
  /** Bietet als ERSTES Feld „Unbekannt“ an und ruft dies bei Wahl (@W3-042); ohne diese Angabe gibt es das Feld nicht (Standardfarben, @W3-043) */
  onUnknown?: () => void;
  /** Preset colors to show */
  presets?: string[];
  /** Disable the picker */
  disabled?: boolean;
  /** Show custom color picker */
  showCustomPicker?: boolean;
  /** Additional styles */
  style?: CSSProperties;
  /** Name der Farbe (z. B. „Blau“): steht im Auslöser vor dem Hex-Wert, der Hex-Wert wandert nach rechts */
  valueLabel?: string;
  /** Vorgelesener Name eines Farbfelds (z. B. „Blau“); ohne Angabe (oder `undefined`) „Farbe #0033CC“ */
  presetLabel?: (color: string) => string | undefined;
  /** Test ID for E2E testing */
  'data-testid'?: string;
}

export const ColorPicker: React.FC<ColorPickerProps> = ({
  label,
  value,
  onChange,
  onUnknown,
  presets = JERSEY_COLOR_PRESETS,
  disabled = false,
  valueLabel,
  presetLabel,
  showCustomPicker = true,
  style = {},
  'data-testid': testId,
}) => {
  const { t } = useTranslation('tournament');
  const [isOpen, setIsOpen] = useState(false);
  const unknown = value === undefined || value === '';
  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen]);

  // Beim Öffnen ins sichtbare Fenster holen: nichts bleibt unter dem Fensterrand oder der unteren Navigation (Handy)
  useEffect(() => {
    if (isOpen) {
      dropdownRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }, [isOpen]);

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      return () => document.removeEventListener('keydown', handleKeyDown);
    }
  }, [isOpen]);

  const handleUnknownClick = () => {
    onUnknown?.();
    setIsOpen(false);
  };

  const handlePresetClick = (color: string) => {
    onChange(color);
    setIsOpen(false);
  };

  const containerStyles: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: cssVars.spacing.sm,
    position: 'relative',
    ...style,
  };

  const labelStyles: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    fontWeight: cssVars.fontWeights.medium,
    color: cssVars.colors.textSecondary,
  };

  const triggerStyles: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.sm,
    padding: cssVars.spacing.sm,
    minHeight: cssVars.touchTargets.minimum,
    background: cssVars.colors.inputBg,
    border: `1px solid ${cssVars.colors.borderControl}`,
    borderRadius: cssVars.borderRadius.md,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.5 : 1,
    transition: 'border-color 0.2s ease',
  };

  const swatchStyles: CSSProperties = {
    width: 24,
    height: 24,
    borderRadius: cssVars.borderRadius.sm,
    backgroundColor: unknown ? undefined : value,
    border: `1px solid ${cssVars.colors.borderControl}`,
    flexShrink: 0,
  };

  const valueTextStyles: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    color: cssVars.colors.textPrimary,
    fontFamily: cssVars.fontFamilies.mono,
    textTransform: 'uppercase',
  };

  const nameStyles: CSSProperties = {
    fontSize: cssVars.fontSizes.md,
    fontWeight: cssVars.fontWeights.semibold,
    color: cssVars.colors.textPrimary,
  };

  const dropdownStyles: CSSProperties = {
    position: 'absolute',
    top: '100%',
    left: 0,
    marginTop: cssVars.spacing.xs,
    padding: cssVars.spacing.md,
    background: cssVars.colors.surfaceElevated, // deckend: darunter liegende Karten scheinen nicht durch
    border: `1px solid ${cssVars.colors.border}`,
    borderRadius: cssVars.borderRadius.md,
    boxShadow: `0 4px 12px ${cssVars.colors.shadowMedium}`,
    zIndex: cssVars.zIndex.floating,
    minWidth: 200,
    scrollMarginBottom: `calc(${cssVars.layoutHeights.bottomNav} + ${cssVars.spacing.md})`,
  };

  const presetsGridStyles: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fill, minmax(${cssVars.touchTargets.minimum}, 1fr))`,
    gap: cssVars.spacing.xs,
    marginBottom: showCustomPicker ? cssVars.spacing.md : 0,
  };

  const presetSwatchStyles = (color: string, isSelected: boolean): CSSProperties => ({
    // @OB-022: Farbfläche als Taste mindestens 44 × 44
    width: '100%',
    minWidth: cssVars.touchTargets.minimum,
    minHeight: cssVars.touchTargets.minimum,
    borderRadius: cssVars.borderRadius.sm,
    backgroundColor: color,
    border: isSelected
      ? `2px solid ${cssVars.colors.primary}`
      : `1px solid ${cssVars.colors.borderControl}`,
    cursor: 'pointer',
    transition: 'transform 0.1s ease, border-color 0.1s ease',
    boxShadow: color === '#FFFFFF' ? `inset 0 0 0 1px ${cssVars.colors.border}` : 'none',
  });

  const dividerStyles: CSSProperties = {
    height: 1,
    background: cssVars.colors.border,
    margin: `${cssVars.spacing.sm} 0`,
  };

  const customPickerLabelStyles: CSSProperties = {
    fontSize: cssVars.fontSizes.xs,
    color: cssVars.colors.textSecondary,
    marginBottom: cssVars.spacing.sm,
  };

  return (
    <div ref={containerRef} style={containerStyles} data-testid={testId}>
      {label && <span style={labelStyles}>{label}</span>}

      <button
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        style={triggerStyles}
        disabled={disabled}
        aria-haspopup="true"
        aria-expanded={isOpen}
        {...(unknown && onUnknown !== undefined ? { 'aria-label': t('matchCard.shirtUnknown') } : {})}
      >
        {unknown && onUnknown !== undefined ? (
          <>
            <span aria-hidden="true" style={{ display: 'inline-flex' }}><ColorDot label="" size="md" testId="color-picker-unknown-dot" /></span>
            <span style={nameStyles}>{t('teams.colorUnknown')}</span>
          </>
        ) : (
          <>
            <div style={swatchStyles} aria-hidden="true" />
            {valueLabel === undefined ? (
              <span style={valueTextStyles}>{value}</span>
            ) : (
              <>
                <span style={nameStyles}>{valueLabel}</span>
                <span style={{ ...valueTextStyles, marginLeft: 'auto', fontSize: cssVars.fontSizes.labelMd, color: cssVars.colors.textSecondary }}>{value}</span>
              </>
            )}
          </>
        )}
        <span style={{ marginLeft: valueLabel === undefined || unknown ? 'auto' : undefined, color: cssVars.colors.textSecondary }}>
          {isOpen ? <Icons.ChevronUp size={iconSizeValues.sm} /> : <Icons.ChevronDown size={iconSizeValues.sm} />}
        </span>
      </button>

      {isOpen && (
        <div ref={dropdownRef} style={dropdownStyles} role="dialog" aria-label="Farbauswahl">
          {/* Preset colors */}
          <div style={presetsGridStyles} role="listbox" aria-label="Voreingestellte Farben">
            {onUnknown !== undefined && <UnknownColorOption selected={unknown} onSelect={handleUnknownClick} />}
            {presets.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => handlePresetClick(color)}
                style={presetSwatchStyles(color, color.toUpperCase() === (value ?? '').toUpperCase())}
                aria-label={presetLabel?.(color) ?? `Farbe ${color}`}
                title={presetLabel?.(color)}
                aria-selected={color.toUpperCase() === (value ?? '').toUpperCase()}
                role="option"
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'scale(1.1)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'scale(1)';
                }}
              />
            ))}
          </div>

          {/* Custom color picker */}
          {showCustomPicker && (
            <>
              <div style={dividerStyles} />
              <div style={customPickerLabelStyles}>Eigene Farbe</div>
              <HexColorPicker
                color={value ?? ''}
                onChange={onChange}
                style={{ width: '100%' }}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default ColorPicker;
