/**
 * Dialog „Gleichstand entscheiden“ (Paket TB-B, TB-6c; Mockup v3, Daniel G1, G2, G6; @ET-055, @W2A-044, @W2A-060 bis
 * @W2A-064, @W2A-067). Aus der Tabelle (Modus „table“) speichert der Dialog über `StandingDecisionService`; aus „Gruppe
 * abschließen“ (GA4 A-13c, Modus „withClose“) gibt er den geprüften Entwurf zurück. Zwei Teams: Ergebnis des
 * Strafstoßschießens, drei und mehr: Reihenfolge mit Grund. Ist der Platz nicht auszuspielen, steht daneben „Ergebnis so
 * akzeptieren“ – ein Tipp, ohne Grund, ohne Rückfrage. Bei „schon entschieden“ nennt der Dialog die Person aus dem Verlauf (GA4 A-13b-C, @W2A-060).
 */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { CSSProperties } from 'react';
import { cssVars, dialogWidths, iconSizeValues } from '../../../design-tokens';
import { Icons } from '../../../components/ui/Icons';
import { Button } from '../../../components/ui/Button';
import { DialogActions } from '../../../components/ui/molecules/DialogActions';
import { DialogSurface } from '../../../components/ui/molecules/DialogSurface';
import { InlineNotice } from '../../../components/ui/molecules/InlineNotice';
import type { Tournament } from '../../../types/tournament';
import type { DecisionDraft } from '../../../core/standings/decisions';
import { groupTieView, type OpenTieBlock } from '../../../core/standings/tieViews';
import { crossGroupTie } from '../../../core/standings/finalStandings';
import { listText } from './tieFormat';
import { decidedTexts } from './decidedText';
import { ChoiceStep, OrderStep, ShootoutStep } from './TieDialogSteps';
import { stepText } from './tieStyles';
import { useStandingTie } from './standingTieContext';
import { useTieDraft, type TieDialogMode } from './useTieDraft';
import { OfflineQueuedNotice } from '../group-completion/OfflineQueuedNotice';

export interface TieDecisionDialogProps {
  tournament: Tournament;
  block: OpenTieBlock;
  onClose: () => void;
  mode?: TieDialogMode;
  /** Modus „withClose“: bekommt den geprüften Entwurf statt eines Speicherns. */
  onDraft?: (draft: DecisionDraft) => void;
  /**
   * Modus „withClose“ (GA4 A-13c): Name der Gruppe (`undefined` bei Jeder gegen jeden) und ob sie schon einmal abgeschlossen war.
   * Der Dialog endet dann einmal mit „Danach ist die Gruppe abgeschlossen.“ (Daniel 23.10.), die Haupttaste heißt „Gruppe
   * abschließen“ (bzw. „Erneut abschließen“) und die Tasten stehen untereinander, Haupttaste zuletzt (VISUAL-DESIGN § 6, Daniel 22.10.).
   */
  closeFlow?: { name: string | undefined; again: boolean };
  /** Freiwillige Entscheidung um Platz 1 zwischen Gruppen (A5-2): Wortlaut zum Endstand statt zur Tabelle. */
  acrossGroups?: boolean;
}

const bodyStack: CSSProperties = { display: 'grid', gap: cssVars.spacing.md, padding: `0 ${cssVars.spacing.md} ${cssVars.spacing.md}` };

