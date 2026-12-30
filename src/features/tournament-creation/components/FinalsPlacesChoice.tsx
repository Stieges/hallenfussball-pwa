/** Häkchen je Platzierungsspiel (@TM-004): Platz 3 mit Halbfinale, Platz 5 und 7 nur bei 2 Gruppen mit 4 Teams. */
import { useTranslation } from 'react-i18next';
import { CheckboxField } from '../../../components/ui/molecules/CheckboxField';
import { CheckboxGroup } from '../../../components/ui/molecules/ChoiceGroup';
import { possiblePlacements } from '../../../core/generators/finalsChoice';
import type { FinalsConfig, Tournament } from '../../../types/tournament';
import { plannedGroupSizes } from '../model/finalsChoices';
import { appliedPlacements, chooseFinalsPlacement } from '../model/finalsSelection';

interface FinalsPlacesChoiceProps {
  formData: Partial<Tournament>;
  /** Die angezeigte (abgeleitete) Wahl. */
  shown: FinalsConfig;
  onUpdate: <K extends keyof Tournament>(field: K, value: Tournament[K]) => void;
}

export const FinalsPlacesChoice: React.FC<FinalsPlacesChoiceProps> = ({ formData, shown, onUpdate }) => {
  const { t } = useTranslation('wizard');
  const sizes = plannedGroupSizes(formData);
  const possible = possiblePlacements(shown.preset, sizes);
  if (possible.length === 0) { return null; }
  const applied = appliedPlacements(shown, sizes);
  return (
    <CheckboxGroup title={t('finalsQuestion.placesTitle')} data-testid="finals-places">
      {possible.map((place) => (
        <CheckboxField
          key={place}
          data-testid={`finals-place-${String(place)}`}
          label={t('finalsQuestion.place', { place })}
          checked={applied.includes(place)}
          onChange={(on) => onUpdate('finalsConfig', chooseFinalsPlacement(formData, place, on))}
        />
      ))}
    </CheckboxGroup>
  );
};
