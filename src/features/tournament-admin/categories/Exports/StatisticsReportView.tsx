/** Kapitelwahl des Statistik-Berichts (@DR-065, @DR-067, @DR-070, @DR-073). */
import { useId, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../../design-tokens';
import { Button } from '../../../../components/ui/Button';
import { CheckboxField } from '../../../../components/ui/molecules/CheckboxField';
import { InlineNotice } from '../../../../components/ui/molecules/InlineNotice';
import type { Tournament } from '../../../../types/tournament';
import { StatisticsActionBar } from './StatisticsActionBar';
import { useStatisticsReport } from './useStatisticsReport';

const listStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  border: 'none',
  margin: 0,
  padding: 0,
  minWidth: 0,
};

const hintStyle: CSSProperties = {
  margin: 0,
  color: cssVars.colors.textSecondary,
  fontSize: cssVars.fontSizes.sm,
  textAlign: 'center',
};

function BackButton({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation('admin');
  return (
    <div>
      <Button variant="secondary" size="sm" onClick={onBack} data-testid="statistik-zurueck">
        {t('exports.statistics.back')}
      </Button>
    </div>
  );
}

/** Direktadresse ohne das Recht (@BM-058): wer den Bericht erstellt, und der Weg zurück. */
export function StatisticsLeadOnly({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation('admin');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: cssVars.spacing.md }}>
      <InlineNotice tone="info" data-testid="statistik-nur-leitung">{t('exports.statistics.leadOnly')}</InlineNotice>
      <BackButton onBack={onBack} />
    </div>
  );
}

export function StatisticsReportView({ tournament, onBack }: { tournament: Tournament; onBack: () => void }) {
  const { t } = useTranslation('admin');
  const report = useStatisticsReport(tournament);
  const hintId = useId();
  const nothing = report.selection.length === 0;

  return (
    <div data-testid="statistik-bericht" style={{ display: 'flex', flexDirection: 'column', gap: cssVars.spacing.md }}>
      <BackButton onBack={onBack} />
      <fieldset style={listStyle}>
        <legend style={{ color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.sm, padding: 0 }}>
          {t('exports.statistics.chaptersLabel')}
        </legend>
        {report.chapters.map(chapter => (
          <CheckboxField
            key={chapter}
            data-testid={`statistik-kapitel-${chapter}`}
            checked={report.selection.includes(chapter)}
            onChange={checked => report.toggle(chapter, checked)}
            label={t(`exports.statistics.chapters.${chapter}`)}
            {...(chapter === 'placement' && !report.finished ? { hint: t('exports.statistics.placementAfterFinish') } : {})}
          />
        ))}
      </fieldset>
      <StatisticsActionBar>
        {report.message !== null && (
          <InlineNotice tone={report.message.tone} data-testid="statistik-meldung">{report.message.text}</InlineNotice>
        )}
        <Button
          fullWidth
          size="lg"
          data-primary
          data-testid="statistik-pdf-erstellen"
          disabled={nothing}
          busy={report.busy || report.waiting}
          style={{ minHeight: cssVars.touchTargets.primary }}
          {...(nothing ? { 'aria-describedby': hintId } : {})}
          onClick={() => { void report.create(); }}
        >
          {report.busy ? t('exports.creating') : t('exports.statistics.create')}
        </Button>
        {nothing && <p id={hintId} style={hintStyle} data-testid="statistik-hinweis-leer">{t('exports.statistics.chooseOne')}</p>}
      </StatisticsActionBar>
    </div>
  );
}
