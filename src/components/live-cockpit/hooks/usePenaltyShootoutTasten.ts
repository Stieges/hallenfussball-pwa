/**
 * usePenaltyShootoutTasten – hängt die Tasten des offenen Strafstoß-Dialogs (`strafstossTaste`) ans Fenster (@SL-282 bis @SL-285).
 * Listener auf `window` in der Capture-Phase, solange der Dialog offen ist und die Tasten an sind (Schalter „Tastenkürzel“, Laptop, @SL-286).
 * Die Lage (Eingabefeld, fremder Knopf) wird beim Tastendruck gelesen. Löst eine Taste etwas aus, bleibt sie dem Browser verwehrt
 * (sonst klickt `Enter` auf dem fokussierten „Tor“ ein zweites Mal).
 */
import { useEffect, useRef } from 'react';
import { strafstossTaste, type StrafstossAktion, type StrafstossTastenLage } from '../model/strafstossTaste';
import { istEingabeFeld } from './useCockpitShortcuts';

export interface PenaltyShootoutTastenParams {
  aktiv: boolean;
  lage: Omit<StrafstossTastenLage, 'istEingabe' | 'fremderKnopf'>;
  onAktion: (aktion: StrafstossAktion) => void;
}

/** Knöpfe und Links, deren `Enter` ihnen selbst gehört; die Reihe „Tor“/„Daneben“ trägt `data-schusstaste` und zählt nicht dazu. */
const istFremderKnopf = (ziel: EventTarget | null): boolean =>
  ziel instanceof HTMLElement && ziel.closest('button, a, [role="button"]') !== null && ziel.closest('[data-schusstaste]') === null;

export function usePenaltyShootoutTasten(p: PenaltyShootoutTastenParams): void {
  const ref = useRef(p);
  ref.current = p;
  useEffect(() => {
    if (!p.aktiv) { return undefined; }
    const beiTaste = (e: KeyboardEvent): void => {
      // Die Leertaste gehört der Uhr, nicht dem Dialog: auf „Tor“/„Daneben“ löst sie keinen Schuss aus (@SL-285; Knopf-Klick kommt erst mit keyup)
      if (e.key === ' ' && e.target instanceof HTMLElement && e.target.closest('[data-schusstaste]') !== null) { e.preventDefault(); e.stopPropagation(); return; }
      if (e.type !== 'keydown') { return; }
      const { lage, onAktion } = ref.current;
      const ergebnis = strafstossTaste(
        { key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, shiftKey: e.shiftKey, repeat: e.repeat, isComposing: e.isComposing, type: 'keydown' },
        { ...lage, istEingabe: istEingabeFeld(e.target), fremderKnopf: istFremderKnopf(e.target) },
      );
      if (ergebnis.verhindern) { e.preventDefault(); e.stopPropagation(); }
      if (ergebnis.aktion !== null) { onAktion(ergebnis.aktion); }
    };
    window.addEventListener('keydown', beiTaste, true);
    window.addEventListener('keyup', beiTaste, true);
    return () => { window.removeEventListener('keydown', beiTaste, true); window.removeEventListener('keyup', beiTaste, true); };
  }, [p.aktiv]);
}
