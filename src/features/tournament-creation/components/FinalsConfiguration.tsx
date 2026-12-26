import { cssVars } from '../../../design-tokens'
import { Tournament } from '../../../types/tournament';
import { FinalsSizeQuestion } from './FinalsSizeQuestion';
import { FinalsPlacementOptions } from './FinalsPlacementOptions';
import { FinalsTiebreaker } from './FinalsTiebreaker';

interface FinalsConfigurationProps {
  formData: Partial<Tournament>;
  onUpdate: <K extends keyof Tournament>(field: K, value: Tournament[K]) => void;
}

export const FinalsConfiguration: React.FC<FinalsConfigurationProps> = ({
  formData,
  onUpdate,
}) => (
  <div style={{ marginTop: cssVars.spacing.xl, paddingTop: cssVars.spacing.lg, borderTop: `1px solid ${cssVars.colors.border}` }}>
    <FinalsSizeQuestion formData={formData} onUpdate={onUpdate} />
    <FinalsPlacementOptions formData={formData} onUpdate={onUpdate} />
    <FinalsTiebreaker formData={formData} onUpdate={onUpdate} />
  </div>
);
