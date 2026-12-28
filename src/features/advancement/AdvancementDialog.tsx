/**
 * Dialog „Weiterkommen festlegen“ bzw. „Plätze festlegen“ (hf-pt8f, @TM-231, @TM-233, @TM-237, @TM-239, @TM-114, @ET-004,
 * @ET-006): Frage, Wahl, Folge, Grund – sonst nichts. Ist das Folgespiel begonnen, nur zum Lesen. Logik: `useAdvancement`.
 */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { TeamName } from '../../components/ui/atoms/TeamName';
import { Button } from '../../components/ui/Button';
import { Icons } from '../../components/ui/Icons';
import { DialogActions } from '../../components/ui/molecules/DialogActions';
import { DialogSurface } from '../../components/ui/molecules/DialogSurface';
import { InlineNotice } from '../../components/ui/molecules/InlineNotice';
import { useOptionalToast } from '../../components/ui/Toast';
import type { AdvancementChoice } from '../../core/models/advancement';
import { teamDisplayName } from '../../core/view/originText';
import { dialogWidths, iconSizeValues } from '../../design-tokens';
import type { Tournament } from '../../types/tournament';
import { useLooseT } from '../klaerungsliste/useLooseT';
import { advancementMatchName } from './advancementNames';
import { outcomeText } from './advancementOutcomeText';
import { previousLine } from './advancementPrevious';
import { useAdvancement, type AdvancementMessage } from './useAdvancement';
import * as styles from './advancementStyles';

export interface AdvancementDialogProps {
  tournament: Tournament;
  matchId: string;
  reload: () => Promise<void>;
  onClose: () => void;
}

const STARTED_KEYS: Readonly<Record<string, string>> = { final: 'startedFinal', thirdPlace: 'startedThirdPlace' };

