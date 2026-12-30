/**
 * Reiter „Endstand“, mehrere Gruppen ohne Finalrunde: Teilen sich Teams verschiedener Gruppen Platz 1, darf die
 * Turnierleitung freiwillig entscheiden und bis zum Turnierabschluss zurücknehmen (A5-2, @ET-068, @ET-082). Nichts hier
 * verlangt eine Entscheidung – deshalb keine Haupttaste; ohne Eintrag bleibt Platz 1 geteilt (@ET-067). Der Helfer sieht
 * nur ein Ergebnis.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CSSProperties } from 'react';
import { cssVars } from '../../../design-tokens';
import { Button } from '../../../components/ui/Button';
import { InlineNotice } from '../../../components/ui/molecules/InlineNotice';
import { decidedBy } from '../../../core/standings/decisionLog';
import { crossGroupTie } from '../../../core/standings/finalStandings';
import type { OpenTieBlock } from '../../../core/standings/tieViews';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { OVERALL_GROUP } from '../../../core/models/standingsGroups';
import type { Tournament } from '../../../types/tournament';
import { DecidedInfo } from './DecidedInfo';
import { TieDecisionDialog } from './TieDecisionDialog';
import { listText } from './tieFormat';
import { useStandingTie } from './standingTieContext';
import { useWithdrawDecision } from './useWithdrawDecision';

const list: CSSProperties = { display: 'grid', gap: cssVars.spacing.sm, margin: `${cssVars.spacing.md} 0` };
const line: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.md, lineHeight: cssVars.lineHeights.bodyMd };
const actionButton: CSSProperties = { minHeight: cssVars.touchTargets.primary, padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}` };

export const CrossGroupTieHint = ({ tournament }: { tournament: Tournament }) => {
  const { t, i18n } = useTranslation('tournament');
  const tie = useStandingTie();
  const isMobile = useIsMobile();
  const view = useMemo(() => crossGroupTie(tournament), [tournament]);
  const [dialogBlock, setDialogBlock] = useState<OpenTieBlock | null>(null);
  const { busyId, failed, withdraw } = useWithdrawDecision(tournament.id);
  const over = tournament.lifecycleStatus === 'finished' || tournament.lifecycleStatus === 'cancelled';
  if (tie === null || over) {
    return null;
  }

  const nameOf = (teamId: string): string => tournament.teams.find((team) => team.id === teamId)?.name ?? '';
  const decision = view?.decision;
  const offer = view !== null && decision === undefined && view.fixed && tie.canDecide;
  if (decision === undefined && !offer && dialogBlock === null) {
    return null;
  }

  return (
    <div style={list} data-testid="cross-tie">
      {offer ? (
        <InlineNotice
          tone="info"
          footer={(
            <>
              <Button
                variant="secondary"
                size="lg"
                fullWidth={isMobile}
                disabled={!tie.online}
                style={isMobile ? actionButton : { ...actionButton, alignSelf: 'flex-start' }}
                onClick={() => setDialogBlock({ groupId: OVERALL_GROUP, teamIds: view.teamIds, place: 1, size: view.teamIds.length, mayShare: false })}
                data-testid="cross-tie-decide"
              >
                {t('standingsTie.notice.decide')}
              </Button>
              {tie.online ? null : <p style={{ ...line, fontWeight: cssVars.fontWeights.semibold }}>{t('standingsTie.acrossGroups.offline')}</p>}
            </>
          )}
        >
          <p style={line}>{t('standingsTie.acrossGroups.teamsShare', { names: listText(view.teamIds.map(nameOf), i18n.language) })}</p>
        </InlineNotice>
      ) : null}
      {view !== null && decision !== undefined ? (
        <DecidedInfo
          acrossGroups
          block={{ groupId: OVERALL_GROUP, decision, place: 1, size: view.teamIds.length }}
          nameOf={nameOf}
          canDecide={tie.canDecide}
          author={tie.canDecide ? decidedBy(tournament, decision.id) : undefined}
          closed={false}
          busy={busyId === decision.id}
          failed={failed[decision.id] ?? null}
          onWithdraw={() => { void withdraw(decision.id); }}
        />
      ) : null}
      {dialogBlock !== null ? (
        <TieDecisionDialog acrossGroups tournament={tournament} block={dialogBlock} onClose={() => setDialogBlock(null)} />
      ) : null}
    </div>
  );
};
