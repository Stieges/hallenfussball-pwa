/**
 * MatchProtocolSheet (@SL-193, @SL-288, Befunde C-PROTOKOLL-OHNE-EINSTIEG, C-PROTOKOLL-SPIELPLAN-ROH, @FU-080, @FU-082): „Protokoll ansehen“ am
 * Spiel – dieselbe Protokoll-Liste wie im Cockpit (`EventLogBottomSheet`), nur lesend. Die Einträge holt `useMatchProtocol` gezielt beim Öffnen
 * und bildet sie wie das Cockpit ab (richtiges Team, in Worten, Schüsse des Strafstoßschießens); ohne Cloud gilt der Stand aus `useLiveMatches`.
 * Ein zweites Abonnement auf dem Kanal des Spielplans gibt es nicht: es würde beim Schließen das des Spielplans mitnehmen.
 */
import { useTranslation } from 'react-i18next';
import type { LiveMatch } from '../../live-cockpit/types';
import { EventLogBottomSheet } from '../../live-cockpit/components/EventLogBottomSheet';
import { useMatchProtocol } from '../../../hooks/useMatchProtocol';
import { MatchProtocolNotice } from './MatchProtocolNotice';

export interface MatchProtocolSheetProps {
  liveMatches: ReadonlyMap<string, LiveMatch>;
  matchId: string;
  home: { id: string; name: string };
  away: { id: string; name: string };
  onClose: () => void;
}

export function MatchProtocolSheet({ liveMatches, matchId, home, away, onClose }: MatchProtocolSheetProps) {
  const { t } = useTranslation('cockpit');
  const { state, retry } = useMatchProtocol({ matchId, home, away, fallback: liveMatches.get(matchId) });
  if (state.status !== 'ready') {
    return (
      <MatchProtocolNotice onClose={onClose} title={t('eventLog.title')}
        text={t(state.status === 'loading' ? 'eventLog.loading' : 'eventLog.loadFailed')}
        retryLabel={state.status === 'error' ? t('eventLog.retry') : undefined} onRetry={retry} />
    );
  }
  const live = state.match;
  return (
    <EventLogBottomSheet
      isOpen
      onClose={onClose}
      events={live?.events ?? []}
      retractedEvents={live?.retractedEvents}
      shootoutKicks={live?.shootoutKicks}
      minutenRegeln={live?.minutenRegeln}
      homeTeamName={live?.homeTeam.name ?? home.name}
      awayTeamName={live?.awayTeam.name ?? away.name}
      homeTeamId={live?.homeTeam.id ?? home.id}
      awayTeamId={live?.awayTeam.id ?? away.id}
      matchId={matchId}
    />
  );
}
