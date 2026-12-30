/**
 * Schritt 2: Entscheidung bei Unentschieden in der Finalrunde – eine Regel für alle K.-o.-Spiele, je Runde nur auf Wunsch
 * abweichend (@W2A-007, @W2A-039). Weicht eine Runde ab, ist der Block „Je Runde unterschiedlich“ immer offen.
 */
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Tournament, FinalsConfig, TiebreakerMode, TiebreakerRoundKey } from '../../../types/tournament';
import { knockoutRoundsForPreset, presetHasPlacementGames } from '../../../core/match/tiebreakDecision';
import { getSportConfig, DEFAULT_SPORT_ID } from '../../../config/sports';
import { AufklappBlock } from '../../../components/ui/molecules/AufklappBlock';
import { OptionenKasten } from '../../../components/ui/molecules/OptionenKasten';
import { ZeilenStapel } from '../../../components/ui/molecules/BeschriftungsZeile';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { TiebreakerRow } from './TiebreakerRow';
import { TiebreakerDuration } from './TiebreakerDuration';
import { hatAbweichung, ohneMitlaeufer } from './tiebreakerAbweichung';

interface FinalsTiebreakerProps {
  formData: Partial<Tournament>;
  onUpdate: <K extends keyof Tournament>(field: K, value: Tournament[K]) => void;
}

const MODES: readonly TiebreakerMode[] = ['shootout', 'overtime-then-shootout', 'goldenGoal'];

/** Kurze Namen in allen Feldern: die langen werden am Handy im Feld abgeschnitten. */
const nameKey = (mode: TiebreakerMode) => (mode === 'overtime-then-shootout'
  ? 'finalsConfig.tiebreaker.byRoundOvertimeThenShootout' as const
  : `finalsConfig.tiebreaker.options.${mode}` as const);

export const FinalsTiebreaker: React.FC<FinalsTiebreakerProps> = ({ formData, onUpdate }) => {
  const { t } = useTranslation('wizard');
  const rundenId = useId();
  const [geoeffnet, setGeoeffnet] = useState(false);
  const [fragtNach, setFragtNach] = useState(false);
  const preset = formData.finalsConfig?.preset ?? 'none';

  if (preset === 'none') {
    return null;
  }

  const auswahl = MODES.map((mode) => ({ value: mode, label: t(nameKey(mode)) }));
  const sportRules = getSportConfig(formData.sportId ?? DEFAULT_SPORT_ID).rules;
  const alle = formData.finalsConfig?.tiebreaker ?? sportRules.defaultTiebreaker ?? 'shootout';
  const dauer = formData.finalsConfig?.tiebreakerDuration ?? sportRules.defaultTiebreakerDuration ?? 5;
  const runden = formData.finalsConfig?.tiebreakerByRound;
  const abweichung = hatAbweichung(preset, alle, runden);
  const offen = abweichung || geoeffnet;

  const speichere = (aenderung: Partial<FinalsConfig>) =>
    onUpdate('finalsConfig', { ...formData.finalsConfig, preset, ...aenderung });

  const waehleAlle = (tiebreaker: TiebreakerMode) => {
    setGeoeffnet(offen);
    speichere({ tiebreaker, tiebreakerByRound: ohneMitlaeufer(runden, alle) });
  };

  const waehleRunde = (runde: TiebreakerRoundKey, mode: TiebreakerMode) => {
    setGeoeffnet(true);
    speichere({ tiebreakerByRound: { ...runden, [runde]: mode } });
  };

  const umklappen = () => {
    if (abweichung) {
      setFragtNach(true);
    } else {
      setGeoeffnet(!geoeffnet);
    }
  };

  const verwerfen = () => {
    setFragtNach(false);
    setGeoeffnet(false);
    speichere({ tiebreakerByRound: undefined });
  };

  const rundenZeilen: TiebreakerRoundKey[] = [
    ...knockoutRoundsForPreset(preset),
    ...(presetHasPlacementGames(preset) ? ['placement' as const] : []),
  ];

  return (
    <OptionenKasten testId="finals-tiebreaker" titel={t('finalsConfig.tiebreaker.title')}>
      <TiebreakerRow
        testId="tiebreaker-all"
        label={t('finalsConfig.tiebreaker.allKnockout')}
        value={alle}
        options={auswahl}
        onChange={waehleAlle}
      />

      {alle !== 'shootout' && (
        <TiebreakerDuration
          label={t(alle === 'goldenGoal' ? 'finalsConfig.tiebreaker.goldenGoalDuration' : 'finalsConfig.tiebreaker.overtimeDuration')}
          unit={t('finalsConfig.tiebreaker.minutes')}
          value={dauer}
          onChange={(tiebreakerDuration) => speichere({ tiebreakerDuration })}
        />
      )}

      <AufklappBlock
        testId="tiebreaker-by-round"
        titel={t('finalsConfig.tiebreaker.perRound')}
        offen={offen}
        onUmklappen={umklappen}
        inhaltId={rundenId}
      >
        <ZeilenStapel id={rundenId}>
          {rundenZeilen.map((runde) => (
            <TiebreakerRow
              key={runde}
              testId={`tiebreaker-round-${runde}`}
              label={t(`finalsConfig.tiebreaker.byRound.${runde}`)}
              value={runden?.[runde] ?? (runde === 'placement' ? runden?.final ?? alle : alle)}
              options={auswahl}
              onChange={(mode) => waehleRunde(runde, mode)}
            />
          ))}
        </ZeilenStapel>
      </AufklappBlock>

      {fragtNach && (
        <ConfirmDialog
          title={t('finalsConfig.tiebreaker.discard.title')}
          message={t('finalsConfig.tiebreaker.discard.message')}
          confirmText={t('finalsConfig.tiebreaker.discard.confirm')}
          onConfirm={verwerfen}
          onCancel={() => setFragtNach(false)}
        />
      )}
    </OptionenKasten>
  );
};
