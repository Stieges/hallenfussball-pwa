/**
 * useStrafstossOeffnenTaste – die Öffnen-Taste öffnet den zugeklappten Strafstoß-Dialog, wenn das Strafstoßschießen ansteht (@SL-281).
 * Dieselbe Lage wie bei den übrigen Kürzel (`lageVon`): in Eingabefeldern und bei offenem Dialog wirkt nichts.
 */
import { useEffect, useRef } from 'react';
import { oeffnenTaste } from '../model/strafstossTaste';
import { lageVon } from './useCockpitShortcuts';

export function useStrafstossOeffnenTaste(aktiv: boolean, onOeffnen: () => void): void {
  const ref = useRef(onOeffnen);
  ref.current = onOeffnen;
  useEffect(() => {
    if (!aktiv) { return undefined; }
    const beiTaste = (e: KeyboardEvent): void => {
      const lage = lageVon(e.target);
      const oeffnen = oeffnenTaste(
        { key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, shiftKey: e.shiftKey, repeat: e.repeat, isComposing: e.isComposing, type: 'keydown' },
        { istEingabe: lage.istEingabe, dialogOffen: lage.dialogOffen },
      );
      if (!oeffnen) { return; }
      e.preventDefault();
      e.stopPropagation();
      ref.current();
    };
    window.addEventListener('keydown', beiTaste, true);
    return () => { window.removeEventListener('keydown', beiTaste, true); };
  }, [aktiv]);
}
