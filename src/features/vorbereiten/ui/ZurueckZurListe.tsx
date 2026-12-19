/**
 * ZurueckZurListe – Rückweg von der Lösung einer Zeile zur Liste „Was fehlt noch“ (@VS-028: ein Tipp hin, ein Tipp zurück).
 * Steht nur, wenn die Adresse den Parameter `von=was-fehlt-noch` trägt, also wenn man aus der Liste kommt; sonst nichts. Das Turnier steht in der Adresse,
 * so sitzt der Baustein in den Bestandsseiten (Kopf der Verwaltung, Kategorie-Seite des Admin-Centers) ohne neue Props. Navigation über den Router
 * (`navigate`, URL-ROUTING); außerhalb eines Routers steht nichts.
 */
import type { ReactElement } from 'react';
import { useInRouterContext, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { RueckwegLeiste } from '../../../components/ui/molecules/RueckwegLeiste';
import { ArbeitsTaste } from '../../../components/ui/molecules/ArbeitsTaste';
import { Icons } from '../../../components/ui/Icons';
import { iconSizeValues } from '../../../design-tokens';
import { VON_WAS_FEHLT_NOCH, wasFehltNochPfad } from '../model/sprungZiel';

const TURNIER_IN_ADRESSE = /^\/tournament\/([a-zA-Z0-9-]+)(?:\/|$)/;

function Rueckweg(): ReactElement | null {
  const { t } = useTranslation('vorbereiten');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const turnierId = TURNIER_IN_ADRESSE.exec(pathname)?.[1];
  if (params.get('von') !== VON_WAS_FEHLT_NOCH || turnierId === undefined) {
    return null;
  }
  return (
    <RueckwegLeiste testId="zurueck-zur-liste-leiste">
      <ArbeitsTaste
        icon={<Icons.ChevronLeft size={iconSizeValues.sm} />}
        aria-label={t('zurueckZurListe.name')}
        onClick={() => { void navigate(wasFehltNochPfad(turnierId)); }}
        data-testid="zurueck-zur-liste"
      >
        {t('zurueckZurListe.taste')}
      </ArbeitsTaste>
    </RueckwegLeiste>
  );
}

export function ZurueckZurListe(): ReactElement | null {
  return useInRouterContext() ? <Rueckweg /> : null;
}