export const TieDecisionDialog = ({ tournament, block, onClose, mode = 'table', onDraft, closeFlow, acrossGroups = false }: TieDecisionDialogProps) => {
  const { t, i18n } = useTranslation('tournament');
  const tie = useStandingTie();
  const draft = useTieDraft({ tournament, block, mode, onDraft, onClose });
  const nameOf = (teamId: string): string => tournament.teams.find((team) => team.id === teamId)?.name ?? '';
  const { step } = draft;
  const titleKey = step === 'order' ? 'titleOrder' : step === 'shootout' ? 'titleShootout' : 'titleChoice';
  const seenTitle = draft.seenBy === undefined ? t('standingsTie.dialog.seen.title') : t('standingsTie.dialog.seen.titleBy', { name: draft.seenBy });
  const title = step === 'seen' ? seenTitle : t(`standingsTie.dialog.${titleKey}`, { place: block.place });

  const effect = useMemo(() => {
    if (draft.shootoutDraft === null) {
      return null;
    }
    const list = draft.shootoutDraft.order.map((teamId, i) => `${String(block.place + i)}. ${nameOf(teamId)}`).join(', ');
    return t(acrossGroups ? 'standingsTie.acrossGroups.effect' : 'standingsTie.dialog.effect', { list });
    // nameOf liest nur `tournament.teams`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.shootoutDraft, block.place, tournament.teams, t, acrossGroups]);

  const goRules = (): void => {
    onClose();
    tie?.openRules();
  };

  const current = useMemo(() => {
    if (acrossGroups) {
      const decision = crossGroupTie(tournament)?.decision;
      return decision === undefined ? undefined : { groupId: block.groupId, decision, place: block.place, size: block.size };
    }
    const view = groupTieView(tournament, block.groupId);
    return view.decided.find((d) => block.teamIds.every((id) => d.decision.teamIds.includes(id)));
  }, [tournament, block, acrossGroups]);

  const header = (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: cssVars.spacing.sm, padding: `${cssVars.spacing.md} ${cssVars.spacing.sm} ${cssVars.spacing.sm} ${cssVars.spacing.md}` }}>
      <h2 id="tie-dialog-title" style={{ margin: 0, fontSize: cssVars.fontSizes.xl, lineHeight: cssVars.lineHeights.title }}>{title}</h2>
      <button
        type="button"
        onClick={onClose}
        disabled={draft.busy}
        aria-label={t('standingsTie.dialog.close')}
        data-testid="tie-dialog-close"
        style={{ width: cssVars.touchTargets.minimum, height: cssVars.touchTargets.minimum, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 0, color: cssVars.colors.textPrimary, cursor: 'pointer', flex: 'none' }}
      >
        <Icons.X size={iconSizeValues.sm} />
      </button>
    </div>
  );

  const cancel = { label: t(block.mayShare && step !== 'choice' && step !== 'seen' ? 'standingsTie.dialog.back' : 'standingsTie.dialog.cancel'), onClick: block.mayShare && step !== 'choice' && step !== 'seen' ? () => draft.setStep('choice') : onClose, disabled: draft.busy, 'data-testid': 'tie-dialog-cancel' };
  const closing = mode === 'withClose' && closeFlow !== undefined;
  const stackedFooter = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm }} data-dialog-actions>
      <Button variant="secondary" size="lg" fullWidth style={{ minHeight: cssVars.touchTargets.primary }} disabled={draft.busy} onClick={cancel.onClick} data-testid="tie-dialog-cancel">{cancel.label}</Button>
      <Button variant="primary" size="lg" fullWidth style={{ minHeight: cssVars.touchTargets.primary }} disabled={draft.busy || !draft.canSave} onClick={() => { void draft.submit(step === 'order' ? 'order' : 'shootout'); }} data-primary data-testid="group-close-confirm">
        {t(closeFlow?.again === true ? 'groupCompletion.dialog.confirmAgain' : 'groupCompletion.dialog.confirm')}
      </Button>
    </div>
  );
  const footer = step === 'choice' ? (
    <Button variant="secondary" size="lg" fullWidth style={{ minHeight: cssVars.touchTargets.primary }} disabled={draft.busy} onClick={onClose} data-testid="tie-dialog-cancel">{t('standingsTie.dialog.cancel')}</Button>
  ) : step === 'seen' ? (
    <DialogActions primary={{ label: t('standingsTie.dialog.understood'), onClick: onClose, 'data-testid': 'tie-dialog-understood' }} />
  ) : closing ? stackedFooter : (
    <DialogActions
      secondary={[cancel]}
      primary={{ label: t('standingsTie.dialog.save'), onClick: () => { void draft.submit(step === 'order' ? 'order' : 'shootout'); }, disabled: draft.busy || draft.needsNet || !draft.canSave, loading: draft.busy, 'data-testid': 'tie-decision-save' }}
    />
  );

  // Zwischen Gruppen (A5-2) nennen drei Meldungen den Endstand statt der Tabelle bzw. „Gruppe abschließen“.
  const acrossError = !acrossGroups ? null
    : draft.error === 'BLOCK_CHANGED' ? t('standingsTie.acrossGroups.errors.BLOCK_CHANGED')
      : draft.error === 'OFFLINE' ? t('standingsTie.acrossGroups.errors.OFFLINE')
        : draft.error === 'ALREADY_DECIDED' ? t('standingsTie.acrossGroups.errors.ALREADY_DECIDED') : null;
  const errorText = draft.error === null ? null : acrossError ?? t(`standingsTie.dialog.errors.${draft.error}`);
  const context = acrossGroups ? t('standingsTie.acrossGroups.teamsShare', { names: listText(block.teamIds.map(nameOf), i18n.language) }) : undefined;

  // Kein stiller Fehler: solange gespeichert wird, schließen weder Esc, Zurück, Abdunkelung noch Tasten den Dialog –
  // sonst ginge eine Ablehnung des Servers (etwa STALE) ungesehen verloren (Cloud-E2E N6d, @ET-055). Bewusst nicht über
  // `dismissible`: ein Umschalten legte den Verlaufseintrag des Dialogs neu an (Zurück-Navigation mitten im Speichern).
  const dismiss = (): void => {
    if (!draft.busy) {
      onClose();
    }
  };
  return (
    <DialogSurface isOpen onClose={dismiss} labelledBy="tie-dialog-title" header={header} footer={footer} testId="tie-decision-dialog" maxWidth={dialogWidths.md}>
      <div style={bodyStack}>
        {step === 'choice' ? (
          <ChoiceStep
            block={block}
            nameOf={nameOf}
            busy={draft.busy}
            needsNet={draft.needsNet}
            onPick={() => draft.setStep(block.size === 2 ? 'shootout' : 'order')}
            onAccept={() => { void draft.submit('shared'); }}
          />
        ) : null}
        {step === 'shootout' ? (
          <ShootoutStep block={block} nameOf={nameOf} scores={draft.scores} onScore={draft.setScore} fieldError={draft.shootoutFieldError} effect={effect} onRules={goRules} context={context} info={acrossGroups ? t('standingsTie.acrossGroups.shootoutInfo') : undefined} />
        ) : null}
        {step === 'order' ? (
          <OrderStep block={block} nameOf={nameOf} order={draft.order} onMove={draft.move} reason={draft.reason} onReason={draft.setReason} onRules={goRules} reasonTestId={closing ? 'group-close-reason' : 'tie-reason'} context={context} reasonLabel={acrossGroups ? t('standingsTie.acrossGroups.reasonLabel') : undefined} reasonHint={acrossGroups ? t('standingsTie.acrossGroups.reasonHint') : undefined} />
        ) : null}
        {step === 'seen' ? (
          <>
            <InlineNotice tone="warn" data-testid="tie-seen">
              <span style={{ fontWeight: cssVars.fontWeights.semibold, fontSize: cssVars.fontSizes.md }}>{seenTitle}</span>
              <p style={stepText}>{t('standingsTie.dialog.seen.body')}</p>
            </InlineNotice>
            {current !== undefined ? (
              <InlineNotice tone="info" data-testid="tie-seen-current">
                <span>{t('standingsTie.dialog.seen.current', { what: decidedTexts(t, i18n.language, current.decision, current, nameOf, true, acrossGroups).heading })}</span>
              </InlineNotice>
            ) : null}
            <p style={stepText}>{t(acrossGroups ? 'standingsTie.acrossGroups.notSaved' : 'standingsTie.dialog.seen.notSaved')}</p>
          </>
        ) : null}
        {draft.needsNet && step !== 'seen' ? (
          <p style={{ ...stepText, fontWeight: cssVars.fontWeights.semibold }} data-testid="tie-offline-hint">{t(acrossGroups ? 'standingsTie.acrossGroups.errors.OFFLINE' : 'standingsTie.dialog.errors.OFFLINE')}</p>
        ) : null}
        {closing && step !== 'seen' ? <p style={stepText} data-testid="tie-then-closed">{t('standingsTie.dialog.thenClosed')}</p> : null}
        {closing && step !== 'seen' && tie !== null && !tie.online ? <OfflineQueuedNotice data-testid="tie-offline-queued" /> : null}
        {errorText !== null ? <InlineNotice tone="error" data-testid="tie-error"><span>{errorText}</span></InlineNotice> : null}
      </div>
    </DialogSurface>
  );
};
