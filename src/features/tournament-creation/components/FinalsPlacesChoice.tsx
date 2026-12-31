/**
 * Häkchen je Platzierungsspiel (@TM-004): Platz 3 mit Halbfinale, Platz 5 und 7 nur bei 2 Gruppen mit 4 Teams. Ein
 * gewählter, inzwischen unmöglicher Platz bleibt mit Grund stehen, bis er abgewählt wird (@TM-249).
 */
import { useTranslation } from 'react-i18next';
import { CheckboxField } from '../../../components/ui/molecules/CheckboxField';
import { CheckboxGroup } from '../../../components/ui/molecules/ChoiceGroup';
import { possiblePlacements } from '../../../core/generators/finalsChoice';
import { buildFinalsTemplate, isFinalsPlanError } from '../../../core/generators/finalsTemplates';
import type { FinalsConfig, Tournament } from '../../../types/tournament';
import { plannedGroupSizes } from '../model/finalsChoices';
import { appliedPlacements, chooseFinalsPlacement } from '../model/finalsSelection';
import { finalsErrorText } from '../utils/finalsErrorText';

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
  const impossible = shown.preset === 'none' ? [] : (shown.placements ?? []).filter((place) => !possible.includes(place));
  if (possible.length === 0 && impossible.length === 0) { return null; }
  const checked = [...appliedPlacements(shown, sizes), ...impossible];

  // Der Grund kommt vom Erzeuger, damit Häkchen und Ablehnung beim Festlegen dasselbe sagen
  const reason = (place: number): string | undefined => {
    try {
      buildFinalsTemplate(formData.numberOfGroups, sizes, { preset: shown.preset, placements: [place] });
    } catch (error) {
      if (isFinalsPlanError(error)) { return finalsErrorText(error, t) ?? undefined; }
      throw error;
    }
    return undefined;
  };

  return (
    <CheckboxGroup title={t('finalsQuestion.placesTitle')} data-testid="finals-places">
      {[...possible, ...impossible].sort((a, b) => a - b).map((place) => (
        <CheckboxField
          key={place}
          data-testid={`finals-place-${String(place)}`}
          label={t('finalsQuestion.place', { place })}
          hint={impossible.includes(place) ? reason(place) : undefined}
          checked={checked.includes(place)}
          onChange={(on) => onUpdate('finalsConfig', chooseFinalsPlacement(formData, place, on))}
        />
      ))}
    </CheckboxGroup>
  );
};
