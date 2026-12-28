/**
 * FortsetzenPruefungArea – die Zeile zu „Spiel fortsetzen“, solange die Datenbank nicht geantwortet oder es abgewiesen hat
 * (@SL-147 Schlusszeilen 28.12.2026, @SL-258): „Spiel 11: Wartet auf Prüfung“ (erst nach etwa 1 Sekunde, damit eine schnelle Antwort nicht aufblitzt),
 * bei Ablehnung oder Klärung der Grund und der Weg über die Turnierleitung, bis „Verstanden“. Sie steht auch über einem anderen Spiel des Felds.
 * Nimmt die Datenbank an, meldet der Bereich „Spiel 11 fortgesetzt“, holt das Spiel zurück, solange das gezeigte noch nicht angepfiffen ist, und
 * merkt den Hinweis „Halle informieren“ (@AP-045).
 */
import { useEffect, useReducer, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { iconSizeValues } from '../../../design-tokens';
import { useOnlineStatus } from '../../../hooks/useOnlineStatus';
import { useMatchEngineContextOptional } from '../../../features/match-engine/useMatchEngineContext';
import { PRUEFUNG_ANZEIGE_NACH_MS } from '../../../core/match/client';
import { rejectionReasonKey } from '../../../features/collaboration/outbox/rejectionText';
import { Icons } from '../../ui/Icons';
import { MatchIcons } from '../../ui/IconsMatch';
import { ArbeitsTaste } from '../../ui/molecules/ArbeitsTaste';
import { HinweisMitTaste } from '../../ui/molecules/HinweisMitTaste';
import type { SpielPruefung } from '../model/fortsetzenPruefungen';
import { istQuittiert, quittiere } from '../model/pruefungQuittiert';
import { merkeWiederOffen } from '../model/wiederOffenMerker';

export interface FortsetzenPruefungAreaProps {
  pruefungen: readonly SpielPruefung[] | undefined;
  /** Der Bereich ist ausgeblendet (Leibchen-Wahl am Handy): er zeigt nichts, beobachtet aber weiter. */
  verdeckt: boolean;
  melde: (stufe: 2 | 3, text: string) => void;
  gezeigteId: string;
  onFortgesetzt?: (matchId: string) => void;
  /** Weg nach der Absage am Gerät der Turnierleitung; `wiederOeffnen` = die Taste steht für das gezeigte Spiel. */
  istLeitung: boolean;
  wiederOeffnen: boolean;
}

/** Meldet die Annahme: ein Spiel, das eben noch wartete, läuft jetzt. */
function useAngenommen({ pruefungen, melde, gezeigteId, onFortgesetzt }: Pick<FortsetzenPruefungAreaProps, 'melde' | 'gezeigteId' | 'onFortgesetzt'> & { pruefungen: readonly SpielPruefung[] }): void {
  const { t } = useTranslation('cockpit');
  const engine = useMatchEngineContextOptional()?.engine ?? null;
  const wartend = useRef(new Map<string, number>());
  /** Meldung, die erst nach dem Wechsel zum Spiel kommt: die Meldezeile leert sich beim Spielwechsel (@SL-192). */
  const nachWechsel = useRef<{ matchId: string; text: string } | null>(null);
  useEffect(() => {
    const offen = nachWechsel.current;
    if (offen?.matchId !== gezeigteId) { return undefined; }
    const timer = setTimeout(() => { nachWechsel.current = null; melde(3, offen.text); }, 0);
    return () => { clearTimeout(timer); };
  }, [gezeigteId, melde]);
  useEffect(() => {
    const jetzt = new Map(pruefungen.filter((p) => p.pruefung.art === 'wartet').map((p) => [p.matchId, p.spielNummer]));
    for (const [matchId, nummer] of wartend.current) {
      if (!jetzt.has(matchId) && engine?.view(matchId)?.result.state.status === 'running') {
        merkeWiederOffen(matchId, Date.now());
        const text = t('meldung.fortgesetztSpiel', { nummer });
        const gezeigt = engine.view(gezeigteId)?.result.state.status ?? 'scheduled';
        if (matchId !== gezeigteId && gezeigt === 'scheduled' && onFortgesetzt) {
          nachWechsel.current = { matchId, text };
          onFortgesetzt(matchId);
        } else {
          melde(3, text);
        }
      }
    }
    wartend.current = jetzt;
  }, [pruefungen, engine, melde, t, gezeigteId, onFortgesetzt]);
}

function Wartet({ nummer }: { nummer: number }): ReactElement | null {
  const { t } = useTranslation('cockpit');
  const { isOnline } = useOnlineStatus();
  const [zeigen, setZeigen] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => { setZeigen(true); }, PRUEFUNG_ANZEIGE_NACH_MS);
    return () => { clearTimeout(timer); };
  }, []);
  if (!zeigen) { return null; }
  return (
    <HinweisMitTaste
      ton="ruhig" symbol={<MatchIcons.Stopwatch size={iconSizeValues.md} />} data-testid="fortsetzen-pruefung"
      titel={t('fortsetzenPruefung.wartet', { nummer })}
      zusatz={t(isOnline ? 'fortsetzenPruefung.ohneAntwort' : 'fortsetzenPruefung.ohneNetz')}
    />
  );
}

