/**
 * Schritt 2: Entscheidung bei Unentschieden in der Finalrunde – eine Regel für alle K.-o.-Spiele, je Runde nur auf Wunsch
 * abweichend (@W2A-007, @W2A-039). Weicht eine Runde ab, ist der Block „Je Runde unterschiedlich“ immer offen.
 * Ein Wechsel oben löscht bei offenem Block nichts; verworfen wird nur über die Rückfrage.
 */
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Tournament, FinalsConfig, TiebreakerMode, TiebreakerRoundKey } from '../../../types/tournament';
import { TIEBREAK_FALLBACK_MODE } from '../../../core/match/tiebreakDecision';
import { AufklappBlock } from '../../../components/ui/molecules/AufklappBlock';
import { KastenHinweis, OptionenKasten } from '../../../components/ui/molecules/OptionenKasten';
import { ZeilenStapel } from '../../../components/ui/molecules/BeschriftungsZeile';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { planFinalsRounds } from '../model/finalsChoices';
import { TiebreakerRow } from './TiebreakerRow';
import { TiebreakerDuration } from './TiebreakerDuration';
import { hatAbweichung, ohneRunden, sichtbareRunden, wirksameRegel } from './tiebreakerAbweichung';

interface FinalsTiebreakerProps {
  formData: Partial<Tournament>;
  /** Die angezeigte (abgeleitete) Wahl; fehlt sie, gilt die gespeicherte. */
  shown?: FinalsConfig;
  onUpdate: <K extends keyof Tournament>(field: K, value: Tournament[K]) => void;
}

const MODES: readonly TiebreakerMode[] = ['shootout', 'overtime-then-shootout', 'goldenGoal'];

/** Kurze Namen in allen Feldern: die langen werden am Handy im Feld abgeschnitten. */
const nameKey = (mode: TiebreakerMode) => (mode === 'overtime-then-shootout'
  ? 'finalsConfig.tiebreaker.byRoundOvertimeThenShootout' as const
  : `finalsConfig.tiebreaker.options.${mode}` as const);

/** Eine Dauer für alle Runden: bei Mischung aus Golden Goal und Verlängerung neutral benannt. */
const dauerKey = (modi: ReadonlySet<TiebreakerMode>) => {
  if (modi.size > 1) {
    return 'finalsConfig.tiebreaker.mixedDuration' as const;
  }
  return modi.has('goldenGoal')
    ? 'finalsConfig.tiebreaker.goldenGoalDuration' as const
    : 'finalsConfig.tiebreaker.overtimeDuration' as const;
};

export const FinalsTiebreaker: React.FC<FinalsTiebreakerProps> = ({ formData, shown, onUpdate }) => {
  const { t } = useTranslation('wizard');
  const rundenId = useId();
  const [geoeffnet, setGeoeffnet] = useState(false);
  const [fragtNach, setFragtNach] = useState(false);
  const preset = (shown ?? formData.finalsConfig)?.preset ?? 'none';

  if (preset === 'none') {
    return null;
  }

  const auswahl = MODES.map((mode) => ({ value: mode, label: t(nameKey(mode)) }));
  // Ohne gespeicherte Werte: genau das, womit gespielt wird (`tiebreakSource`, `serverRules`); gespeichert wird dadurch nichts.
  const alle = formData.finalsConfig?.tiebreaker ?? TIEBREAK_FALLBACK_MODE;
  const dauer = formData.finalsConfig?.tiebreakerDuration ?? 5;
  const runden = formData.finalsConfig?.tiebreakerByRound;
  // nur Runden, die der Plan hat; ohne erzeugbaren Plan die des Typs
  const rundenZeilen = planFinalsRounds(formData) ?? sichtbareRunden(preset);
  const abweichung = hatAbweichung(rundenZeilen, alle, runden);
  const offen = abweichung || geoeffnet;
  const mitZeit = new Set(rundenZeilen.map((runde) => wirksameRegel(runde, alle, runden)).filter((mode) => mode !== 'shootout'));

  const speichere = (aenderung: Partial<FinalsConfig>) =>
    onUpdate('finalsConfig', { preset, ...formData.finalsConfig, ...aenderung });

  const waehleAlle = (tiebreaker: TiebreakerMode) => {
    setGeoeffnet(offen);
    speichere({ tiebreaker, tiebreakerByRound: offen ? runden : ohneRunden(runden, rundenZeilen) });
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

  return (
    <OptionenKasten testId="finals-tiebreaker" titel={t('finalsConfig.tiebreaker.title')}>
      <TiebreakerRow
        testId="tiebreaker-all"
        label={t('finalsConfig.tiebreaker.allKnockout')}
        value={alle}
        options={auswahl}
        onChange={waehleAlle}
      />

      {mitZeit.size > 0 && (
        <>
          <TiebreakerDuration
            label={t(dauerKey(mitZeit))}
            unit={t('finalsConfig.tiebreaker.minutes')}
            value={dauer}
            onChange={(tiebreakerDuration) => speichere({ tiebreakerDuration })}
          />
          <KastenHinweis>{t('finalsConfig.tiebreaker.thenShootout')}</KastenHinweis>
        </>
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
              value={wirksameRegel(runde, alle, runden)}
              options={auswahl}
              onChange={(mode) => waehleRunde(runde, mode)}
            />
          ))}
        </ZeilenStapel>
      </AufklappBlock>

      {fragtNach && (
        <ConfirmDialog
          // Fokus zuerst auf „Abbrechen“, Enter löst nichts aus: zweimal Enter verwirft nichts
          variant="danger"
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
