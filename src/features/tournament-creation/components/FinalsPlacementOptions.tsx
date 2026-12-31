/** Schritt 2: Häkchen „gleichzeitig spielen“ je K.-o.-Runde (nur bei mehreren Feldern). */
import { useTranslation } from 'react-i18next';
import { CheckboxField } from '../../../components/ui/molecules/CheckboxField';
import { KastenHinweis, OptionenKasten } from '../../../components/ui/molecules/OptionenKasten';
import { Tournament, FinalsConfig } from '../../../types/tournament';
import { planHasQuarterfinals } from '../model/finalsChoices';

interface FinalsPlacementOptionsProps {
  formData: Partial<Tournament>;
  /** Die angezeigte (abgeleitete) Wahl; fehlt sie, gilt die gespeicherte. */
  shown?: FinalsConfig;
  onUpdate: <K extends keyof Tournament>(field: K, value: Tournament[K]) => void;
}

export const FinalsPlacementOptions: React.FC<FinalsPlacementOptionsProps> = ({ formData, shown, onUpdate }) => {
  const { t } = useTranslation('wizard');
  const numberOfFields = formData.numberOfFields ?? 1;
  const currentPreset = (shown ?? formData.finalsConfig)?.preset ?? 'none';

  const handleParallelChange = (field: keyof FinalsConfig, value: boolean) => {
    if (!formData.finalsConfig) {return;}
    const newConfig: FinalsConfig = {
      ...formData.finalsConfig,
      [field]: value,
    };
    onUpdate('finalsConfig', newConfig);
  };

  if (!['top-4', 'top-8', 'top-16', 'all-places'].includes(currentPreset) || numberOfFields <= 1) {
    return null;
  }

  const rounds: Array<{ field: 'parallelSemifinals' | 'parallelQuarterfinals' | 'parallelRoundOf16'; label: string }> = [
    { field: 'parallelSemifinals', label: t('finalsConfig.parallelization.semifinals') },
    ...(planHasQuarterfinals(formData)
      ? [{ field: 'parallelQuarterfinals' as const, label: t('finalsConfig.parallelization.quarterfinals') }]
      : []),
    ...(currentPreset === 'top-16'
      ? [{ field: 'parallelRoundOf16' as const, label: t('finalsConfig.parallelization.roundOf16') }]
      : []),
  ];

  return (
    <OptionenKasten testId="finals-parallel" titel={t('finalsConfig.parallelization.title')}>
      <div>
        {rounds.map(({ field, label }) => (
          <CheckboxField
            key={field}
            label={label}
            checked={formData.finalsConfig?.[field] ?? true}
            onChange={(value) => handleParallelChange(field, value)}
          />
        ))}
      </div>
      <KastenHinweis>{t('finalsConfig.parallelization.hint')}</KastenHinweis>
    </OptionenKasten>
  );
};