function Abgewiesen({ spiel, weg, onVerstanden }: { spiel: SpielPruefung; weg: 'weg' | 'wegWiederOeffnen' | 'wegKorrigieren'; onVerstanden: () => void }): ReactElement | null {
  const { t } = useTranslation('cockpit');
  const { t: tc } = useTranslation('common');
  const { pruefung, spielNummer: nummer } = spiel;
  if (pruefung.art === 'wartet') { return null; }
  const schluessel = pruefung.art === 'abgewiesen' ? rejectionReasonKey(pruefung.code) : '';
  const absage = pruefung.art === 'zurKlaerung'
    ? ''
    : pruefung.grund === 'sonst'
      ? t('fortsetzenPruefung.sonst', { grund: tc(schluessel, { defaultValue: schluessel }) })
      : t(`fortsetzenPruefung.${pruefung.grund}`);
  const grund = pruefung.art === 'zurKlaerung' ? t('fortsetzenPruefung.zurKlaerung') : `${absage} ${t(`fortsetzenPruefung.${weg}`)}`;
  return (
    <HinweisMitTaste
      symbol={<Icons.AlertTriangle size={iconSizeValues.md} />} data-testid="fortsetzen-pruefung"
      titel={t(pruefung.art === 'zurKlaerung' ? 'fortsetzenPruefung.bleibtZurKlaerung' : 'fortsetzenPruefung.bleibt', { nummer })}
      zusatz={grund}
      taste={<ArbeitsTaste imHinweis onClick={onVerstanden} data-testid="fortsetzen-pruefung-verstanden">{tc('actions.understood')}</ArbeitsTaste>}
    />
  );
}

const KEINE: readonly SpielPruefung[] = [];

export function FortsetzenPruefungArea({ pruefungen = KEINE, verdeckt, melde, gezeigteId, onFortgesetzt, istLeitung, wiederOeffnen }: FortsetzenPruefungAreaProps): ReactElement | null {
  const [, neuZeichnen] = useReducer((n: number) => n + 1, 0);
  useAngenommen({ pruefungen, melde, gezeigteId, onFortgesetzt });
  const wegFuer = (matchId: string) => !istLeitung ? 'weg' : wiederOeffnen && matchId === gezeigteId ? 'wegWiederOeffnen' : 'wegKorrigieren';
  if (verdeckt) { return null; }
  return (
    <>
      {pruefungen.map((spiel) => spiel.pruefung.art === 'wartet'
        ? <Wartet key={spiel.pruefung.eventId} nummer={spiel.spielNummer} />
        : istQuittiert(spiel.pruefung.eventId)
          ? null
          : <Abgewiesen key={spiel.pruefung.eventId} spiel={spiel} weg={wegFuer(spiel.matchId)} onVerstanden={() => { quittiere(spiel.pruefung.eventId); neuZeichnen(); }} />)}
    </>
  );
}
