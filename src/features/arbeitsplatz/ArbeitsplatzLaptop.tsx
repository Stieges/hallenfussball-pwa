/**
 * ArbeitsplatzLaptop – der Laptop-Aufbau der ersten Scheibe (@AB-001): links die Phasenleiste, in der Mitte die Tafel eines Felds oder ein
 * Zustand. NUR ANSEHEN (@AB-066): keine Eintragstaste, keine Tastenkürzel; ein fester Hinweis nennt die heutige Ansicht. Setzt Bausteine
 * zusammen und trägt selbst keine Klasse (@GS-016); Gestaltung steckt in `layout/ArbeitsplatzRahmen` und `ui/molecules`.
 */
import { type ReactElement } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Tournament } from '../../types/tournament';
import type { GeneratedSchedule } from '../../core/generators';
import { Icons } from '../../components/ui/Icons';
import { Button } from '../../components/ui/Button';
import { iconSizeValues } from '../../design-tokens';
import { ArbeitsplatzRahmen } from '../../components/layout/ArbeitsplatzRahmen';
import { TafelRahmen } from '../../components/ui/molecules/TafelRahmen';
import { TafelPlatzhalter } from '../../components/ui/molecules/TafelPlatzhalter';
import { Platzhalter } from '../../components/ui/molecules/Platzhalter';
import { Zustand } from '../../components/ui/molecules/Zustand';
import { HinweisMitTaste } from '../../components/ui/molecules/HinweisMitTaste';
import { ArbeitsTaste } from '../../components/ui/molecules/ArbeitsTaste';
import { ScoreboardArea } from '../../components/live-cockpit/areas/ScoreboardArea';
import { abschlussPfad, heutigeAnsichtPfad, spielplanPfad, vorbereitenPfad } from './model/phasen';
import { PhasenLeiste } from './PhasenLeiste';
import { ArbeitsplatzFeldwahl } from './ArbeitsplatzFeldwahl';
import { ArbeitsplatzVerbindung } from './ArbeitsplatzVerbindung';
import { SchmalePhasenLeiste } from './SchmalePhasenLeiste';
import { RechtstexteOffen, RechtstexteSchmal } from './ArbeitsplatzRechtstexte';
import { useSeitenleistenZustand } from './hooks/useSeitenleistenZustand';
import type { SeitenleistenZustand } from './model/seitenleisten';
import type { LeerHinweis } from './model/leerHinweis';
import type { TurnierZustand } from './model/zugang';
import { useArbeitsplatzSpiel, type SpielAnsicht } from './hooks/useArbeitsplatzSpiel';

export interface ArbeitsplatzLaptopProps {
  tournament: Tournament;
  schedule: GeneratedSchedule;
  turnierZustand: TurnierZustand;
  /** Nur einem Feld zugeteilt (@AB-073); in der ersten Scheibe kommt dieser Weg nicht vor (Helfer werden umgeleitet). */
  nurEigenesFeld?: boolean;
  /** Start der Seitenleisten, solange das Gerät nichts gemerkt hat (aus der Fenstergröße). Nur der Wert beim Einhängen zählt (@AB-013). */
  seitenleistenStart?: SeitenleistenZustand;
  /** Das Laden dauert länger als 5 Sekunden oder der Server antwortet nicht; das Gerät zeigt seinen Stand dazu (@AB-062 Zeilen 1 und 2). */
  ladeHinweis?: LadeHinweis;
}

export type LadeHinweis = 'dauertLaenger' | 'serverAntwortetNicht';

const BEIDE_OFFEN: SeitenleistenZustand = { links: true, rechts: true };

