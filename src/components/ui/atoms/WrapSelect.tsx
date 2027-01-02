/**
 * WrapSelect - Auswahl, deren gewählter Wert immer ganz lesbar ist (@ZP-118).
 *
 * Eine native Auswahl kann ihren Wert nicht umbrechen: In schmalen Spalten schneidet sie ihn ab. Hier zeichnet der Baustein
 * den Wert selbst (umbrechend, Pfeil daneben, nie darüber); die native Auswahl liegt durchsichtig darüber und trägt
 * Bedienung, Tastatur und Vorlesenamen.
 */
import type { CSSProperties } from 'react';
import { cssVars, iconSizeValues } from '../../../design-tokens';
import { Icons } from '../Icons';
import styles from './WrapSelect.module.css';

export interface WrapSelectProps {
  value: string | number;
  options: ReadonlyArray<{ value: string | number; label: string }>;
  onChange: (value: string) => void;
  /** Wofür die Auswahl ist und zu welchem Spiel sie gehört („Feld, Spiel 12“) */
  ariaLabel: string;
  disabled?: boolean;
  /** Noch nicht gespeicherte Änderung: Rand in der Hauptfarbe */
  changed?: boolean;
  /** Text, wenn der gespeicherte Wert zu keinem Eintrag mehr passt; der Wert selbst bleibt unverändert */
  missingLabel?: string;
  /** Größe des sichtbaren Werts; ohne Angabe klein (Tabellen und Karten am PC) */
  textSize?: 'lg';
  'data-testid'?: string;
}

/** Eine Nummer bleibt beim Wort davor („Schiedsrichter 2“ bricht nicht zwischen beiden um) */
const NUMBER_GAP = / (?=\d+(?: |$))/g;
const keepNumber = (label: string): string => label.replace(NUMBER_GAP, '\u00a0');

export const WrapSelect = ({ value, options, onChange, ariaLabel, disabled = false, changed = false, missingLabel = '-', textSize, 'data-testid': testId }: WrapSelectProps) => {
  const selected = options.find((option) => String(option.value) === String(value));
  const shownLabel = selected?.label ?? missingLabel;
  const boxStyle: CSSProperties = {
    gap: cssVars.spacing.xs,
    // die durchsichtige Auswahl liegt innerhalb des Rahmens: bei großem Text zählt sie selbst ≥ 44 px (@W3-048)
    minHeight: textSize === 'lg' ? `calc(${cssVars.touchTargets.minimum} + 2 * ${cssVars.borderWidth.thin})` : cssVars.touchTargets.minimum,
    padding: `${cssVars.spacing.xs} ${cssVars.spacing.sm}`,
    // gesperrt: blasser Rand und kein Pfeil, der Wert bleibt mit mindestens 4,5:1 lesbar (@ZP-118)
    border: `${cssVars.borderWidth.thin} solid ${changed ? cssVars.colors.primary : disabled ? cssVars.colors.border : cssVars.colors.borderControl}`,
    borderRadius: cssVars.borderRadius.sm,
    backgroundColor: cssVars.colors.background,
    color: disabled ? cssVars.colors.textSecondary : cssVars.colors.textPrimary,
    fontSize: textSize === 'lg' ? cssVars.fontSizes.lg : cssVars.fontSizes.sm,
    fontWeight: cssVars.fontWeights.semibold,
  };

  return (
    <span className={styles.box} style={boxStyle}>
      <span className={styles.value} aria-hidden="true">
        <span data-select-value>{keepNumber(shownLabel)}</span>
        {options.map((option) => <span key={option.value} className={styles.sizer} data-label={keepNumber(option.label)} />)}
      </span>
      {/* gesperrt unsichtbar statt entfernt: gleiche Breite wie in offenen Zeilen */}
      <span className={styles.arrow} style={{ visibility: disabled ? 'hidden' : 'visible' }} aria-hidden="true" data-select-arrow><Icons.ChevronDown size={iconSizeValues.sm} /></span>
      <select
        className={styles.select}
        style={{ fontSize: cssVars.fontSizes.lg, cursor: disabled ? 'not-allowed' : 'pointer' }}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        data-testid={testId}
        onChange={(e) => onChange(e.target.value)}
      >
        {selected === undefined && <option value={value} disabled>{missingLabel}</option>}
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </span>
  );
};
