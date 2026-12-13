/**
 * WasFehltNochScreen – Seite `/tournament/<id>/vorbereiten/was-fehlt-noch` (Vorbereiten V1, PR-2; Route hinter dem Schalter `VORBEREITEN_ROUTE_AN`).
 * Lader und Zugang: das Turnier wird wie heute geladen (`useTournamentManager`); nur Turnierleitung und Co-Admin sehen die Liste (@VS-031),
 * ein Helfer oder Fremder bekommt „Kein Zugriff“ ohne Turniernamen. Nach dem Abschluss bleibt die Liste für die Leitung offen (nur lesend, wie der Arbeitsplatz: `openAfterClose`), damit „Nur dieses Gerät“ sichtbar bleibt. Trägt keine Klasse (@GS-016): die Bausteine liegen in `components/`.
 */
import { useCallback, type ReactElement } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useTournamentManager } from '../hooks/useTournamentManager';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useCanState } from '../features/auth/hooks/useCan';
import { Zustand } from '../components/ui/molecules/Zustand';
import { ZustandSeite } from '../components/layout/ZustandSeite';
import { WasFehltNoch } from '../features/vorbereiten/ui/WasFehltNoch';
import type { Rolle } from '../core/vorbereiten/checkliste/zeile';

export interface WasFehltNochScreenProps {
  tournamentId: string;
}

export function WasFehltNochScreen({ tournamentId }: WasFehltNochScreenProps): ReactElement {
  const { t } = useTranslation('vorbereiten');
  const navigate = useNavigate();
  const { isOnline } = useOnlineStatus();
  const { tournament, isLoading, reload } = useTournamentManager(tournamentId);
  const leitung = useCanState('leadMatches', tournamentId, { openAfterClose: true });
  const spielbetrieb = useCanState('writeMatchData', tournamentId);
  const neuLaden = useCallback(async () => { await reload({ fresh: true }); }, [reload]);
  const start = (): void => { void navigate('/'); };

  // Rolle unbekannt (kein Netz, kein Gedächtnis): wie im Arbeitsplatz gilt die Leitung, die Liste ist nur lesend
  const rolle: Rolle = leitung.allowed || leitung.isUnknown === true ? 'turnierleitung' : spielbetrieb.allowed ? 'helfer' : 'keine';

  if (leitung.isLoading || (tournament === null && isLoading)) {
    return <ZustandSeite><Zustand variante="laden" testId="was-fehlt-noch-laedt" titel={t('seite.ladenTitel')} text={t('seite.ladenText')} /></ZustandSeite>;
  }
  if (rolle === 'helfer' || rolle === 'keine') {
    return (
      <ZustandSeite>
        <Zustand variante="fehler" testId="was-fehlt-noch-kein-recht" titel={t('seite.keinRechtTitel')} text={t('seite.keinRechtText')} aktion={{ label: t('seite.keinRechtTaste'), testId: 'was-fehlt-noch-kein-recht-start', onAktion: start }} />
      </ZustandSeite>
    );
  }
  if (tournament === null) {
    const [titel, text, taste] = isOnline
      ? [t('seite.keinRechtTitel'), t('seite.keinRechtText'), t('seite.keinRechtTaste')]
      : [t('seite.andererGeraetTitel'), t('seite.andererGeraetText'), t('seite.andererGeraetTaste')];
    return <ZustandSeite><Zustand variante="leer" testId="was-fehlt-noch-nicht-da" titel={titel} text={text} aktion={{ label: taste, testId: 'was-fehlt-noch-nicht-da-start', onAktion: start }} /></ZustandSeite>;
  }
  return <WasFehltNoch tournament={tournament} rolle={rolle} neuLaden={neuLaden} />;
}
