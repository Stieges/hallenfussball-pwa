/** MinutenFeld – schmales Zahlenfeld mit Einheit dahinter. */
import type { ReactElement } from 'react';

export interface MinutenFeldProps {
  id: string;
  value: number;
  einheit: string;
  testId: string;
  min: number;
  max: number;
  onChange: (eingabe: string) => void;
}

export function MinutenFeld({ id, value, einheit, testId, min, max, onChange }: MinutenFeldProps): ReactElement {
  return (
    <div className="flex items-center gap-sm">
      <input
        id={id}
        data-testid={testId}
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-(--touch-target-minimum) w-(--touch-target-primary) rounded-md border border-border-control bg-input-bg px-sm py-xs text-center text-body-lg text-text-primary"
      />
      <span className="text-body-md text-text-secondary">{einheit}</span>
    </div>
  );
}
