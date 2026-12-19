import type { ReactElement } from 'react';
import type { PhaseShootout } from '../../../core/match/client/phaseView';
import type { LiveCockpitProps, LiveMatch } from '../types';
import { StrafstossFlaeche } from './StrafstossFlaeche';

/** Die Fläche für das Cockpit, wenn der Aufrufer den Erfassungsweg liefert (`onRecordPenaltyShot`), sonst `undefined` (Spalten wie bisher). */
export function strafstossFlaecheFuer({ props, match, shootout, kannSteuern, onUndo, tasten }: {
  props: Pick<LiveCockpitProps, 'onRecordPenaltyShot' | 'onRecordPenaltyResult'>;
  match: LiveMatch;
  shootout: PhaseShootout | null;
  kannSteuern: boolean;
  onUndo?: () => void;
  /** Tasten im Strafstoß-Dialog (@SL-281 bis @SL-286): Schalter „Tastenkürzel“ an, Laptop, Steuerrecht. */
  tasten?: boolean;
}): ReactElement | undefined {
  if (!props.onRecordPenaltyShot) { return undefined; }
  return (
    <StrafstossFlaeche
      match={match} shootout={shootout} kannSteuern={kannSteuern} onUndoShot={onUndo} tasten={tasten}
      onShot={(team, scored, schuetze) => props.onRecordPenaltyShot?.(match.id, team, scored, schuetze)}
      onFinish={(heim, gast) => { props.onRecordPenaltyResult?.(match.id, heim, gast); }}
    />
  );
}
