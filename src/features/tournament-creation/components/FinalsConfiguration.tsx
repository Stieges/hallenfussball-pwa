import { cssVars } from '../../../design-tokens'
import { Tournament } from '../../../types/tournament';
import { shownFinals } from '../model/finalsChoices';
import { FinalsSizeQuestion } from './FinalsSizeQuestion';
import { FinalsPlacesChoice } from './FinalsPlacesChoice';
import { FinalsPlacementOptions } from './FinalsPlacementOptions';
import { FinalsTiebreaker } from './FinalsTiebreaker';

interface FinalsConfigurationProps {
  formData: Partial<Tournament>;
  onUpdate: <K extends keyof Tournament>(field: K, value: Tournament[K]) => void;
}

export const FinalsConfiguration: React.FC<FinalsConfigurationProps> = ({
  formData,
  onUpdate,
}) => {
  // @TM-229: angezeigt wird die abgeleitete Wahl; gespeichert wird `formData`, nie die Ableitung
  const shown = shownFinals(formData)?.config ?? { preset: 'none' as const };
  return (
    <div style={{ marginTop: cssVars.spacing.xl, paddingTop: cssVars.spacing.lg, borderTop: `1px solid ${cssVars.colors.border}` }}>
      <FinalsSizeQuestion formData={formData} onUpdate={onUpdate} />
      <FinalsPlacesChoice formData={formData} shown={shown} onUpdate={onUpdate} />
      <FinalsPlacementOptions formData={formData} shown={shown} onUpdate={onUpdate} />
      <FinalsTiebreaker formData={formData} shown={shown} onUpdate={onUpdate} />
    </div>
  );
};
