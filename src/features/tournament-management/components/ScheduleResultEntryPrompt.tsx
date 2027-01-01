/**
 * ScheduleResultEntryPrompt (A-08f3e2): Rückfragen der Schnelleingabe im Spielplan.
 * - abgesetzt (@FU-093): „Spiel war abgesetzt – trotzdem Ergebnis eintragen?“ Ja/Nein.
 * - noch nicht angepfiffen (@SL-195): „Spiel 7 ist erst um 10:36 geplant. Ergebnis trotzdem eintragen?“ Ja/Nein.
 * - beendet (Grundpflicht @EK-004, @EK-037): Grund aus der Grundliste (`CorrectionReason`), ohne Vorauswahl;
 *   „Sonstiges“ nur mit Freitext; darunter der Vorschlag „Spielabbruch“,
 *   der den festen, nie übersetzten Text vor das Getippte setzt (@EK-042, @EK-072); ein zweites Antippen nimmt ihn zurück. Abbruch speichert nichts. Fixrunde 1 (I-3): Bausteine `Select`/`Input`
 *   (Schrift ≥ 16 px, sichtbare Beschriftung), Fläche `DialogSurface`.
 *   Hängen angepfiffene oder gespielte Folgespiele am Sieger, steht darüber der Warnblock (@EK-015, `KorrekturFolgenWarnung`).
 *   Feststehende Folgen für gebuchte Tore stehen darunter (`KorrekturTorHinweise`, hf-9ld9), nicht beim Spielabbruch.
 * - Gebuchte Tore (@EK-011, @EK-075): Auswahl nach dem Grund (`ScheduleRemovedGoalsPrompt`).
 * - K.-o.-Unentschieden (A-25a, @FU-094): Ergebnis des Strafstoßschießens (`ScheduleShootoutPrompt`).
 * - Spiel beenden (@FU-112, @FU-114, @FU-115): „Spiel 9 läuft noch – Uhr zeigt 2:00 Restzeit. Jetzt mit 3:1 beenden?“ bzw.
 *   „Spielzeit abgelaufen – …“, darüber der Hinweis „Feld 2 wird gerade von Tom gesteuert“ (`ScheduleEndPrompt`).
 */
import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/ui/Button';
import { ChipButton } from '../../../components/ui/atoms/ChipButton';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { DialogSurface } from '../../../components/ui/molecules/DialogSurface';
import { ABANDONMENT_NOTE, isAbandonmentReason } from '../../../core/match';
import { cssVars, dialogWidths } from '../../../design-tokens';
import { CORRECTION_REASONS, type CorrectionReason } from '../../../types/userProfile';
import type { ResultEntryPrompt } from '../hooks/useScheduleResultEntry';
import { ScheduleShootoutPrompt } from './ScheduleShootoutPrompt';
import { ScheduleEndPrompt } from './ScheduleEndPrompt';
import { KorrekturFolgenWarnung } from './KorrekturFolgenWarnung';
import { KorrekturTorHinweise } from './KorrekturTorHinweise';
import { ScheduleRemovedGoalsPrompt } from './ScheduleRemovedGoalsPrompt';

export interface ScheduleResultEntryPromptProps {
  prompt: ResultEntryPrompt | null;
  answerPrompt: (answer: string | null) => void;
}

const REASONS = Object.keys(CORRECTION_REASONS) as CorrectionReason[];

const bodyStyle: CSSProperties = { padding: cssVars.spacing.lg, display: 'flex', flexDirection: 'column', gap: cssVars.spacing.md };
const titleStyle: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.lg, fontWeight: cssVars.fontWeights.bold, color: cssVars.colors.textPrimary };
const textStyle: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.lg, color: cssVars.colors.textPrimary };
const errorStyle: CSSProperties = { margin: 0, color: cssVars.colors.error, fontSize: cssVars.fontSizes.md };
// Freitext mit Vorschlag direkt darunter; der Vorschlag ist keine Aktion des Dialogs (Chip statt Taste).
const noteStyle: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: cssVars.spacing.sm };
const footerStyle: CSSProperties = { display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: cssVars.spacing.md };

