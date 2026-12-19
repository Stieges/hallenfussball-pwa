/**
 * PhasenLeiste – die feste Seitenleiste des Arbeitsplatzes: oben der Turniername, darunter die Phasen (@AB-001, @AB-004, @AB-065).
 * Sie steht erst, wenn die Rolle der Person feststeht (@AB-046 Zeile 2): solange sie unbekannt ist, zeigt die Seite (`ArbeitsplatzScreen`)
 * weder diese Leiste noch eine Platzhalter-Leiste, weil @AB-061 Zuschauern ohne Rolle keine Bereiche der Leitung und keinen Turniernamen zeigt.
 */
import type { ReactElement } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PhasenListe, type PhasenListePhase } from '../../components/ui/molecules/PhasenListe';
import { SeitenleistenSpalte } from '../../components/ui/molecules/SeitenleistenSpalte';
import { phasenFuer } from './model/phasen';

export function PhasenLeiste({ turnierId, turnierName }: { turnierId: string; turnierName: string }): ReactElement {
  const { t } = useTranslation('arbeitsplatz');
  const navigate = useNavigate();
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
    if (pfad !== undefined && pfad !== null) { void navigate(pfad); }
  };
  return (
    <SeitenleistenSpalte titel={turnierName} titelTestId="arbeitsplatz-turniername">
      <PhasenListe phasen={phasen} onOeffnen={oeffne} />
    </SeitenleistenSpalte>
  );
}
