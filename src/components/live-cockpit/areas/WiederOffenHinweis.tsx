/**
 * WiederOffenHinweis (@AP-045): nach „Spiel fortsetzen“ steht 10 Sekunden lang „Spiel wieder offen – Halle informieren“, wenn für das Feld ein
 * Hallen-Lautsprecher eingetragen ist (der Abpfiff-Ton war schon zu hören, die Halle wüsste sonst nicht, dass das Spiel weiterläuft). Ohne Lautsprecher
 * am Feld erscheint nichts. Nicht blockierend, kein Tipp nötig; ruhiger Ton (Auskunft). Die Abfrage des Lautsprecher-Stands läuft nur, solange der
 * Hinweis steht (`MitLautsprecher`).
 */
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { iconSizeValues } from '../../../design-tokens';
import { feldNummer } from '../../../features/hallenton/runtime/hallStatusAuswertung';
import { useHallStatus } from '../../../features/hallenton/useHallStatus';
import { Icons } from '../../ui/Icons';
import { HinweisMitTaste } from '../../ui/molecules/HinweisMitTaste';
import { useWiederOffenHinweis } from '../hooks/useWiederOffenHinweis';

export interface WiederOffenHinweisProps {
  tournamentId: string;
  matchId: string;
  /** Feld des Spiels (`field-N`). */
  feldId: string | undefined;
}

function MitLautsprecher({ tournamentId, feld }: { tournamentId: string; feld: number }): ReactElement | null {
  const { t } = useTranslation('cockpit');
  const status = useHallStatus(tournamentId);
  const lage = status.stand === 'aktuell' ? status.felder[feld] : undefined;
  if (lage === undefined || lage.art === 'keiner') { return null; }
  return <HinweisMitTaste ton="ruhig" symbol={<Icons.Info size={iconSizeValues.sm} />} titel={t('fortsetzen.wiederOffen')} data-testid="match-reopened-hint" />;
}

function HinweisFuerSpiel({ tournamentId, matchId, feldId }: WiederOffenHinweisProps): ReactElement | null {
  const steht = useWiederOffenHinweis(matchId);
  const feld = feldNummer(feldId);
  if (!steht || feld === null) { return null; }
  return <MitLautsprecher tournamentId={tournamentId} feld={feld} />;
}

/** Der Merker gehört dem Spiel: beim Wechsel des gezeigten Spiels beginnt der Baustein neu (`key`). */
export function WiederOffenHinweis(props: WiederOffenHinweisProps): ReactElement {
  return <HinweisFuerSpiel key={props.matchId} {...props} />;
}
