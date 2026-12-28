/**
 * FortsetzenPruefungArea – die Zeile zu „Spiel fortsetzen“, solange die Datenbank nicht geantwortet oder es abgewiesen hat
 * (@SL-147 Schlusszeilen 28.12.2026, @SL-258): „Spiel 11: Wartet auf Prüfung“ (erst nach etwa 1 Sekunde, damit eine schnelle Antwort nicht aufblitzt),
 * bei Ablehnung oder Klärung der Grund und der Weg über die Turnierleitung, bis „Verstanden“. Sie steht auch über einem anderen Spiel des Felds.
 * Nimmt die Datenbank an, meldet der Bereich „Spiel fortgesetzt“ und merkt den Hinweis „Halle informieren“ (@AP-045).
 */
import { useEffect, useReducer, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { iconSizeValues } from '../../../design-tokens';
import { useOnlineStatus } from '../../../hooks/useOnlineStatus';
import { useMatchEngineContextOptional } from '../../../features/match-engine/useMatchEngineContext';
import { rejectionReasonKey } from '../../../features/collaboration/outbox/rejectionText';
import { Icons } from '../../ui/Icons';
import { MatchIcons } from '../../ui/IconsMatch';
import { ArbeitsTaste } from '../../ui/molecules/ArbeitsTaste';
import { HinweisMitTaste } from '../../ui/molecules/HinweisMitTaste';
import type { SpielPruefung } from '../model/fortsetzenPruefungen';
import { istQuittiert, quittiere } from '../model/pruefungQuittiert';
import { merkeWiederOffen } from '../model/wiederOffenMerker';

/** Erst danach steht „Wartet auf Prüfung“ da. */
export const PRUEFUNG_ANZEIGE_NACH_MS = 1000;

export interface FortsetzenPruefungAreaProps {
  pruefungen: readonly SpielPruefung[] | undefined;
  /** Der Bereich ist ausgeblendet (Leibchen-Wahl am Handy): er zeigt nichts, beobachtet aber weiter. */
  verdeckt: boolean;
  melde: (stufe: 2 | 3, text: string) => void;
}

/** Meldet die Annahme: ein Spiel, das eben noch wartete, läuft jetzt. */
function useAngenommen(pruefungen: readonly SpielPruefung[], melde: FortsetzenPruefungAreaProps['melde'], meldung: string): void {
  const engine = useMatchEngineContextOptional()?.engine ?? null;
  const wartend = useRef(new Set<string>());
  useEffect(() => {
    const jetzt = new Set(pruefungen.filter((p) => p.pruefung.art === 'wartet').map((p) => p.matchId));
    for (const matchId of wartend.current) {
      if (!jetzt.has(matchId) && engine?.view(matchId)?.result.state.status === 'running') {
        merkeWiederOffen(matchId, Date.now());
        melde(3, meldung);
      }
    }
    wartend.current = jetzt;
  }, [pruefungen, engine, melde, meldung]);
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

function Abgewiesen({ spiel, onVerstanden }: { spiel: SpielPruefung; onVerstanden: () => void }): ReactElement | null {
  const { t } = useTranslation('cockpit');
  const { t: tc } = useTranslation('common');
  const { pruefung, spielNummer: nummer } = spiel;
  if (pruefung.art === 'wartet') { return null; }
  const schluessel = pruefung.art === 'abgewiesen' ? rejectionReasonKey(pruefung.code) : '';
  const grund = pruefung.art === 'zurKlaerung'
    ? t('fortsetzenPruefung.zurKlaerung')
    : pruefung.grund === 'sonst'
      ? t('fortsetzenPruefung.sonst', { grund: tc(schluessel, { defaultValue: schluessel }) })
      : t(`fortsetzenPruefung.${pruefung.grund}`);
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

export function FortsetzenPruefungArea({ pruefungen = KEINE, verdeckt, melde }: FortsetzenPruefungAreaProps): ReactElement | null {
  const { t } = useTranslation('cockpit');
  const [, neuZeichnen] = useReducer((n: number) => n + 1, 0);
  useAngenommen(pruefungen, melde, t('meldung.fortgesetztNachAbpfiff'));
  if (verdeckt) { return null; }
  return (
    <>
      {pruefungen.map((spiel) => spiel.pruefung.art === 'wartet'
        ? <Wartet key={spiel.pruefung.eventId} nummer={spiel.spielNummer} />
        : istQuittiert(spiel.pruefung.eventId)
          ? null
          : <Abgewiesen key={spiel.pruefung.eventId} spiel={spiel} onVerstanden={() => { quittiere(spiel.pruefung.eventId); neuZeichnen(); }} />)}
    </>
  );
}
