/**
 * WasFehltNochEinstieg – Taste in der Verwaltung, die zur Liste „Was fehlt noch“ führt (Plan PR-2: Link aus der Verwaltung, nur wenn der Schalter an ist).
 * Navigation über den Router (`navigate`, URL-ROUTING). Ist `VORBEREITEN_SEITEN_SICHTBAR` aus, steht nichts da und die Verwaltung bleibt wie bisher.
 */
import type { ReactElement } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArbeitsTaste } from '../../../components/ui/molecules/ArbeitsTaste';
import { VORBEREITEN_SEITEN_SICHTBAR } from '../../../core/routing/routeRegistry';
import { wasFehltNochPfad } from '../model/sprungZiel';

export function WasFehltNochEinstieg({ tournamentId }: { tournamentId: string }): ReactElement | null {
  const { t } = useTranslation('vorbereiten');
  const navigate = useNavigate();
  if (!VORBEREITEN_SEITEN_SICHTBAR) {
    return null;
  }
  return (
    <div>
      <ArbeitsTaste onClick={() => { void navigate(wasFehltNochPfad(tournamentId)); }} data-testid="was-fehlt-noch-einstieg">{t('seite.titel')}</ArbeitsTaste>
    </div>
  );
}