function ReasonPrompt({ prompt, answerPrompt }: { prompt: Extract<ResultEntryPrompt, { kind: 'reason' }>; answerPrompt: (answer: string | null) => void }) {
  const { t } = useTranslation('tournament');
  const [reason, setReason] = useState<CorrectionReason | ''>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [stattdessen, setStattdessen] = useState<string[]>([]);

  const confirm = () => {
    if (reason === '') {
      setError(t('schedule.resultEntry.reasonRequired'));
      return;
    }
    if (reason === 'other' && note.trim() === '') {
      setError(t('schedule.resultEntry.noteRequired'));
      return;
    }
    prompt.onStattdessen?.(stattdessen);
    answerPrompt(reason === 'other' ? `other: ${note.trim()}` : reason);
  };
  const abandoned = isAbandonmentReason(`other: ${note}`);
  // Getippter Text bleibt: der feste Text kommt davor, ein zweites Antippen nimmt ihn (samt Komma) wieder weg. Keine Längengrenze.
  const suggestAbandonment = () => {
    if (abandoned) {
      setNote(note.trim().slice(ABANDONMENT_NOTE.length).replace(/^\s*[,:]?\s*/, ''));
    } else {
      setNote(note.trim() === '' ? ABANDONMENT_NOTE : `${ABANDONMENT_NOTE}, ${note.trim()}`);
    }
    setError(null);
  };
  const stand = (ergebnis: string, strafstoss: string | undefined) => (strafstoss === undefined ? ergebnis : `${ergebnis} (${strafstoss} ${t('matchResult.penaltyShort')})`);
  const options = [
    { value: '', label: t('schedule.resultEntry.reasonPlaceholder') },
    ...REASONS.map((key) => ({ value: key, label: t(`schedule.resultEntry.reasons.${key}`) })),
  ];

  return (
    <DialogSurface isOpen onClose={() => answerPrompt(null)} maxWidth={dialogWidths.md} accent={cssVars.colors.warning} labelledBy="result-entry-reason-title">
      <div style={bodyStyle} data-testid="result-entry-reason-dialog">
        <h2 id="result-entry-reason-title" style={titleStyle}>{t('schedule.resultEntry.reasonTitle', { number: prompt.matchNumber })}</h2>
        <p style={textStyle}>{t('schedule.resultEntry.beforeAfter', { before: stand(prompt.before, prompt.beforeShootout), after: stand(prompt.after, prompt.afterShootout) })}</p>
        {prompt.folgen !== undefined && <KorrekturFolgenWarnung folgen={prompt.folgen} />}
        {prompt.tore !== undefined && !(reason === 'other' && abandoned) && (
          <KorrekturTorHinweise
            tore={prompt.tore} stattdessen={stattdessen}
            onToggle={(teamId) => setStattdessen((bisher) => (bisher.includes(teamId) ? bisher.filter((id) => id !== teamId) : [...bisher, teamId]))}
          />
        )}
        <Select
          label={t('schedule.resultEntry.reasonLabel')}
          value={reason}
          options={options}
          onChange={(value) => { setReason(value as CorrectionReason | ''); setError(null); }}
          error={error !== null && reason === ''}
          data-testid="result-entry-reason"
        />
        {reason === 'other' && (
          <div style={noteStyle}>
            <Input
              label={t('schedule.resultEntry.noteLabel')}
              value={note}
              onChange={(value) => { setNote(value); setError(null); }}
              error={error !== null}
              data-testid="result-entry-note"
            />
            <ChipButton selected={abandoned} onClick={suggestAbandonment} radius="full" size="minimum" fontSize="sm" data-testid="result-entry-abandoned">
              {t('schedule.resultEntry.abandonedButton')}
            </ChipButton>
          </div>
        )}
        {error && <p role="alert" data-testid="result-entry-reason-error" style={errorStyle}>{error}</p>}
        <div style={reason === 'other' ? { ...footerStyle, marginTop: cssVars.spacing.lg } : footerStyle}>
          <Button variant="secondary" onClick={() => answerPrompt(null)} data-testid="result-entry-cancel">{t('schedule.resultEntry.cancel')}</Button>
          <Button variant="primary" onClick={confirm} data-testid="result-entry-save">{t('schedule.resultEntry.save')}</Button>
        </div>
      </div>
    </DialogSurface>
  );
}

export function ScheduleResultEntryPrompt({ prompt, answerPrompt }: ScheduleResultEntryPromptProps) {
  const { t } = useTranslation('tournament');
  if (!prompt) {
    return null;
  }
  if (prompt.kind === 'reason') {
    return <ReasonPrompt key={`${prompt.matchNumber}-${prompt.after}-${prompt.afterShootout ?? ''}`} prompt={prompt} answerPrompt={answerPrompt} />;
  }
  if (prompt.kind === 'goals') {
    return <ScheduleRemovedGoalsPrompt key={`${prompt.matchNumber}-${prompt.after}`} prompt={prompt} answerPrompt={answerPrompt} />;
  }
  if (prompt.kind === 'end') {
    return <ScheduleEndPrompt prompt={prompt} answerPrompt={answerPrompt} />;
  }
  if (prompt.kind === 'shootout') {
    return <ScheduleShootoutPrompt key={`${prompt.matchNumber}-${prompt.score}`} prompt={prompt} answerPrompt={answerPrompt} />;
  }
  if (prompt.kind === 'future') {
    return (
      <ConfirmDialog
        variant="warning"
        title={t('schedule.resultEntry.futureTitle', { number: prompt.matchNumber })}
        message={t('schedule.resultEntry.futureQuestion', { number: prompt.matchNumber, time: prompt.time })}
        confirmText={t('schedule.resultEntry.yes')}
        cancelText={t('schedule.resultEntry.no')}
        onConfirm={() => answerPrompt('yes')}
        onCancel={() => answerPrompt(null)}
      />
    );
  }
  return (
    <ConfirmDialog
      variant="warning"
      title={t('schedule.resultEntry.skippedTitle', { number: prompt.matchNumber })}
      message={t('schedule.resultEntry.skippedQuestion')}
      confirmText={t('schedule.resultEntry.yes')}
      cancelText={t('schedule.resultEntry.no')}
      onConfirm={() => answerPrompt('yes')}
      onCancel={() => answerPrompt(null)}
    />
  );
}
