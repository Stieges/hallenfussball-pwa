/**
 * ArbeitsplatzScreen – Seite `/tournament/<id>/turniertag` (Plan „Arbeitsplatz – erste sichtbare Scheibe“, PR-A). Nur ansehen.
 *
 * Lader und Zugang: das Turnier wird WIE HEUTE geladen (`useTournamentManager`, dazu `useAutoRecompletion`); dessen Hintergrundpflichten
 * (K.-o.-Plätze besetzen, erneut abschließen) laufen mit, eine benannte Ausnahme von „nur ansehen“ (Plan 4.2, @AB-066). Der Zugang
 * (@AB-067, @AB-061) entscheidet vor dem Inhalt: lädt, kein Recht (ohne Turniernamen), Helfer auf die heutige Ansicht, sonst die Ansicht.
 * Trägt keine Klasse (@GS-016).
 */
import { useCallback, useEffect, type ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useTournamentManager } from '../hooks/useTournamentManager';
import { useAutoRecompletion } from '../hooks/useAutoRecompletion';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { Zustand } from '../components/ui/molecules/Zustand';
import { ArbeitsplatzRahmen } from '../components/layout/ArbeitsplatzRahmen';
import { useArbeitsplatzZugang } from '../features/arbeitsplatz/hooks/useArbeitsplatzZugang';
import { ArbeitsplatzAnsicht } from '../features/arbeitsplatz/ArbeitsplatzAnsicht';
import { heutigeAnsichtPfad } from '../features/arbeitsplatz/model/phasen';
import { useLadeDauer } from '../features/arbeitsplatz/hooks/useLadeDauer';

export interface ArbeitsplatzScreenProps {
  tournamentId: string;
}

export function ArbeitsplatzScreen({ tournamentId }: ArbeitsplatzScreenProps): ReactElement {
  const { t } = useTranslation('arbeitsplatz');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { tournament, schedule, isLoading, loadingError, reload } = useTournamentManager(tournamentId);
  const reloadFresh = useCallback(() => { void reload({ fresh: true }); }, [reload]);
  useAutoRecompletion(tournamentId, tournament, reloadFresh);
  const { ergebnis, turnierZustand } = useArbeitsplatzZugang(tournamentId, tournament?.lifecycleStatus, tournament !== null || !isLoading);
  const { isOnline } = useOnlineStatus();
  // @AB-062: Das Gerät kennt das Turnier und zeigt seinen Stand; dauert das Laden über 10 Sekunden oder antwortet der Server mit einem Fehler, steht ein Hinweis dabei
  const langesLaden = useLadeDauer(isLoading && tournament !== null);
  const ladeHinweis = tournament !== null && loadingError !== null ? 'serverAntwortetNicht' : langesLaden ? 'dauertLaenger' : undefined;

  // Helfer (Turnier läuft): die heutige Ansicht desselben Felds öffnet statt dieser Seite (@AB-067 Zeile 6); ersetzt den Eintrag
  const feldAusAdresse = Number(params.get('f'));
  useEffect(() => {
    // nur mit geladenem Turnier: nach einem Ladefehler (kein Turnier) gilt „kein Recht“, keine Umleitung (@AB-067 Zeile 7)
    if (ergebnis === 'heutige' && tournament !== null) {
      void navigate(heutigeAnsichtPfad(tournamentId, Number.isInteger(feldAusAdresse) && feldAusAdresse >= 1 ? feldAusAdresse : null), { replace: true });
    }
  }, [ergebnis, tournament, navigate, tournamentId, feldAusAdresse]);

  const rahmen = (inhalt: ReactElement): ReactElement => (
    <ArbeitsplatzRahmen linksName={t('rahmen.phasen')} mitteName={t('rahmen.mitte')} mitte={inhalt} />
  );

  if (ergebnis === 'laedt' || (ergebnis === 'heutige' && (tournament !== null || isLoading))) {
    return rahmen(<Zustand variante="laden" testId="arbeitsplatz-laedt-turnier" titel={t('ladenTurnier.titel')} text={t('ladenTurnier.text')} />);
  }
  // @AB-062 Zeile 3: Der Server antwortet mit einem Fehler und das Gerät kennt das Turnier nicht: kein „nicht gefunden“, sondern der Fehler mit zwei Wegen
  if (tournament === null && !isLoading && loadingError !== null && isOnline) {
    return rahmen(
      <Zustand
        variante="fehler" testId="arbeitsplatz-laden-fehlgeschlagen" titel={t('ladenFehler.titel')} text={t('ladenFehler.text')}
        aktion={{ label: t('ladenFehler.nochmal'), testId: 'arbeitsplatz-laden-nochmal', onAktion: reloadFresh }}
        zweiteAktion={{ label: t('ladenFehler.start'), testId: 'arbeitsplatz-laden-start', onAktion: () => { void navigate('/'); } }}
      />,
    );
  }
  if (ergebnis === 'keinRecht') {
    // dieselbe Seite wie bei fehlendem Recht, ohne den Namen des Turniers (@AB-061, @AB-067)
    return rahmen(<Zustand variante="fehler" testId="arbeitsplatz-kein-recht" titel={t('keinRecht.titel')} text={t('keinRecht.text')} aktion={{ label: t('keinRecht.taste'), testId: 'arbeitsplatz-kein-recht-zurueck', onAktion: () => { void navigate('/'); } }} />);
  }
  if (tournament === null || schedule === null) {
    if (isLoading) {
      return rahmen(<Zustand variante="laden" testId="arbeitsplatz-laedt-turnier" titel={t('ladenTurnier.titel')} text={t('ladenTurnier.text')} />);
    }
    // @AB-046 Zeile 3: das Gerät kennt das Turnier nicht und das Netz fehlt: es liegt auf einem anderen Gerät, Weg zur Startseite
    if (!isOnline) {
      return rahmen(<Zustand variante="leer" testId="arbeitsplatz-anderes-geraet" titel={t('anderesGeraet.titel')} text={t('anderesGeraet.text')} aktion={{ label: t('anderesGeraet.taste'), testId: 'arbeitsplatz-anderes-geraet-start', onAktion: () => { void navigate('/'); } }} />);
    }
    return rahmen(<Zustand variante="fehler" testId="arbeitsplatz-kein-recht" titel={t('keinRecht.titel')} text={t('keinRecht.text')} aktion={{ label: t('keinRecht.taste'), testId: 'arbeitsplatz-kein-recht-zurueck', onAktion: () => { void navigate('/'); } }} />);
  }
  return <ArbeitsplatzAnsicht tournament={tournament} schedule={schedule} turnierZustand={turnierZustand} ladeHinweis={ladeHinweis} />;
}