export function AdvancementDialog({ tournament, matchId, reload, onClose }: AdvancementDialogProps) {
  const t = useLooseT();
  const { i18n } = useTranslation('tournament');
  const toast = useOptionalToast();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const flow = useAdvancement({
    tournament, matchId, reload, onClose,
    onSaved: () => { toast?.showSuccess(t('tournament:advancement.saved')); },
  });
  const { game, message } = flow;

  useEffect(() => {
    if (message?.kind === 'reasonRequired') {
      reasonRef.current?.focus();
    }
  }, [message]);

  if (!game) {
    return null;
  }

  const places = game.task === 'places';
  const name = (id: string): string => teamDisplayName(tournament.teams, id);
  const titleKey = `title${places ? 'Places' : 'Advance'}${game.decided ? 'Change' : ''}`;
  const choices = [
    ...game.teamIds.map((teamId, i) => ({ id: i === 0 ? 'A' : 'B', choice: { teamId }, label: name(teamId), team: true })),
    ...(game.canShare ? [{ id: 'shared', choice: { shared: true as const }, label: t('tournament:advancement.share', { place: game.place }), team: false }] : []),
  ];
  const chosen = (choice: AdvancementChoice): boolean =>
    (choice.shared === true ? flow.selection?.shared === true : flow.selection?.teamId === choice.teamId);
  const outcome = flow.selection === undefined ? null : outcomeText(tournament, game, flow.selection, t);
  const readOnly = flow.readOnly || flow.closing;

  const messageText = (m: AdvancementMessage): string => {
    switch (m.kind) {
      case 'teamRemoved':
        return t('tournament:advancement.msg.teamRemoved', { team: name(m.id ?? game.removedTeamId ?? '') });
      case 'decided':
        if (m.choice === undefined) {
          return t('tournament:advancement.msg.decidedCleared');
        }
        return m.choice.shared === true
          ? t('tournament:advancement.msg.decidedShared')
          : t('tournament:advancement.msg.decidedTeam', { team: name(m.choice.teamId) });
      case 'followUpStarted':
        return startedText(m.id);
      default:
        return t(`tournament:advancement.msg.${m.kind}`);
    }
  };
  function startedText(id: string | undefined): string {
    const follow = tournament.matches.find((match) => match.id === id);
    const key = STARTED_KEYS[follow?.finalType ?? ''] ?? 'startedOther';
    return t(`tournament:advancement.msg.${key}`, { match: follow ? advancementMatchName(follow, t) : '' });
  }

  return (
    <DialogSurface
      isOpen
      onClose={onClose}
      maxWidth={dialogWidths.md}
      labelledBy="advancement-title"
      moreBelowHint
      header={(
        <h2 id="advancement-title" data-title style={styles.title}>
          {t(`tournament:advancement.${titleKey}`, { match: advancementMatchName(game.match, t) })}
        </h2>
      )}
      footer={readOnly ? (
        <Button variant="secondary" size="lg" fullWidth onClick={onClose} style={styles.primaryHeight} data-testid="advancement-close">
          {t('tournament:advancement.close')}
        </Button>
      ) : (
        <DialogActions
          compact
          secondary={[{ label: t(`tournament:advancement.${game.decided ? 'cancel' : 'later'}`), onClick: onClose, 'data-testid': 'advancement-later' }]}
          primary={{
            label: t(`tournament:advancement.${flow.waiting ? 'waiting' : 'confirm'}`),
            onClick: flow.confirm, disabled: !flow.canConfirm, 'data-testid': 'advancement-confirm',
          }}
        />
      )}
    >
      <div style={styles.body} data-testid="advancement-dialog">
        {message !== undefined && (
          <InlineNotice tone="warn" data-testid="advancement-message">
            <span>{messageText(message)}</span>
            {message.kind === 'teamRemoved' && (
              <Link to={`/tournament/${tournament.id}/teams`} style={styles.link} data-testid="advancement-teams">
                {t('tournament:advancement.msg.teamsLink')}
              </Link>
            )}
          </InlineNotice>
        )}
        {flow.readOnly && message?.kind !== 'followUpStarted' && (
          <InlineNotice tone="info" icon={<Icons.Lock size={iconSizeValues.sm} />} data-testid="advancement-locked">
            <span>{startedText(flow.startedId)}</span>
          </InlineNotice>
        )}
        {flow.offline && !readOnly && (
          <InlineNotice tone="warn" icon={<Icons.WifiOff size={iconSizeValues.sm} />} data-testid="advancement-offline">
            <span>{t('tournament:advancement.msg.offline')}</span>
          </InlineNotice>
        )}
        {game.decided && <p style={styles.muted} data-testid="advancement-previous">{previousLine(tournament, game, t, i18n.language)}</p>}
        {!readOnly && (
          <>
            <p style={styles.question} id="advancement-question">
              {places ? t('tournament:advancement.questionPlaces', { place: game.place }) : t('tournament:advancement.questionAdvance')}
            </p>
            <div style={styles.column} role="group" aria-labelledby="advancement-question">
              {choices.map((option) => {
                const active = chosen(option.choice);
                return (
                  <Button
                    key={option.id} variant="secondary" size="lg" fullWidth aria-pressed={active}
                    onClick={() => { flow.setSelection(option.choice); }}
                    icon={active ? <Icons.Check size={iconSizeValues.sm} /> : undefined}
                    style={active ? styles.choiceActive : styles.choice}
                    data-testid={`advancement-choice-${option.id}`}
                  >
                    <span style={styles.choiceLabel}>{option.team ? <TeamName name={option.label} /> : option.label}</span>
                  </Button>
                );
              })}
            </div>
            {outcome !== null && <p role="status" style={styles.text} data-testid="advancement-outcome">{outcome}</p>}
            <label style={styles.column}>
              <span style={styles.fieldLabel}>{t('tournament:advancement.reason')}</span>
              <textarea
                ref={reasonRef} style={styles.field} rows={2} value={flow.reason}
                onChange={(event) => { flow.setReason(event.target.value); }} data-testid="advancement-reason"
              />
              <span style={styles.hint}>{t('tournament:advancement.reasonHint')}</span>
            </label>
          </>
        )}
      </div>
    </DialogSurface>
  );
}
