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
import { iconSizeValues } from '../../design-tokens';
import { ArbeitsplatzRahmen } from '../../components/layout/ArbeitsplatzRahmen';
import { PhasenListe, type PhasenListePhase } from '../../components/ui/molecules/PhasenListe';
import { TafelRahmen } from '../../components/ui/molecules/TafelRahmen';
import { Zustand } from '../../components/ui/molecules/Zustand';
import { HinweisMitTaste } from '../../components/ui/molecules/HinweisMitTaste';
import { ArbeitsTaste } from '../../components/ui/molecules/ArbeitsTaste';
import { ScoreboardArea } from '../../components/live-cockpit/areas/ScoreboardArea';
import { useAnnounceCockpitFrame } from '../../components/live-cockpit/frame/cockpitFrame';
import { abschlussPfad, heutigeAnsichtPfad, phasenFuer, spielplanPfad } from './model/phasen';
import type { LeerHinweis } from './model/leerHinweis';
import type { TurnierZustand } from './model/zugang';
import { useArbeitsplatzSpiel, type SpielAnsicht } from './hooks/useArbeitsplatzSpiel';

export interface ArbeitsplatzLaptopProps {
  tournament: Tournament;
  schedule: GeneratedSchedule;
  turnierZustand: TurnierZustand;
  /** Nur einem Feld zugeteilt (@AB-073); in der ersten Scheibe kommt dieser Weg nicht vor (Helfer werden umgeleitet). */
  nurEigenesFeld?: boolean;
}

export function ArbeitsplatzLaptop({ tournament, schedule, turnierZustand, nurEigenesFeld = false }: ArbeitsplatzLaptopProps): ReactElement {
  const { t } = useTranslation('arbeitsplatz');
  const { t: tTournament } = useTranslation('tournament');
  const navigate = useNavigate();
  const geschlossen = turnierZustand !== 'laeuft';
  // Der Rahmen der App tritt zurück (kein Seitenkopf, keine festen Leisten), wie im heutigen Cockpit
  useAnnounceCockpitFrame(true);
  const spiel = useArbeitsplatzSpiel({ tournament, schedule, geschlossen, nurEigenesFeld });
  const turnierId = tournament.id;
  const feldName = (n: number): string => tTournament('management.field', { number: n });
  const geheZu = (pfad: string): void => { void navigate(pfad); };

  // Die Schlüssel der Phasenleiste entstehen aus Phase und Punkt; die Namensräume sind nur dynamisch typisierbar.
  const tDyn = t as unknown as (schluessel: string) => string;
  const phasen: PhasenListePhase[] = phasenFuer(turnierId).map((phase) => ({
    id: phase.id,
    titel: tDyn(`phasen.${phase.id}.titel`),
    punkte: phase.punkte.map((punkt) => ({
      id: punkt.id,
      label: tDyn(`phasen.${phase.id}.punkte.${punkt.id}`),
      href: punkt.pfad === null ? null : `#${punkt.pfad}`,
      aktuell: punkt.aktuell === true,
      zusatz: punkt.pfad === null ? t('phasen.zusatzFolgt') : punkt.aktuell === true ? undefined : t('phasen.zusatzHeutige'),
      testId: `phase-punkt-${phase.id}-${punkt.id}`,
    })),
  }));
  const oeffne = (punktId: string, phasenId: string): void => {
    const pfad = phasenFuer(turnierId).find((p) => p.id === phasenId)?.punkte.find((p) => p.id === punktId)?.pfad;
    if (pfad !== undefined && pfad !== null) { geheZu(pfad); }
  };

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

  const mitte = (
    <>
      {geschlossen ? kopfHinweis : null}
      {mitteInhalt(spiel.ansicht)}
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
        return <Zustand variante="laden" testId="arbeitsplatz-laedt" titel={t('laden.titel')} text={t('laden.text')} />;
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

  return (
    <ArbeitsplatzRahmen
      linksName={t('rahmen.phasen')} mitteName={t('rahmen.mitte')}
      links={<PhasenListe phasen={phasen} onOeffnen={oeffne} />}
      mitte={mitte}
    />
  );
}
