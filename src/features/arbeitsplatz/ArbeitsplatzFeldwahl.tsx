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
    // Läuft dort ein Spiel, das Gerät kennt seinen Stand aber noch nicht: ein Platzhalter, nie „zwischen den Spielen“ (H-2)
    const stand = s.tore === null ? (s.laeuft ? t('felder.restFehlt') : null) : `${String(s.tore.heim)} : ${String(s.tore.gast)}`;
    const rest = s.tore === null ? (s.laeuft ? t('felder.restFehlt') : null) : (s.rest ?? t('felder.restFehlt'));
    const ansage = s.tore === null
      ? t(s.laeuft ? 'felder.ansageLaeuftOhneStand' : 'felder.ansageZwischen', { feld: name })
      : t('felder.ansage', { feld: name, heim: s.tore.heim, gast: s.tore.gast, rest: s.rest ?? t('felder.restFehlt') });
    return { nummer: s.feld, name, stand, rest, zwischenText: t('felder.zwischen'), ansage };
  });
  return <FeldUmschalter eintraege={eintraege} gewaehlt={gewaehlt} onWaehle={onWaehle} name={t('felder.name')} testId="arbeitsplatz-felder" />;
}
