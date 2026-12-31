/**
 * Turnierlogo und zweite Grafik im Assistenten, Schritt 1 „Stammdaten“ (@W3-030, @W3-040, @DR-040, @DR-041, @DR-056, PDF-Paket T5).
 *
 * Die Grafiken liegen nur auf diesem Gerät (`useTournamentGraphics`, getrennt vom Turnier) unter der ID des Entwurfs; sie
 * erscheinen hier und in den Ausdrucken, die dieses Gerät erzeugt. Eine Datei wird beim Hochladen geprüft und aufbereitet
 * (`prepareTournamentGraphic`); eine abgelehnte Datei lässt Logo, Tupfer und gespeicherten Stand unverändert. Der Tupfer
 * zeigt die Akzentfarbe aus dem Logo links, sonst das Grün der App; er ist nur Anzeige. Die zweite Grafik ändert ihn nie.
 */
import { useState, type CSSProperties, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { GraphicUploadField } from '../../../components/ui/molecules/GraphicUploadField';
import { ColorDot } from '../../../components/ui/atoms/ColorDot';
import { cssVars } from '../../../design-tokens';
import { printAccent } from '../../../design-tokens/print';
import { printHeader } from '../../../design-tokens/print-header';
import { requestPersistentStorage } from '../../../core/storage/requestPersistentStorage';
import type { StoredGraphic } from '../../../core/storage/tournamentGraphicsStore';
import { useTournamentGraphics, type GraphicsChange } from '../../../hooks/useTournamentGraphics';
import { accentNameKey } from '../../../lib/color/accentName';
import { isLowRes, type RejectReason } from '../../../lib/images/graphicRules';
import { prepareTournamentGraphic } from '../../../lib/images/prepareTournamentGraphic';

type Slot = 'left' | 'right';
type Problem = RejectReason | 'multiple' | 'none' | 'save' | 'load';
type Problems = Partial<Record<Slot, Problem>>;

const BYTES_PER_MB = 1024 * 1024;
const accentRowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: cssVars.spacing.md, marginTop: cssVars.spacing.md };
const accentTextStyle: CSSProperties = { minWidth: 0, fontSize: cssVars.fontSizes.md, color: cssVars.colors.textPrimary };
const accentNameStyle: CSSProperties = { display: 'block', fontSize: cssVars.fontSizes.md, color: cssVars.colors.textSecondary };

export interface TournamentGraphicsFieldsProps {
  /** ID des Entwurfs; ohne sie lässt sich nichts speichern. */
  tournamentId: string | undefined;
}

