/**
 * ArbeitsplatzScreen – Seite `/tournament/<id>/turniertag` (Plan „Arbeitsplatz – erste sichtbare Scheibe“, PR-A). Nur ansehen.
 *
 * Lader und Zugang: das Turnier wird WIE HEUTE geladen (`useTournamentManager`, dazu `useAutoRecompletion`); dessen Hintergrundpflichten
 * (K.-o.-Plätze besetzen, erneut abschließen) laufen mit, eine benannte Ausnahme von „nur ansehen“ (Plan 4.2, @AB-066). Der Zugang
 * (@AB-067, @AB-061) entscheidet vor dem Inhalt: lädt, kein Recht (ohne Turniernamen), Helfer auf die heutige Ansicht, sonst die Ansicht.
 * Trägt keine Klasse (@GS-016).
 */
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useTournamentManager } from '../hooks/useTournamentManager';
import { useAutoRecompletion } from '../hooks/useAutoRecompletion';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { TafelPlatzhalter } from '../components/ui/molecules/TafelPlatzhalter';
import { Zustand } from '../components/ui/molecules/Zustand';
import { ArbeitsplatzRahmen } from '../components/layout/ArbeitsplatzRahmen';
import { useArbeitsplatzZugang } from '../features/arbeitsplatz/hooks/useArbeitsplatzZugang';
import { PhasenLeiste } from '../features/arbeitsplatz/PhasenLeiste';
import { ArbeitsplatzAnsicht } from '../features/arbeitsplatz/ArbeitsplatzAnsicht';
import { heutigeAnsichtPfad } from '../features/arbeitsplatz/model/phasen';
import { useLadeDauer } from '../features/arbeitsplatz/hooks/useLadeDauer';
import { useFenstermasse } from '../features/arbeitsplatz/hooks/useFenstermasse';
import { useSeitenleistenZustand } from '../features/arbeitsplatz/hooks/useSeitenleistenZustand';
import { aufbauFuer } from '../features/arbeitsplatz/model/aufbauFuer';
import { RechtstexteOffen, RechtstexteSchmal } from '../features/arbeitsplatz/ArbeitsplatzRechtstexte';
import { useAnnounceCockpitFrame } from '../components/live-cockpit/frame/cockpitFrame';

export interface ArbeitsplatzScreenProps {
  tournamentId: string;
}

