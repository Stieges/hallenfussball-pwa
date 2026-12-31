/** Eine festhaltbare Vorgabe der Zeit-Empfehlung: Haken, Bezeichnung, Wert. */
import styles from './SmartConfig.module.css';

interface ConstraintRowProps {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  value: number;
  onValueChange: (value: number) => void;
  options: number[];
  suffix?: string;
}

export const ConstraintRow: React.FC<ConstraintRowProps> = ({
  label,
  checked,
  onCheckedChange,
  value,
  onValueChange,
  options,
  suffix = '',
}) => (
  <label className={styles.constraintRow}>
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onCheckedChange(e.target.checked)}
      className={styles.constraintCheckbox}
    />
    <span className={styles.constraintLabel}>{label}</span>
    <select
      value={value}
      onChange={(e) => onValueChange(Number(e.target.value))}
      disabled={!checked}
      className={styles.constraintSelect}
    >
      {options.map((n) => (
        <option key={n} value={n}>
          {n}{suffix}
        </option>
      ))}
    </select>
  </label>
);