export function ArbeitsplatzLaptop({ tournament, schedule, turnierZustand, nurEigenesFeld = false, seitenleistenStart = BEIDE_OFFEN, ladeHinweis }: ArbeitsplatzLaptopProps): ReactElement {
  const { t } = useTranslation('arbeitsplatz');
  const { t: tTournament } = useTranslation('tournament');
  const navigate = useNavigate();
  const geschlossen = turnierZustand !== 'laeuft';
  // Der Rahmen der App tritt zurück (keine Fußzeile, keine festen Leisten) schon in `ArbeitsplatzScreen`, auch beim Laden (@AB-074)
  const { zustand: leisten, aktion: leistenAktion } = useSeitenleistenZustand(seitenleistenStart);
  const spiel = useArbeitsplatzSpiel({ tournament, schedule, geschlossen, nurEigenesFeld });
  const turnierId = tournament.id;
  const feldName = (n: number): string => tTournament('management.field', { number: n });
  const geheZu = (pfad: string): void => { void navigate(pfad); };

  const heutigeTaste = (
    <ArbeitsTaste data-testid="arbeitsplatz-zur-heutigen-ansicht" onClick={() => { geheZu(heutigeAnsichtPfad(turnierId, spiel.feld)); }}>
      {t('nurAnsehen.taste')}
    </ArbeitsTaste>
  );
  const kopfHinweis = geschlossen ? (
    <HinweisMitTaste
      data-testid="arbeitsplatz-geschlossen-hinweis" ton="ruhig" symbol={<Icons.Info size={iconSizeValues.sm} />}
      titel={t(turnierZustand === 'abgebrochen' ? 'geschlossen.abgebrochen.titel' : 'geschlossen.abgeschlossen.titel')}
      zusatz={t(turnierZustand === 'abgebrochen' ? 'geschlossen.abgebrochen.text' : 'geschlossen.abgeschlossen.text')}
    />
  ) : (
    <HinweisMitTaste data-testid="arbeitsplatz-nur-ansehen-hinweis" ton="ruhig" symbol={<Icons.Info size={iconSizeValues.sm} />} titel={t('nurAnsehen.text')} taste={heutigeTaste} />
  );

  // @AB-045 Zeile 2: Turnier ohne Spielplan (Entwurf): „Noch kein Spielplan“ mit dem Weg zu „Vorbereiten“, kein leeres Cockpit
  const keinSpielplan = !geschlossen && tournament.matches.length === 0;
  const keinSpielplanZustand = (
    <Zustand
      variante="leer" testId="arbeitsplatz-kein-spielplan" titel={t('keinSpielplan.titel')} text={t('keinSpielplan.text')}
      aktion={{ label: t('keinSpielplan.taste'), testId: 'arbeitsplatz-zu-vorbereiten', onAktion: () => { geheZu(vorbereitenPfad(turnierId)); } }}
    />
  );

  const ladeHinweisZeile = ladeHinweis === undefined ? null : (
    <HinweisMitTaste
      data-testid="arbeitsplatz-lade-hinweis" ton={ladeHinweis === 'dauertLaenger' ? 'ruhig' : 'warn'} symbol={<Icons.Info size={iconSizeValues.sm} />}
      titel={t(ladeHinweis === 'dauertLaenger' ? 'ladeHinweis.dauertLaenger' : 'ladeHinweis.serverAntwortetNicht')}
      zusatz={t('ladeHinweis.standVomGeraet')}
    />
  );

  const mitte = (
    <>
      {ladeHinweisZeile}
      {geschlossen ? kopfHinweis : null}
      {keinSpielplan ? keinSpielplanZustand : mitteInhalt(spiel.ansicht)}
    </>
  );

  function leerZustand(hinweis: LeerHinweis): ReactElement {
    const feld = feldName(spiel.feld);
    if (hinweis.art === 'andereLaeuft') {
      const anderes = feldName(hinweis.haupt.feld);
      const text = { feld, anderes, nummer: hinweis.haupt.nummer };
      return (
        <Zustand
          variante="leer" testId="arbeitsplatz-leer-andere-laeuft"
          titel={hinweis.mitTaste ? t('leer.andereLaeuft.titel', text) : t('leer.andereLaeuft.nurSatz', text)}
          aktion={hinweis.mitTaste ? { label: t('leer.andereLaeuft.taste', { feld: anderes }), testId: 'arbeitsplatz-zu-feld', onAktion: () => { spiel.wechsleFeld(hinweis.haupt.feld); } } : undefined}
          weitere={hinweis.mitTaste ? { titel: t('leer.andereLaeuft.weitere'), eintraege: hinweis.weitere.map((w) => ({ id: String(w.feld), label: t('leer.andereLaeuft.weiteresSpiel', { feld: feldName(w.feld), nummer: w.nummer }) })) } : undefined}
        />
      );
    }
    if (hinweis.art === 'keinSpielAnFeld') {
      return <Zustand variante="leer" testId="arbeitsplatz-leer-kein-spiel" titel={t('leer.keinSpielAnFeld.titel', { feld })} aktion={{ label: t('leer.keinSpielAnFeld.taste'), testId: 'arbeitsplatz-zum-spielplan', onAktion: () => { geheZu(spielplanPfad(turnierId)); } }} />;
    }
    return <Zustand variante="leer" testId="arbeitsplatz-leer-kein-spiel-mehr" titel={t('leer.keinSpielMehr.titel')} text={t('leer.keinSpielMehr.text')} aktion={{ label: t('leer.keinSpielMehr.taste'), testId: 'arbeitsplatz-zum-abschluss', onAktion: () => { geheZu(abschlussPfad(turnierId)); } }} />;
  }

  function mitteInhalt(ansicht: SpielAnsicht): ReactElement {
    switch (ansicht.art) {
      case 'laedt':
        return <Zustand variante="laden" testId="arbeitsplatz-laedt" titel={t('laden.titel')} text={t('laden.text')} platzhalter={<TafelPlatzhalter />} />;
      case 'tafel':
        return <TafelRahmen hinweis={geschlossen ? null : kopfHinweis}><ScoreboardArea {...ansicht.tafel} /></TafelRahmen>;
      case 'leer':
        return leerZustand(ansicht.hinweis);
      case 'nichtGespielt':
        return <Zustand variante="leer" testId="arbeitsplatz-nicht-gespielt" titel={t('geschlossen.nichtGespielt')} />;
      case 'nichtLeitbar':
        return <Zustand variante="leer" testId="arbeitsplatz-nicht-leitbar" titel={t('spiel.nichtLeitbar')} />;
      case 'vorbereitungFehlt':
        return <Zustand variante="fehler" testId="arbeitsplatz-vorbereitung" titel={t('spiel.vorbereitungFehlt')} aktion={{ label: t('spiel.erneut'), testId: 'arbeitsplatz-erneut', onAktion: ansicht.erneut }} />;
    }
  }

  // @AB-012: „Vollbild“ ist gedrückt, solange beide Seitenleisten eingeklappt sind
  const vollbild = !leisten.links && !leisten.rechts;
  return (
    <ArbeitsplatzRahmen
      linksName={t('rahmen.phasen')} mitteName={t('rahmen.mitte')} rechtsName={t('rahmen.rechts')}
      links={<PhasenLeiste turnierId={turnierId} turnierName={tournament.title} />}
      linksSchmal={<SchmalePhasenLeiste turnierId={turnierId} />}
      fuss={<RechtstexteOffen />} fussSchmal={<RechtstexteSchmal />}
      linksOffen={leisten.links} onLinksUmklappen={() => { leistenAktion({ art: 'linksUmklappen' }); }}
      rechts={<Platzhalter testId="arbeitsplatz-rechts-folgt" text={t('rechts.folgt')} />}
      rechtsOffen={leisten.rechts} onRechtsUmklappen={() => { leistenAktion({ art: 'rechtsUmklappen' }); }}
      mitteKopf={(
        <>
          <ArbeitsplatzVerbindung turnierId={turnierId} serverAntwortetNicht={ladeHinweis === 'serverAntwortetNicht'} />
          <Button variant="secondary" aria-pressed={vollbild} onClick={() => { leistenAktion({ art: 'vollbild' }); }} data-testid="arbeitsplatz-vollbild">
            {t('vollbild.taste')}
          </Button>
        </>
      )}
      mitteFelder={geschlossen || spiel.anzahlFelder < 2 || keinSpielplan ? undefined : <ArbeitsplatzFeldwahl staende={spiel.feldStaende} gewaehlt={spiel.feld} onWaehle={spiel.wechsleFeld} />}
      mitte={mitte}
    />
  );
}