export function ArbeitsplatzScreen({ tournamentId }: ArbeitsplatzScreenProps): ReactElement {
  const { t } = useTranslation('arbeitsplatz');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { tournament, schedule, isLoading, serverAbruf, reload, nochmalVersuchen } = useTournamentManager(tournamentId);
  const reloadFresh = useCallback(() => { void reload({ fresh: true }); }, [reload]);
  // „Nochmal versuchen“ (@AB-062): solange der Versuch läuft, meldet die Taste das (H-9)
  const [versucht, setVersucht] = useState(false);
  const nochmal = useCallback(() => { setVersucht(true); void nochmalVersuchen().finally(() => { setVersucht(false); }); }, [nochmalVersuchen]);
  useAutoRecompletion(tournamentId, tournament, reloadFresh);
  const { ergebnis, turnierZustand } = useArbeitsplatzZugang(tournamentId, tournament?.lifecycleStatus, tournament !== null || !isLoading);
  const { isOnline } = useOnlineStatus();
  // @AB-062: Das Gerät kennt das Turnier und zeigt seinen Stand; dauert das Laden über 5 Sekunden oder antwortet der Server mit einem Fehler, steht ein Hinweis dabei
  // Der Ausgang des Abrufs beim Server kommt vom Lader (`serverAbruf`), nicht aus einem Fehler des Ladens: das lokale Lesen scheitert praktisch nie
  const langesLaden = useLadeDauer(isLoading || (isOnline && serverAbruf === 'laeuft')); // ohne Netz gilt @AB-048, kein „dauert länger“
  const serverOhneAntwort = isOnline && (serverAbruf === 'fehler' || serverAbruf === 'abgelaufen');
  const ladeHinweis = tournament === null ? undefined : serverOhneAntwort ? 'serverAntwortetNicht' : langesLaden ? 'dauertLaenger' : undefined;
  const ladeText = tournament === null && langesLaden ? t('ladeHinweis.dauertLaenger') : t('ladenTurnier.text');

  // Helfer (Turnier läuft): die heutige Ansicht desselben Felds öffnet statt dieser Seite (@AB-067 Zeile 6); ersetzt den Eintrag
  const feldAusAdresse = Number(params.get('f'));
  useEffect(() => {
    // nur mit geladenem Turnier: nach einem Ladefehler (kein Turnier) gilt „kein Recht“, keine Umleitung (@AB-067 Zeile 7)
    if (ergebnis === 'heutige' && tournament !== null) {
      void navigate(heutigeAnsichtPfad(tournamentId, Number.isInteger(feldAusAdresse) && feldAusAdresse >= 1 ? feldAusAdresse : null), { replace: true });
    }
  }, [ergebnis, tournament, navigate, tournamentId, feldAusAdresse]);

  // Im Laptop-Aufbau steht der Rahmen der App zurück (keine Fußzeile, @SL-140) und „Impressum“ / „Datenschutz“ stehen unten in der linken Spalte
  // des Aufbaus (@AB-074): in jedem Zustand der Seite am selben Ort, auch beim Laden, damit nichts springt, wenn der Arbeitsplatz erscheint.
  const { aufbau, start } = aufbauFuer(useFenstermasse());
  const laptop = aufbau === 'laptop';
  useAnnounceCockpitFrame(laptop);
  // beim Laden gilt, was das Gerät gemerkt hat (@AB-012), wie in der Ansicht; sonst springt der Fuß beim Erscheinen (Breite der Spalte)
  const { zustand: leisten } = useSeitenleistenZustand(start);
  const rechtstexte = laptop ? { fuss: <RechtstexteOffen />, fussSchmal: <RechtstexteSchmal />, linksOffen: leisten.links } : {};
  const rahmen = (inhalt: ReactElement): ReactElement => (
    <ArbeitsplatzRahmen linksName={t('rahmen.phasen')} mitteName={t('rahmen.mitte')} mitte={inhalt} {...rechtstexte} />
  );
  // Ladezustand als Aufbau mit Platzhaltern (@AB-046 Zeile 2); die Phasenleiste mit dem Turniernamen erst, wenn die Rolle feststeht (Leitung, @AB-061)
  // und nur im Laptop-Aufbau (Review PR #657, H1: am Handy zeigt die Ansicht den Hinweis ohne Leiste)
  const rolleSteht = ergebnis === 'offen' || ergebnis === 'lesen';
  const ladeRahmen = (): ReactElement => (
    <ArbeitsplatzRahmen
      linksName={t('rahmen.phasen')} mitteName={t('rahmen.mitte')}
      {...rechtstexte}
      links={laptop && rolleSteht && tournament !== null ? <PhasenLeiste turnierId={tournamentId} turnierName={tournament.title} /> : undefined}
      mitte={<Zustand variante="laden" testId="arbeitsplatz-laedt-turnier" titel={t('ladenTurnier.titel')} text={ladeText} platzhalter={<TafelPlatzhalter />} />}
    />
  );

  // @AB-062 Zeilen 3 und 5: das Gerät kennt das Turnier nicht und der Abruf endet mit Fehler oder ohne Antwort: nie „kein Recht“, sondern der Fehler mit zwei Wegen
  if (tournament === null && !isLoading && serverOhneAntwort) {
    return rahmen(
      <Zustand
        variante="fehler" testId="arbeitsplatz-laden-fehlgeschlagen" titel={t('ladenFehler.titel')} text={t('ladenFehler.text')}
        aktion={{ label: versucht ? t('ladenFehler.versucht') : t('ladenFehler.nochmal'), testId: 'arbeitsplatz-laden-nochmal', onAktion: nochmal, beschaeftigt: versucht }}
        zweiteAktion={{ label: t('ladenFehler.start'), testId: 'arbeitsplatz-laden-start', onAktion: () => { void navigate('/'); } }}
      />,
    );
  }
  if (ergebnis === 'laedt' || (ergebnis === 'heutige' && (tournament !== null || isLoading))) {
    return ladeRahmen();
  }
  if (ergebnis === 'keinRecht') {
    // dieselbe Seite wie bei fehlendem Recht, ohne den Namen des Turniers (@AB-061, @AB-067)
    return rahmen(<Zustand variante="fehler" testId="arbeitsplatz-kein-recht" titel={t('keinRecht.titel')} text={t('keinRecht.text')} aktion={{ label: t('keinRecht.taste'), testId: 'arbeitsplatz-kein-recht-zurueck', onAktion: () => { void navigate('/'); } }} />);
  }
  if (tournament === null || schedule === null) {
    if (isLoading) {
      return ladeRahmen();
    }
    // @AB-046 Zeile 3: das Gerät kennt das Turnier nicht und das Netz fehlt: es liegt auf einem anderen Gerät, Weg zur Startseite
    if (!isOnline) {
      return rahmen(<Zustand variante="leer" testId="arbeitsplatz-anderes-geraet" titel={t('anderesGeraet.titel')} text={t('anderesGeraet.text')} aktion={{ label: t('anderesGeraet.taste'), testId: 'arbeitsplatz-anderes-geraet-start', onAktion: () => { void navigate('/'); } }} />);
    }
    // @AB-062 „nie kein Recht“: solange der Server noch nicht geantwortet hat (z. B. nach der Rückkehr des Netzes), steht das Laden da; echtes „kein Recht“ erst nach seiner Antwort
    if (serverAbruf === 'laeuft') {
      return ladeRahmen();
    }
    return rahmen(<Zustand variante="fehler" testId="arbeitsplatz-kein-recht" titel={t('keinRecht.titel')} text={t('keinRecht.text')} aktion={{ label: t('keinRecht.taste'), testId: 'arbeitsplatz-kein-recht-zurueck', onAktion: () => { void navigate('/'); } }} />);
  }
  return <ArbeitsplatzAnsicht tournament={tournament} schedule={schedule} turnierZustand={turnierZustand} ladeHinweis={ladeHinweis} />;
}
