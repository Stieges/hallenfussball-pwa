/** Eine Zeile „Beschriftung – Auswahl der Entscheidungsart“. */
import { useId } from 'react';
import { BeschriftungsZeile } from '../../../components/ui/molecules/BeschriftungsZeile';
import { Select } from '../../../components/ui/Select';
import type { TiebreakerMode } from '../../../types/tournament';

interface TiebreakerRowProps {
  testId: string;
  label: string;
  value: TiebreakerMode;
  options: { value: TiebreakerMode; label: string }[];
  onChange: (mode: TiebreakerMode) => void;
}

export const TiebreakerRow: React.FC<TiebreakerRowProps> = ({ testId, label, value, options, onChange }) => {
  const id = useId();
  return (
    <BeschriftungsZeile testId={`${testId}-row`} feldId={id} beschriftung={label}>
      <Select
        id={id}
        data-testid={testId}
        value={value}
        options={options}
        onChange={(wert) => {
          const gewaehlt = options.find((option) => option.value === wert);
          if (gewaehlt) {
            onChange(gewaehlt.value);
          }
        }}
        style={{ width: 'auto', maxWidth: '100%', minWidth: 0 }}
      />
    </BeschriftungsZeile>
  );
};
