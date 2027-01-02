/**
 * @FU-109 „Verwerfen ohne erreichbaren Server löscht nichts und lädt den Stand des Servers nach“: Statuszeile
 * „Verworfen – der Stand des Servers wird geladen, sobald die Verbindung steht“ für das geöffnete Turnier.
 *
 * Eine Zeile im normalen Fluss über die volle Breite (Text bricht um): der Inhalt darunter rückt nach unten und wird nie
 * verdeckt (Review Version-Fix R1). Die Gastgeber setzen sie direkt unter ihren Kopf – Admin Center unter `AdminHeader`
 * (`sticky` unterhalb des Kopfs), Cockpit unter die Anzeigetafel. Ohne Wartendes rendert sie nichts.
 */
import { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars, iconSizeValues } from '../../../design-tokens';
import { Icons } from '../../../components/ui/Icons';
import { useSyncStatus } from '../../../hooks/useSyncStatus';

// Innenabstand, Tönung und Unterkante wie die anderen Hinweiszeilen unter dem Kopf (`TournamentSyncLine`)
const lineStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.sm,
    width: '100%',
    boxSizing: 'border-box',
    padding: `${cssVars.spacing.sm} ${cssVars.spacing.lg}`,
    // deckend: Seitenhintergrund, darüber die (halbtransparente) Warn-Tönung
    backgroundColor: cssVars.colors.background,
    backgroundImage: `linear-gradient(${cssVars.colors.warningBannerBg}, ${cssVars.colors.warningBannerBg})`,
    borderBottom: `${cssVars.borderWidth.thin} solid ${cssVars.colors.warningBannerBorder}`,
    color: cssVars.colors.textPrimary,
    fontSize: cssVars.fontSizes.bodySm,
    whiteSpace: 'normal',
    overflowWrap: 'anywhere',
};
const iconStyle: CSSProperties = { display: 'flex', flexShrink: 0, color: cssVars.colors.warning };

export interface AwaitingServerCopyLineProps {
    tournamentId: string;
    /** Abstand nach oben, wenn die Zeile beim Scrollen unter einem festen Kopf stehen bleiben soll (`sticky`). */
    stickyTop?: number;
    zIndex?: number;
}

export function AwaitingServerCopyLine({ tournamentId, stickyTop, zIndex }: AwaitingServerCopyLineProps) {
    const { t } = useTranslation('common');
    const { awaitingServerCopyIds = [], isCloudSyncAvailable } = useSyncStatus();
    if (!isCloudSyncAvailable || !awaitingServerCopyIds.includes(tournamentId)) { return null; }
    const sticky: CSSProperties = stickyTop === undefined ? {} : { position: 'sticky', top: stickyTop, zIndex };
    return (
        <div style={{ ...lineStyle, ...sticky }} role="status" data-testid="sync-awaiting-server-copy">
            <span aria-hidden="true" style={iconStyle}><Icons.Download size={iconSizeValues.sm} /></span>
            <span>{t('syncStatus.awaitingServerCopy')}</span>
        </div>
    );
}
