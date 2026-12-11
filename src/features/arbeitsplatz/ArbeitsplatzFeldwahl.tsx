/**
 * ArbeitsplatzFeldwahl – der Feld-Umschalter des Arbeitsplatzes (@AB-034, @AB-035): nur bei zwei oder mehr Feldern, je Feld Stand und Restzeit.
 * Setzt den Baustein `FeldUmschalter` mit den Texten und den Ständen des Geräts zusammen; wechseln ändert nur die Adresse dieses Geräts
 * (`replace`, kein Verlaufseintrag) und schreibt nichts, was Bildschirm oder Helfer zeigen (@AP-046). Trägt selbst keine Klasse (@GS-016).
 */
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { FeldUmschalter, type FeldUmschalterEintrag } from '../../components/ui/molecules/FeldUmschalter';
import type { FeldStand } from './model/feldStaende';

export interface ArbeitsplatzFeldwahlProps {
  staende: readonly FeldStand[];
  gewaehlt: number;
  onWaehle: (feld: number) => void;
}

export function ArbeitsplatzFeldwahl({ staende, gewaehlt, onWaehle }: ArbeitsplatzFeldwahlProps): ReactElement | null {
  const { t } = useTranslation('arbeitsplatz');
  const { t: tTournament } = useTranslation('tournament');
  const eintraege: FeldUmschalterEintrag[] = staende.map((s) => {
    const name = tTournament('management.field', { number: s.feld });
    const stand = s.tore === null ? null : `${String(s.tore.heim)} : ${String(s.tore.gast)}`;
    const rest = s.tore === null ? null : (s.rest ?? t('felder.restFehlt'));
    const ansage = s.tore === null
      ? t('felder.ansageZwischen', { feld: name })
      : t('felder.ansage', { feld: name, heim: s.tore.heim, gast: s.tore.gast, rest: s.rest ?? t('felder.restFehlt') });
    return { nummer: s.feld, name, stand, rest, zwischenText: t('felder.zwischen'), ansage };
  });
  return <FeldUmschalter eintraege={eintraege} gewaehlt={gewaehlt} onWaehle={onWaehle} name={t('felder.name')} testId="arbeitsplatz-felder" />;
}
