/**
 * Vor dem Entfernen eines Teams: steht es in der Finalrunde, erklärt ein Dialog warum es nicht geht (@ET-073).
 * Die Sperre selbst sitzt in `deleteTeamSafely`; hier nur der Weg zur Begründung.
 */
import { useCallback, useState } from 'react';
import type { Match, Team } from '../../types/tournament';
import { finalRoundRemovalBlock, type FinalRoundRemovalBlock } from '../../utils/teamHelpers';
import { TeamRemovalBlockedDialog, type BlockedTeamRemoval } from './TeamRemovalBlockedDialog';

export function useTeamRemovalGuard(matches: readonly Match[]) {
  const [blocked, setBlocked] = useState<BlockedTeamRemoval | null>(null);

  /** Auch für den Fall, dass erst das Entfernen selbst ablehnt (Stand hat sich seit der Rückfrage geändert). */
  const showBlocked = useCallback((name: string, stage: FinalRoundRemovalBlock) => setBlocked({ name, stage }), []);

  const guardRemoval = useCallback((team: Pick<Team, 'id' | 'name'>, proceed: () => void) => {
    const stage = finalRoundRemovalBlock(matches, team.id);
    if (stage) {
      showBlocked(team.name, stage);
    } else {
      proceed();
    }
  }, [matches, showBlocked]);

  const close = useCallback(() => setBlocked(null), []);

  return { guardRemoval, showBlocked, blockedDialog: <TeamRemovalBlockedDialog blocked={blocked} onClose={close} /> };
}
