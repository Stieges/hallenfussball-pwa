/**
 * FortsetzenZeileArea – „Spiel fortsetzen“ über dem nächsten Spiel (@SL-269, @SL-270, @SL-271; Entscheidung B, Plan Spiel fortsetzen, PR-4).
 *
 * Hat Tom „Nächstes Spiel“ getippt, zeigt das Cockpit schon Spiel 12; für Spiel 11 bleibt „Spiel fortsetzen“ bis zum Fristende als Zeile erreichbar:
 * „Spiel 11 · Ende 2:1 · [Spiel 11 fortsetzen] noch 25 s“. Das Spiel kommt von außen (`fortsetzbar`, `useEndstandFortsetzen`: Fenster, Regel D, Korrektur);
 * Ansicht, Befehl und Dialog gehören diesem Bereich, denn die Hülle ist an das GEZEIGTE Spiel gebunden. Eine Zeit für Taste und Zeile: `quittungRestMs`
 * der Engine-Ansicht von Spiel 11 (dieselbe Rechnung wie die Taste). Nach dem Fortsetzen meldet `onFortgesetzt`, dass das Cockpit zu Spiel 11 wechselt.
 * Helfer ohne Steuerrecht bekommen statt Taste und Zeile den Hinweis „Korrektur über die Turnierleitung“ (@SL-045).
 */
import { useCallback, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { iconSizeValues } from '../../../design-tokens';
import { useEngineClockCommands } from '../../../hooks/useEngineClockCommands';
import { Icons } from '../../ui/Icons';
import { MatchIcons } from '../../ui/IconsMatch';
import { FortsetzenZeile } from '../../ui/molecules/FortsetzenZeile';
import { HinweisMitTaste } from '../../ui/molecules/HinweisMitTaste';
import { useEnginePhase } from '../hooks/useEnginePhase';
import { useFortsetzen } from '../hooks/useFortsetzen';
import type { FortsetzbaresSpiel } from '../model/fortsetzen';
import { ResumeFinishedDialog } from './ResumeFinishedDialog';

export interface FortsetzenZeileAreaProps {
  /** Das Spiel mit offener Frist; `null`/fehlt: keine Zeile. */
  fortsetzbar: FortsetzbaresSpiel | null | undefined;
  /** Das gezeigte Spiel: steht dessen Endstand selbst da, hat es die Taste in der Leiste, nicht die Zeile. */
  gezeigteId: string;
  tournamentId: string;
  melde: (stufe: 2 | 3, text: string) => void;
  /** Spiel fortgesetzt: das Cockpit wechselt zu diesem Spiel. */
  onFortgesetzt?: (matchId: string) => void;
}

function ZeileMitDialog({ fortsetzbar, tournamentId, melde, onFortgesetzt }: Omit<FortsetzenZeileAreaProps, 'gezeigteId' | 'fortsetzbar'> & { fortsetzbar: FortsetzbaresSpiel }): ReactElement | null {
  const { t } = useTranslation('cockpit');
  const view = useEnginePhase(fortsetzbar.matchId);
  const spiel = { id: fortsetzbar.matchId, homeTeam: { id: fortsetzbar.homeTeamId }, awayTeam: { id: fortsetzbar.awayTeamId } };
  const onError = useCallback((text: string) => { melde(2, text); }, [melde]);
  const { reopen } = useEngineClockCommands({ tournamentId, match: spiel, onError });
  const fortsetzeUndWechsle = useCallback(async (uhrMs: number): Promise<string | null> => {
    const id = await reopen(uhrMs);
    if (id !== null) { onFortgesetzt?.(fortsetzbar.matchId); }
    return id;
  }, [reopen, onFortgesetzt, fortsetzbar.matchId]);
  const fortsetzen = useFortsetzen({
    matchId: fortsetzbar.matchId, engineView: view, kannSteuern: true, endstandSteht: true, reopen: fortsetzeUndWechsle, melde, meldung: t('meldung.fortgesetztNachAbpfiff'),
  });
  if (!fortsetzen.moeglich) { return null; }
  const nummer = fortsetzbar.spielNummer;
  const sekunden = Math.ceil((view?.quittungRestMs ?? 0) / 1000);
  return (
    <>
      <FortsetzenZeile
        symbol={<MatchIcons.Stopwatch size={iconSizeValues.md} />}
        ende={t('fortsetzenZeile.ende', { nummer, stand: fortsetzbar.stand })}
        taste={t('fortsetzenZeile.taste', { nummer })}
        rest={t('leiste.fortsetzenRest', { sekunden })}
        onFortsetzen={fortsetzen.oeffne}
      />
      <ResumeFinishedDialog offen={fortsetzen.offen} spielNummer={nummer} grenzen={fortsetzen.grenzen} teams={[{ id: fortsetzbar.homeTeamId, name: fortsetzbar.homeTeamName }, { id: fortsetzbar.awayTeamId, name: fortsetzbar.awayTeamName }]} onFortsetzen={fortsetzen.bestaetige} onAbbrechen={fortsetzen.schliesse} />
    </>
  );
}

export function FortsetzenZeileArea({ fortsetzbar, gezeigteId, tournamentId, melde, onFortgesetzt }: FortsetzenZeileAreaProps): ReactElement | null {
  const { t } = useTranslation('cockpit');
  if (!fortsetzbar || fortsetzbar.matchId === gezeigteId) { return null; }
  if (fortsetzbar.weg === 'turnierleitung') {
    return <HinweisMitTaste ton="ruhig" symbol={<Icons.Info size={iconSizeValues.sm} />} titel={t('leiste.beendet')} data-testid="match-continue-row-turnierleitung" />;
  }
  return <ZeileMitDialog fortsetzbar={fortsetzbar} tournamentId={tournamentId} melde={melde} onFortgesetzt={onFortgesetzt} />;
}