export function TournamentGraphicsFields({ tournamentId }: TournamentGraphicsFieldsProps): ReactElement {
  const { t } = useTranslation('wizard');
  const { graphics, loading, error: storeError, update } = useTournamentGraphics(tournamentId);
  const [problems, setProblems] = useState<Problems>({});
  const [pending, setPending] = useState(0); // laufende und wartende Änderungen
  const busy = pending > 0 || loading;
  const addProblem = (slot: Slot, kind: Problem): void => setProblems((before) => ({ ...before, [slot]: kind }));

  /**
   * Eine Änderung am gespeicherten Stand (`useTournamentGraphics.update`): nacheinander, auch während das erste Lesen noch
   * läuft, damit keine vorhandene Grafik still überschrieben wird. Lässt sich der Stand nicht lesen, wird nichts gespeichert
   * und der Ladefehler steht am Feld (@DR-024).
   */
  const apply = async (slot: Slot, change: GraphicsChange): Promise<void> => {
    setProblems({});
    setPending((count) => count + 1);
    try {
      let firstGraphic = false;
      const outcome = await update(async (stored) => {
        const next = await change(stored);
        firstGraphic = stored.left === undefined && stored.right === undefined && (next?.left !== undefined || next?.right !== undefined);
        return next;
      });
      if (outcome === 'load' || outcome === 'save') { addProblem(slot, outcome); }
      if (outcome === 'saved' && firstGraphic) { void requestPersistentStorage(); } // R8: ohne Garantie
    } finally {
      setPending((count) => count - 1);
    }
  };

  const handleSelect = (slot: Slot, file: File): Promise<void> => apply(slot, async (base) => {
    const result = await prepareTournamentGraphic(file, { computeAccent: slot === 'left' }); // der Akzent kommt nur vom Logo links
    if (!result.ok) { addProblem(slot, result.reason); return null; }
    return slot === 'left'
      ? { right: base.right, left: result.graphic, ...(result.accent === undefined ? {} : { accent: result.accent }) }
      : { ...base, right: result.graphic };
  });

  const handleRemove = (slot: Slot): Promise<void> => apply(slot, (base) => Promise.resolve(
    slot === 'left' ? { right: base.right } : { left: base.left, ...(base.accent === undefined ? {} : { accent: base.accent }) },
  ));

  const ownKey = (slot: Slot): 'logo' | 'second' => (slot === 'left' ? 'logo' : 'second');
  const warning = (slot: Slot, graphic: StoredGraphic | undefined): string | undefined => (graphic !== undefined && isLowRes(graphic.originalHeightPx)
    ? t(`step3.graphics.${ownKey(slot)}.lowRes`, { height: graphic.originalHeightPx, min: printHeader.logoWarnBelowHeightPx })
    : undefined);
  const errorText = (slot: Slot, graphic: StoredGraphic | undefined): string | undefined => {
    const problem = problems[slot];
    if (problem === undefined) {
      const none = problems.left === undefined && problems.right === undefined;
      return none && slot === 'left' && storeError !== null ? t('step3.graphics.loadFailed') : undefined;
    }
    if (problem === 'load') { return t('step3.graphics.loadFailed'); }
    if (problem === 'save') { return t(`step3.graphics.${ownKey(slot)}.saveFailed`); }
    const keeps = graphic === undefined ? '' : ` ${t(`step3.graphics.${ownKey(slot)}.keeps`)}`;
    return `${t(`step3.graphics.error.${problem}`, { maxMb: printHeader.logoMaxBytes / BYTES_PER_MB, maxSide: printHeader.logoMaxSidePx })}${keeps}`;
  };

  const accent = graphics.left !== undefined && graphics.accent !== undefined ? graphics.accent : printAccent.fallback;
  const accentName = graphics.left !== undefined && graphics.accent !== undefined
    ? t(`step3.graphics.accent.names.${accentNameKey(graphics.accent)}`)
    : t('step3.graphics.accent.appGreen');
  const common = { formatHint: t('step3.graphics.format', { maxMb: printHeader.logoMaxBytes / BYTES_PER_MB }), dropHint: t('step3.graphics.drop'), busy, dropBusy: false } as const; // Ablegen geht auch dann: Änderungen reihen sich ein
  // Hineinziehen (@DR-056): mehr als eine Datei oder keine Datei – die hinterlegte Grafik bleibt, der Grund steht am Feld
  const handleDropRejected = (slot: Slot, kind: 'multiple' | 'none'): void => { setProblems({ [slot]: kind }); };

  return (
    <>
      <GraphicUploadField
        {...common}
        testIdPrefix="turnierlogo"
        label={t('step3.graphics.logo.label')}
        optionalHint={t('step3.graphics.logo.optional')}
        src={graphics.left?.dataUrl}
        previewAlt={t('step3.graphics.logo.previewAlt')}
        uploadLabel={t('step3.graphics.logo.upload')}
        changeLabel={t('step3.graphics.logo.change')}
        removeLabel={t('step3.graphics.logo.remove')}
        warning={warning('left', graphics.left)}
        error={errorText('left', graphics.left)}
        deviceHint={t('step3.graphics.logo.device')}
        onSelect={(file) => void handleSelect('left', file)}
        onDropRejected={(kind) => handleDropRejected('left', kind)}
        onRemove={() => void handleRemove('left')}
      >
        <div style={accentRowStyle}>
          <ColorDot color={accent} label={`${t('step3.graphics.accent.label')}: ${accentName}`} testId="akzent-tupfer" />
          <span style={accentTextStyle}>
            {t('step3.graphics.accent.label')}
            <small style={accentNameStyle} data-testid="akzent-name">{accentName}</small>
          </span>
        </div>
      </GraphicUploadField>
      <GraphicUploadField
        {...common}
        testIdPrefix="zweite-grafik"
        label={t('step3.graphics.second.label')}
        optionalHint={t('step3.graphics.second.optional')}
        src={graphics.right?.dataUrl}
        previewAlt={t('step3.graphics.second.previewAlt')}
        uploadLabel={t('step3.graphics.second.upload')}
        changeLabel={t('step3.graphics.second.change')}
        removeLabel={t('step3.graphics.second.remove')}
        warning={warning('right', graphics.right)}
        error={errorText('right', graphics.right)}
        onSelect={(file) => void handleSelect('right', file)}
        onDropRejected={(kind) => handleDropRejected('right', kind)}
        onRemove={() => void handleRemove('right')}
      />
    </>
  );
}
