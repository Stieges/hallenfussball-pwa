/**
 * ArbeitsplatzAnsicht – wählt nach Fenster zwischen Laptop-Aufbau und Hinweis (@AB-002, @AB-069, @AB-064). Trägt selbst keine Klasse (@GS-016).
 *
 * In der ersten Scheibe gibt es nur den Laptop-Aufbau; er gilt ab Breite 1024 in jeder Drehung und quer ab 768 (die kleinen Querfenster
 * starten mit eingeklappten Seitenleisten, @AB-013). Alles andere zeigt den Hinweis mit dem Knopf „Zur heutigen Ansicht“ (Ü-1, @AB-064);
 * der Hinweis ersetzt den Handy-Aufbau (Scheibe 3) und zählt nicht als dessen Erfüllung.
 */
import { useState, type ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Tournament } from '../../types/tournament';
import type { GeneratedSchedule } from '../../core/generators';
import { ArbeitsplatzRahmen } from '../../components/layout/ArbeitsplatzRahmen';
import { Zustand } from '../../components/ui/molecules/Zustand';
import { aufbauFuer } from './model/aufbauFuer';
import type { SeitenleistenZustand } from './model/seitenleisten';
import { heutigeAnsichtPfad } from './model/phasen';
import type { TurnierZustand } from './model/zugang';
import { useFenstermasse } from './hooks/useFenstermasse';
import { ArbeitsplatzLaptop, type LadeHinweis } from './ArbeitsplatzLaptop';

export interface ArbeitsplatzAnsichtProps {
  tournament: Tournament;
  schedule: GeneratedSchedule;
  turnierZustand: TurnierZustand;
  nurEigenesFeld?: boolean;
  ladeHinweis?: LadeHinweis;
}

export function ArbeitsplatzAnsicht({ tournament, schedule, turnierZustand, nurEigenesFeld, ladeHinweis }: ArbeitsplatzAnsichtProps): ReactElement {
  const masse = useFenstermasse();
  const { aufbau, start } = aufbauFuer(masse);
  // Der Start gilt ab dem ersten Laptop-Aufbau; ein Umweg über den Hinweis setzt ihn nicht neu (@AB-013).
  const [ersterStart, setErsterStart] = useState<SeitenleistenZustand | null>(null);
  if (aufbau === 'laptop' && ersterStart === null) {
    setErsterStart(start);
  }
  if (aufbau === 'laptop') {
    return <ArbeitsplatzLaptop tournament={tournament} schedule={schedule} turnierZustand={turnierZustand} nurEigenesFeld={nurEigenesFeld} seitenleistenStart={ersterStart ?? start} ladeHinweis={ladeHinweis} />;
  }
  return <FensterHinweis turnierId={tournament.id} />;
}

/** Ü-1 (@AB-064): „Diese Ansicht gibt es für dieses Fenster noch nicht“ mit dem Knopf zur heutigen Ansicht desselben Turniers und Felds; kein Eintrag wird angeboten. */
export function FensterHinweis({ turnierId }: { turnierId: string }): ReactElement {
  const { t } = useTranslation('arbeitsplatz');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const roh = Number(params.get('f'));
  const feld = Number.isInteger(roh) && roh >= 1 ? roh : null;
  return (
    <ArbeitsplatzRahmen
      linksName={t('rahmen.phasen')} mitteName={t('rahmen.mitte')}
      mitte={(
        <Zustand
          variante="leer" testId="arbeitsplatz-hinweis-fenster" titel={t('hinweisFenster.titel')}
          aktion={{ label: t('hinweisFenster.taste'), testId: 'arbeitsplatz-hinweis-zur-heutigen-ansicht', onAktion: () => { void navigate(heutigeAnsichtPfad(turnierId, feld)); } }}
        />
      )}
    />
  );
}
