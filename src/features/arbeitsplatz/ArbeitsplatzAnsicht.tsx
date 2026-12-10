/**
 * ArbeitsplatzAnsicht – wählt nach Fenster zwischen Laptop-Aufbau und Hinweis (@AB-002, @AB-069, @AB-064). Trägt selbst keine Klasse (@GS-016).
 *
 * In der ersten Scheibe gibt es nur den Laptop-Aufbau. Alles andere zeigt den Hinweis mit dem Knopf „Zur heutigen Ansicht“ (Ü-1, @AB-064);
 * der Hinweis ersetzt den Handy-Aufbau (Scheibe 3) und zählt nicht als dessen Erfüllung. SCHRANKE bis PR-B: der Laptop-Aufbau erscheint
 * nur ab Breite 1024, die zwei kleinen Querfenster (768 × 540, 844 × 390) zeigen bis zum Einklappen der Seitenleisten den Hinweis.
 * Die Schranke steht hier und nicht in `aufbauFuer`, damit die Regeltests dort unverändert gelten; PR-B entfernt sie.
 */
import type { ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Tournament } from '../../types/tournament';
import type { GeneratedSchedule } from '../../core/generators';
import { breakpointValues } from '../../design-tokens';
import { ArbeitsplatzRahmen } from '../../components/layout/ArbeitsplatzRahmen';
import { Zustand } from '../../components/ui/molecules/Zustand';
import { aufbauFuer } from './model/aufbauFuer';
import { heutigeAnsichtPfad } from './model/phasen';
import type { TurnierZustand } from './model/zugang';
import { useFenstermasse } from './hooks/useFenstermasse';
import { ArbeitsplatzLaptop } from './ArbeitsplatzLaptop';

/** Bis PR-B: Laptop-Aufbau nur ab dieser Breite (Ü-1, @AB-064). */
const SCHRANKE_BREITE_BIS_PR_B = breakpointValues.desktop;

export interface ArbeitsplatzAnsichtProps {
  tournament: Tournament;
  schedule: GeneratedSchedule;
  turnierZustand: TurnierZustand;
  nurEigenesFeld?: boolean;
}

export function ArbeitsplatzAnsicht({ tournament, schedule, turnierZustand, nurEigenesFeld }: ArbeitsplatzAnsichtProps): ReactElement {
  const masse = useFenstermasse();
  const aufbau = aufbauFuer(masse).aufbau;
  if (aufbau === 'laptop' && masse.breite >= SCHRANKE_BREITE_BIS_PR_B) {
    return <ArbeitsplatzLaptop tournament={tournament} schedule={schedule} turnierZustand={turnierZustand} nurEigenesFeld={nurEigenesFeld} />;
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
