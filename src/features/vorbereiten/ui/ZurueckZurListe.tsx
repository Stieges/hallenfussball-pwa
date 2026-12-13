/**
 * ZurueckZurListe – Rückweg von der Lösung einer Zeile zur Liste „Was fehlt noch“ (@VS-028: ein Tipp hin, ein Tipp zurück).
 * Steht nur, wenn die Adresse den Parameter `von=was-fehlt-noch` trägt, also wenn man aus der Liste kommt; sonst nichts. Das Turnier steht in der Adresse,
 * so sitzt der Baustein in den Bestandsseiten (Kopf der Verwaltung, Kategorie-Seite des Admin-Centers) ohne neue Props. Er liest die Adresse
 * (`#/…` der App) selbst und hängt an keinem Router, damit Bestandsseiten ohne Router-Rahmen unverändert bleiben.
 */
import { useSyncExternalStore, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { ArbeitsTaste } from '../../../components/ui/molecules/ArbeitsTaste';
import { Icons } from '../../../components/ui/Icons';
import { iconSizeValues } from '../../../design-tokens';
import { VON_WAS_FEHLT_NOCH, wasFehltNochPfad } from '../model/sprungZiel';

const TURNIER_IN_ADRESSE = /^\/tournament\/([a-zA-Z0-9-]+)(?:\/|$)/;

const abonniere = (onChange: () => void): (() => void) => {
  window.addEventListener('hashchange', onChange);
  return () => { window.removeEventListener('hashchange', onChange); };
};
const aktuelleAdresse = (): string => window.location.hash;

export function ZurueckZurListe(): ReactElement | null {
  const { t } = useTranslation('vorbereiten');
  const hash = useSyncExternalStore(abonniere, aktuelleAdresse);
  const [pfad = '', abfrage = ''] = hash.replace(/^#/, '').split('?');
  const turnierId = TURNIER_IN_ADRESSE.exec(pfad)?.[1];
  if (new URLSearchParams(abfrage).get('von') !== VON_WAS_FEHLT_NOCH || turnierId === undefined) {
    return null;
  }
  return (
    <div data-testid="zurueck-zur-liste-leiste">
      <ArbeitsTaste
        icon={<Icons.ChevronLeft size={iconSizeValues.sm} />}
        aria-label={t('zurueckZurListe.name')}
        onClick={() => { window.location.hash = wasFehltNochPfad(turnierId); }}
        data-testid="zurueck-zur-liste"
      >
        {t('zurueckZurListe.taste')}
      </ArbeitsTaste>
    </div>
  );
}
