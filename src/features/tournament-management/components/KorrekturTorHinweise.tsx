/**
 * Hinweise der Grund-Rückfrage zu den gebuchten Toren (hf-9ld9): was bei dieser Korrektur feststeht. „Tor … entfällt“,
 * „Tor … zählt wieder“ mit der Wahl „Stattdessen Tor ohne Nummer“ (@EK-074), „1 Tor ohne Nummer entfällt“ (@EK-076).
 * Beim Spielabbruch zeigt die Rückfrage sie nicht (@EK-072). Gezeigt wird nur, was der Aufrufer gerechnet hat.
 */
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { ChipButton } from '../../../components/ui/atoms/ChipButton';
import { cssVars } from '../../../design-tokens';
import type { TorHinweis } from '../hooks/scheduleCorrectionTore';
import { torName } from './torTexte';

const blockStyle: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: cssVars.spacing.sm };
const lineStyle: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.md, color: cssVars.colors.textPrimary, overflowWrap: 'anywhere' };

export function KorrekturTorHinweise({ tore, stattdessen, onToggle }: { tore: TorHinweis[]; stattdessen: readonly string[]; onToggle: (teamId: string) => void }) {
  const { t } = useTranslation('tournament');
  return (
    <div style={blockStyle} data-testid="result-entry-goal-hints">
      {tore.map((team) => {
        const bleibt = stattdessen.includes(team.teamId);
        return [
          ...team.entfaellt.map((tor) => (
            <p key={tor.id} style={lineStyle} data-testid="result-entry-goal-removed">{t('schedule.resultEntry.goals.removed', { goal: torName(tor, team.teamName, t) })}</p>
          )),
          // Mit „Stattdessen“ kommt ein Tor ohne Nummer dazu, statt dass eines wegfällt.
          ...(team.ohneNummerEntfaellt > 0 && !(bleibt && team.zaehltWieder.length > 0)
            ? [<p key={`${team.teamId}-missing`} style={lineStyle} data-testid="result-entry-goal-missing">{t('schedule.resultEntry.goals.missingDropped', { team: team.teamName, count: team.ohneNummerEntfaellt })}</p>]
            : []),
          ...team.zaehltWieder.map((tor) => (
            <p key={tor.id} style={lineStyle} data-testid="result-entry-goal-returns">
              {t(bleibt ? 'schedule.resultEntry.goals.staysRemoved' : 'schedule.resultEntry.goals.returns', { goal: torName(tor, team.teamName, t) })}
            </p>
          )),
          ...(team.zaehltWieder.length > 0
            ? [
              <ChipButton key={`${team.teamId}-instead`} selected={bleibt} onClick={() => onToggle(team.teamId)} radius="full" size="minimum" fontSize="sm" data-testid="result-entry-goal-instead">
                {t('schedule.resultEntry.goals.instead')}
              </ChipButton>,
            ]
            : []),
        ];
      })}
    </div>
  );
}
