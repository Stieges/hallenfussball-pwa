/**
 * KorrekturFolgenWarnung (@EK-015): Warnblock im Korrektur-Dialog (Spielplan und Cockpit, derselbe Dialog, @EK-063).
 * Je angepfiffenem oder gespieltem Folgespiel eine Zeile „Finale (Spiel 14): SG Mitte käme statt FC Nord“; darunter, dass diese
 * Spiele nicht automatisch geändert werden. Symbol, Titel und Text tragen die Warnung (nicht nur die Farbe); Speichern bleibt möglich.
 */
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Icons } from '../../../components/ui/Icons';
import { cssVars, iconSizeValues } from '../../../design-tokens';
import type { FolgenZeile } from '../hooks/scheduleCorrection';

const blockStyle: CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm, padding: cssVars.spacing.md,
  background: cssVars.colors.warningLight, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.warningBorder}`, borderRadius: cssVars.borderRadius.md,
};
const headStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: cssVars.spacing.sm, color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.md, fontWeight: cssVars.fontWeights.bold };
const listStyle: CSSProperties = { margin: 0, overflowWrap: 'anywhere', paddingLeft: cssVars.spacing.lg, color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.md };
const noteStyle: CSSProperties = { margin: 0, color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.md };

export function KorrekturFolgenWarnung({ folgen }: { folgen: FolgenZeile[] }) {
  const { t } = useTranslation('tournament');
  const laufen = folgen.some((folge) => folge.status === 'running');
  const gespielt = folgen.some((folge) => folge.status === 'finished');
  return (
    <div role="alert" style={blockStyle} data-testid="result-entry-folgen">
      <div style={headStyle}>
        <Icons.AlertTriangle size={iconSizeValues.md} aria-hidden="true" />
        <span>{t(`schedule.resultEntry.folgenTitle.${laufen && gespielt ? 'mixed' : laufen ? 'running' : 'finished'}`)}</span>
      </div>
      <ul style={listStyle}>
        {folgen.map((folge) => (
          <li key={folge.key} data-testid="result-entry-folgen-zeile">
            {t('schedule.resultEntry.folgenZeile', { spiel: folge.label, neu: folge.neu, bisher: folge.bisher, status: t(`schedule.resultEntry.folgenStatus.${folge.status}`) })}
          </li>
        ))}
      </ul>
      {laufen && <p style={noteStyle}>{t('schedule.resultEntry.folgenRunning')}</p>}
      {gespielt && <p style={noteStyle}>{t('schedule.resultEntry.folgenFinished')}</p>}
      <p style={noteStyle}>{t('schedule.resultEntry.folgenSaveAnyway')}</p>
    </div>
  );
}
