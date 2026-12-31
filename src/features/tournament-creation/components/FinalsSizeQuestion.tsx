/**
 * Die Frage „Wie viele Teams spielen die Finalrunde?“ (Record Turniermodi, @TM-175, @TM-176): angeboten wird, was aufgeht,
 * sonst steht der Grund darunter. Angezeigt wird immer die abgeleitete Wahl (@TM-229); geschrieben nur beim Wählen.
 */
import { useTranslation } from 'react-i18next';
import { InlineNotice } from '../../../components/ui';
import { ChoiceCard } from '../../../components/ui/molecules/ChoiceCard';
import { ChoiceGroup, SecondaryLines, SpacedAbove } from '../../../components/ui/molecules/ChoiceGroup';
import { offerError } from '../../../core/generators/finalsTemplates';
import type { FinalsOffer } from '../../../core/generators/finalsOffer';
import type { FinalsPreset, Tournament } from '../../../types/tournament';
import { finalsChoices, plannedGroupSizes, shownFinals } from '../model/finalsChoices';
import { appliedPlacements, chooseFinalsPreset } from '../model/finalsSelection';

interface FinalsSizeQuestionProps {
  formData: Partial<Tournament>;
  onUpdate: <K extends keyof Tournament>(field: K, value: Tournament[K]) => void;
}

/** Ab so vielen Gruppen gehören 16 Teams zum Angebot (Record Turniermodi, Angebotstabelle). */
const GROUPS_WITH_ROUND_OF_16 = 6;

export const FinalsSizeQuestion: React.FC<FinalsSizeQuestionProps> = ({ formData, onUpdate }) => {
  const { t } = useTranslation('wizard');
  const sizes = plannedGroupSizes(formData);
  const shown = shownFinals(formData);
  const config = shown?.config ?? { preset: 'none' as const };
  const current: FinalsPreset = config.preset === 'all-places' ? 'top-4' : config.preset;
  const { offers } = finalsChoices({ ...formData, finalsConfig: config });
  const selectable = offers.filter((offer) => offer.reason === undefined || offer.preset === current);

  const choose = (preset: FinalsPreset) => {
    // @TM-248: auch die schon angezeigte „Keine“ anzutippen ist eine Wahl
    const confirmsNone = preset === 'none' && formData.finalsConfig?.placements === undefined;
    if (preset !== current || confirmsNone) { onUpdate('finalsConfig', chooseFinalsPreset(formData, preset)); }
  };

  const describe = (offer: FinalsOffer): string => {
    const places = appliedPlacements(offer.preset === current ? config : { preset: offer.preset }, sizes);
    const games = offer.teams - 1 + (offer.teams >= 4 ? places.length : 0);
    return `${t(`finalsQuestion.rounds.${offer.preset}`)} · ${t('finalsQuestion.games', { count: games })}`;
  };
  const title = (offer: FinalsOffer): string => (offer.preset === 'final-only'
    ? t('finalsQuestion.finalOnly')
    : t('finalsQuestion.teams', { count: offer.teams }));

  // Nicht angebotene Wahlen, je Grund in einer Zeile (@TM-176)
  const notOffered = new Map<string, string[]>();
  for (const offer of offers) {
    if (offer.reason === undefined || offer.preset === current) { continue; }
    if (offer.preset === 'top-16' && sizes.length < GROUPS_WITH_ROUND_OF_16) { continue; }
    const error = offerError(offer.reason, offer.teams, sizes.length);
    const reason = t(`finalsError.${error.textKey}`, { ...error.params });
    notOffered.set(reason, [...(notOffered.get(reason) ?? []), title(offer)]);
  }
  const currentOffer = offers.find((offer) => offer.preset === current);
  const currentError = currentOffer?.reason === undefined ? undefined : offerError(currentOffer.reason, currentOffer.teams, sizes.length);

  return (
    <>
      <ChoiceGroup title={t('finalsQuestion.title')}>
        <ChoiceCard
          data-testid="finals-preset-none"
          title={t('finalsQuestion.none')}
          description={t('finalsQuestion.noneHint')}
          icon="–"
          selected={current === 'none'}
          onSelect={() => choose('none')}
        />
        {selectable.map((offer) => (
          <ChoiceCard
            key={offer.preset}
            data-testid={`finals-preset-${offer.preset}`}
            title={title(offer)}
            description={describe(offer)}
            icon={offer.teams}
            selected={offer.preset === current}
            onSelect={() => choose(offer.preset)}
          />
        ))}
      </ChoiceGroup>

      {currentError !== undefined && (
        <SpacedAbove space="sm">
          <InlineNotice tone="warn" data-testid="finals-choice-reason">{t(`finalsError.${currentError.textKey}`, { ...currentError.params })}</InlineNotice>
        </SpacedAbove>
      )}
      {shown?.fourTeamsSoFar === true && (
        <SpacedAbove space="sm">
          <InlineNotice tone="info" data-testid="finals-four-so-far">{t('finalsQuestion.fourSoFar')}</InlineNotice>
        </SpacedAbove>
      )}
      {notOffered.size > 0 && (
        <SecondaryLines
          data-testid="finals-not-offered"
          lines={[...notOffered].map(([reason, titles]) => t('finalsQuestion.notOffered', { choices: titles.join(', '), reason }))}
        />
      )}
    </>
  );
};
