/**
 * ArbeitsplatzVerbindung – das Zeichen „gespeichert“ bzw. „Keine Verbindung – wird nachgereicht“ im Kopf der Mitte (@AB-048, @AB-046 Zeile 1, @AB-062 Zeile 2).
 * Der Bestand zeichnet: `VerbindungsStatus` (@SL-168) mit denselben Quellen wie die Pille des heutigen Cockpits (Netz, Ausgang, Verbinden-Versuch).
 * Ohne Netz, bei hängendem Ausgang oder wenn der Server nicht antwortet (`serverAntwortetNicht`) steht „Keine Verbindung – wird nachgereicht“;
 * warten Einträge, dazu „Offline“, „N Einträge warten“ und „Verbinden“. Ist das Netz da, sind aber noch Einträge unterwegs, steht ruhig und ohne
 * Warnfarbe „Wird übertragen …“ (@AB-048 Zeile 5), erst danach „gespeichert“. Trägt selbst keine Klasse (@GS-016).
 */
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { VerbindungsStatus } from '../../components/ui/molecules/VerbindungsStatus';
import { useEngineOutboxSummary } from '../match-engine/useEngineOutboxSummary';
import { useVerbindenVersuch } from '../match-engine/useVerbindenVersuch';

export function ArbeitsplatzVerbindung({ turnierId, serverAntwortetNicht = false }: { turnierId: string; serverAntwortetNicht?: boolean }): ReactElement {
  const { t } = useTranslation('arbeitsplatz');
  const { isOnline } = useOnlineStatus();
  const { pendingCount, sendBlocked } = useEngineOutboxSummary(turnierId);
  const { verbinde, laeuft } = useVerbindenVersuch();
  return (
    <VerbindungsStatus
      status={isOnline && !sendBlocked && !laeuft && !serverAntwortetNicht ? 'online' : 'offline'}
      wartende={pendingCount}
      uebertraegt={pendingCount > 0}
      onVerbinden={verbinde}
      verbindet={laeuft}
      testId="arbeitsplatz-verbindung"
      texte={{
        online: t('verbindung.online'),
        uebertraegt: t('verbindung.uebertraegt'),
        offline: pendingCount > 0 ? t('verbindung.offline') : t('verbindung.offlineNachgereicht'),
        verbinden: t('verbindung.verbinden'),
        verbindet: t('verbindung.verbindet'),
        wartend: (anzahl) => t('verbindung.wartend', { count: anzahl }),
      }}
    />
  );
}
