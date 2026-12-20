/**
 * ResultEntryProtocolRow (UR, @FU-080): Protokoll-Zeile eines Direkteintrags im Spielplan -- „Ergebnis eingetragen
 * von Olli“ bzw. ohne Namen „Ergebnis eingetragen“ (kein Recht @FU-065, Gast, ohne Netz, Name unbekannt).
 * Gleiches Aussehen wie `ProtocolRow` (Sidebar/BottomSheet), ohne Zeit und ohne Bearbeiten-Knopf.
 * Die Einträge kommen als eigene Liste (`useResultEntryEvents`), nicht über `LiveMatch.events` (R-UR-3).
 */
import { useCallback, useLayoutEffect, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import { useEventAuthors } from '../../../features/match-engine/useEventAuthors';

export interface ResultEntryProtocolRowsProps {
  /** Turnier des Spiels; `null` = noch unbekannt → Zeilen ohne Namen. */
  tournamentId: string | null;
  matchId: string;
  /** IDs der Direkteinträge (angenommen, nicht zurückgenommen), in Log-Reihenfolge. */
  ids: readonly string[];
  variant: 'sidebar' | 'sheet';
}

const ICON = '📝';

type NameOf = (eventId: string) => string | null;

function Row({ name, variant, isLast }: { name: string | null; variant: 'sidebar' | 'sheet'; isLast: boolean }) {
  const { t } = useTranslation('cockpit');
  const text = name ? t('sidebar.resultEntryBy', { name }) : t('sidebar.resultEntry');
  const sidebarStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.xs,
    padding: `${cssVars.spacing.sm} 0`,
    borderBottom: isLast ? 'none' : `1px solid ${cssVars.colors.borderSolid}`,
    fontSize: cssVars.fontSizes.sm,
  };
  const sheetStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.sm,
    padding: cssVars.spacing.md,
    backgroundColor: cssVars.colors.surfaceElevated,
    border: `1px solid ${cssVars.colors.border}`,
    borderRadius: cssVars.borderRadius.md,
    minHeight: cssVars.touchTargets.primary,
    fontSize: cssVars.fontSizes.sm,
    color: cssVars.colors.textPrimary,
  };
  const iconStyle: CSSProperties = { fontSize: cssVars.fontSizes.lg, flexShrink: 0 };
  return variant === 'sidebar' ? (
    <div style={sidebarStyle} data-testid="protocol-result-entry">
      <span aria-hidden="true">{ICON}</span>
      <span>{text}</span>
    </div>
  ) : (
    <div style={sheetStyle} data-testid="protocol-result-entry">
      <span style={iconStyle} aria-hidden="true">{ICON}</span>
      <span>{text}</span>
    </div>
  );
}

/** Liest die Namen und meldet `nameOf` nach oben; zeigt selbst nichts (die Zeilen bleiben davon unberührt). */
function NameSource({ tournamentId, matchId, onNameOf }: { tournamentId: string; matchId: string; onNameOf: (nameOf: NameOf | null) => void }) {
  const { nameOf } = useEventAuthors(tournamentId, matchId);
  // Layout-Effekt: der Name steht vor dem Zeichnen da (kein Frame ohne „von …“, auch beim eigenen wartenden Eintrag).
  useLayoutEffect(() => {
    onNameOf(nameOf);
    return () => { onNameOf(null); };
  }, [nameOf, onNameOf]);
  return null;
}

/**
 * Immer derselbe Elementbaum (hf-153, C-PROTOKOLL-ZEILE-NEU-EINGEHAENGT): die Zeilen hängen nicht an der Namensquelle,
 * die erst mit der geladenen `tournamentId` dazukommt -- sonst würden sie beim Nachladen ab- und neu aufgebaut.
 */
export function ResultEntryProtocolRows({ tournamentId, matchId, ids, variant }: ResultEntryProtocolRowsProps) {
  const [nameOf, setNameOf] = useState<NameOf | null>(null);
  // Funktion als Wert ablegen (nicht als Updater von setState).
  const onNameOf = useCallback((next: NameOf | null) => { setNameOf(() => next); }, []);
  if (ids.length === 0) {
    return null;
  }
  return (
    <>
      {tournamentId !== null && <NameSource tournamentId={tournamentId} matchId={matchId} onNameOf={onNameOf} />}
      {ids.map((id, index) => <Row key={id} name={nameOf ? nameOf(id) : null} variant={variant} isLast={index === ids.length - 1} />)}
    </>
  );
}

export default ResultEntryProtocolRows;
