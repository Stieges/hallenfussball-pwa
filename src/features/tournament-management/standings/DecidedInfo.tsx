/**
 * Hinweis zu einem entschiedenen Gleichstand (Paket TB-B, TB-6b'; Mockup v3): das Ergebnis; Person und Zeit („Olli · 14:32“)
 * nur für die Turnierleitung, aus dem Verlauf (GA4 A-13b-C, @W2A-063, @W2A-071). Die Turnierleitung kann bis zum Abschluss der
 * Gruppe zurücknehmen – ohne Rückfrage, ein Tipp (Daniel G6); danach steht der Hinweis mit Schloss und Wort. Der Helfer sieht
 * nur das Ergebnis, keine Taste, keinen Schloss-Hinweis und nicht, wer wann entschieden hat (@W2A-071).
 */
import { useTranslation } from 'react-i18next';
import type { CSSProperties } from 'react';
import { cssVars, iconSizeValues } from '../../../design-tokens';
import { Button } from '../../../components/ui/Button';
import { InlineNotice } from '../../../components/ui/molecules/InlineNotice';
import type { DecidedTieBlock } from '../../../core/standings/tieViews';
import type { DecisionAuthor } from '../../../core/standings/decisionLog';
import { decidedTexts } from './decidedText';
import { timeText } from './tieFormat';

export interface DecidedInfoProps {
  block: DecidedTieBlock;
  /** Teamname je Team-ID. */
  nameOf: (teamId: string) => string;
  canDecide: boolean;
  /** Wer wann eingetragen hat (nur Turnierleitung, aus dem Verlauf); fehlt ohne Verlauf. */
  author?: DecisionAuthor;
  /** Gruppe abgeschlossen (echter Abschluss, GA4 A-13b-C): nicht mehr zurücknehmbar. */
  closed: boolean;
  busy: boolean;
  failed: string | null;
  onWithdraw: () => void;
  /** Zwischen Gruppen im Endstand (A5-2): zurücknehmbar bis zum Turnierabschluss. */
  acrossGroups?: boolean;
}

const title: CSSProperties = { fontWeight: cssVars.fontWeights.semibold, fontSize: cssVars.fontSizes.md };
const line: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.md, lineHeight: cssVars.lineHeights.bodyMd };

// Innenabstand klein: kein Wort im Wort auf 360 px (VISUAL-DESIGN § 2)
const withdrawButton: CSSProperties = { padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}` };

const LockSymbol = () => (
  <svg width={iconSizeValues.sm} height={iconSizeValues.sm} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);

export const DecidedInfo = ({ block, nameOf, canDecide, author, closed, busy, failed, onWithdraw, acrossGroups = false }: DecidedInfoProps) => {
  const { t, i18n } = useTranslation('tournament');
  const { decision } = block;
  const { heading, body } = decidedTexts(t, i18n.language, decision, block, nameOf, canDecide, acrossGroups);
  const withdrawLabel = decision.kind === 'shared' ? t('standingsTie.decided.withdrawShared') : decision.kind === 'shootout' ? t('standingsTie.decided.withdrawShootout') : t('standingsTie.decided.withdrawOrder');
  const showClosed = canDecide && closed;

  return (
    <InlineNotice
      tone="ok"
      icon={showClosed ? <LockSymbol /> : undefined}
      data-testid="tie-decided-info"
      footer={(canDecide && !closed) || failed !== null ? (
        <>
          {canDecide && !closed ? (
            <>
              <Button variant="secondary" size="md" fullWidth disabled={busy} onClick={onWithdraw} style={withdrawButton} data-testid="tie-accept-withdraw">
                {withdrawLabel}
              </Button>
              <p style={{ ...line, fontWeight: cssVars.fontWeights.semibold }}>{t(acrossGroups ? 'standingsTie.acrossGroups.withdrawUntil' : 'standingsTie.decided.withdrawUntil')}</p>
            </>
          ) : null}
          {failed !== null ? <p role="alert" style={{ ...line, fontWeight: cssVars.fontWeights.semibold }}>{failed}</p> : null}
        </>
      ) : undefined}
    >
      <span style={title}>{heading}</span>
      <p style={line}>{body}</p>
      {canDecide && author !== undefined ? (
        <p style={line} data-testid="tie-decided-by">
          {author.name !== undefined
            ? t('standingsTie.decided.by', { name: author.name, time: timeText(author.at, i18n.language) })
            : t('standingsTie.decided.byUnknown', { time: timeText(author.at, i18n.language) })}
        </p>
      ) : null}
      {showClosed ? <p style={line} data-testid="tie-closed-note">{t('standingsTie.decided.closed')}</p> : null}
    </InlineNotice>
  );
};
