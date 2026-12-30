import React, { CSSProperties } from 'react';
import { cssVars } from '../../design-tokens'
interface SelectOption {
  value: string | number;
  label: string;
}

interface SelectProps {
  label?: string;
  /** Kennung des Felds, wenn die Beschriftung außerhalb steht (`<label htmlFor>`) */
  id?: string;
  value: string | number;
  onChange?: (value: string) => void;
  options: SelectOption[];
  disabled?: boolean;
  required?: boolean;
  style?: CSSProperties;
  /** Zeigt einen Fehlerzustand an (roter Rahmen) */
  error?: boolean;
  /** Test ID for E2E testing */
  'data-testid'?: string;
}

export const Select: React.FC<SelectProps> = ({
  label,
  id,
  value,
  onChange,
  options,
  disabled = false,
  required = false,
  style = {},
  error = false,
  'data-testid': testId,
}) => {
  const eigeneId = React.useId();
  const selectId = id ?? eigeneId;
  const containerStyles: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: cssVars.spacing.sm,
    width: '100%',
    ...style,
  };

  const labelStyles: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    fontWeight: cssVars.fontWeights.medium,
    color: cssVars.colors.textSecondary,
  };

  const selectStyles: CSSProperties = {
    height: cssVars.touchTargets.minimum,
    padding: `0 ${cssVars.spacing.xl} 0 ${cssVars.spacing.md}`,
    background: cssVars.colors.inputBg,
    border: `1px solid ${error ? cssVars.colors.error : cssVars.colors.borderControl}`,
    borderRadius: cssVars.borderRadius.md,
    color: cssVars.colors.textPrimary,
    // Minimum 16px (fontSizes.lg) required to prevent iOS auto-zoom on focus
    fontSize: cssVars.fontSizes.lg,
    fontFamily: cssVars.fontFamilies.body,
    outline: 'none',
    cursor: 'pointer',
    transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
    width: '100%',
    // Fix: Prevent all options from rendering at once
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    lineHeight: cssVars.touchTargets.minimum,
  };

  return (
    <div style={containerStyles}>
      {label && (
        <label htmlFor={selectId} style={labelStyles}>
          {label}
          {required && <span style={{ color: cssVars.colors.error }}> *</span>}
        </label>
      )}
      <select
        id={selectId}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        disabled={disabled}
        required={required}
        style={selectStyles}
        data-testid={testId}
        aria-invalid={error || undefined}
        onFocus={(e) => {
          e.target.style.borderColor = error ? cssVars.colors.error : cssVars.colors.primary;
          e.target.style.boxShadow = `0 0 0 3px ${error ? cssVars.colors.errorGlow : cssVars.colors.focusRing}`;
        }}
        onBlur={(e) => {
          e.target.style.borderColor = error ? cssVars.colors.error : cssVars.colors.borderControl;
          e.target.style.boxShadow = 'none';
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
};
