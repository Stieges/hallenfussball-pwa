/** Dauer der Verlängerung bzw. des Golden Goal in Minuten. */
import { useId } from 'react';
import { BeschriftungsZeile } from '../../../components/ui/molecules/BeschriftungsZeile';
import { MinutenFeld } from '../../../components/ui/molecules/MinutenFeld';

interface TiebreakerDurationProps {
  label: string;
  unit: string;
  value: number;
  onChange: (minuten: number) => void;
}

export const TiebreakerDuration: React.FC<TiebreakerDurationProps> = ({ label, unit, value, onChange }) => {
  const id = useId();
  return (
    <BeschriftungsZeile testId="tiebreaker-duration-row" feldId={id} beschriftung={label}>
      <MinutenFeld
        id={id}
        testId="tiebreaker-duration"
        value={value}
        einheit={unit}
        min={1}
        max={15}
        onChange={(eingabe) => onChange(parseInt(eingabe, 10) || 5)}
      />
    </BeschriftungsZeile>
  );
};
