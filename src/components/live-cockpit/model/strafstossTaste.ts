/**
 * strafstossTaste – welche Aktion eine Taste im OFFENEN Strafstoß-Dialog auslöst (@SL-282 bis @SL-285; baut auf @SL-153, @SL-142, @SL-144 auf).
 *
 * Rein, ohne React. Belegung: `T` oder `Enter` = Treffer, `D` = Fehlschuss, danach die Nummer tippen und `Enter` (ein leeres `Enter` = ohne Nummer),
 * Strg/Cmd+Z = letzten Schuss korrigieren. Esc schließt der Dialog selbst (Fokusfalle), außer bei wartender Nummer: dann gilt der Schuss ohne Nummer (@SL-287); die Öffnen-Taste zum Öffnen des zugeklappten Dialogs: `oeffnenTaste` (unten).
 * Alle anderen Cockpit-Kürzel (1, 2, F, J, Leertaste) bleiben unberührt: bei offenem Dialog sperrt `tasteZuAktion` sie ohnehin (@SL-285).
 * In Eingabefeldern gilt nur `Enter` (übernimmt den wartenden Schuss); Strg+Z bleibt dort das Rückgängig des Browsers (@SL-144).
 * Auf einem anderen Knopf (z. B. „Abbrechen“) gehört `Enter` dem Knopf. Steht der Sieger fest oder ist ein Schuss unterwegs, entsteht kein weiterer Schuss.
 */
import type { TastenEreignis, TastenErgebnis } from './shortcutKey';

/** Die Taste, die den zugeklappten Strafstoß-Dialog öffnet (@SL-281): eine Stelle für Code, Übersicht, Hinweis-Chip und Tests. */
export const OEFFNEN_TASTE = 'E';

export type StrafstossAktion = 'tor' | 'daneben' | 'uebernehmen' | 'ohneNummer' | 'rueckgaengig';

export interface StrafstossTastenLage {
  /** Ziel ist `input`, `textarea`, `select` oder `contenteditable`. */
  istEingabe: boolean;
  /** Ziel ist ein Knopf oder Link, der nicht zu „Tor“/„Daneben“ gehört: `Enter` löst ihn selbst aus. */
  fremderKnopf: boolean;
  /** `T`/`D` ist gedrückt, die Nummer steht noch aus (`Enter` übernimmt den Schuss). */
  wartetNummer: boolean;
  /** Der Sieger steht fest: kein weiterer Schuss. */
  entschieden: boolean;
  /** Ein Schuss ist unterwegs (kein Doppeltipp). */
  busy: boolean;
  /** Es gibt einen Schuss zum Zurücknehmen. */
  kannKorrigieren: boolean;
}

export interface StrafstossErgebnis extends Omit<TastenErgebnis, 'aktion'> { aktion: StrafstossAktion | null }

const NICHTS: StrafstossErgebnis = { aktion: null, verhindern: false };
const NUR_VERHINDERN: StrafstossErgebnis = { aktion: null, verhindern: true };

export function strafstossTaste(e: TastenEreignis, lage: StrafstossTastenLage): StrafstossErgebnis {
  if (e.isComposing || e.type !== 'keydown') { return NICHTS; }
  const taste = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.ctrlKey || e.metaKey) {
    if (taste !== 'z' || e.shiftKey || e.altKey || lage.istEingabe || !lage.kannKorrigieren) { return NICHTS; }
    return e.repeat || lage.busy ? NUR_VERHINDERN : { aktion: 'rueckgaengig', verhindern: true };
  }
  if (e.altKey) { return NICHTS; }
  // @SL-287: Esc bei wartender Nummer verwirft nur die Nummer, der Schuss gilt ohne Nummer, der Dialog bleibt offen; ohne wartende Nummer schließt Esc den Dialog (Fokusfalle)
  if (taste === 'Escape' && lage.wartetNummer) { return e.repeat || lage.busy ? NUR_VERHINDERN : { aktion: 'ohneNummer', verhindern: true }; }
  if (lage.istEingabe) {
    return taste === 'Enter' && lage.wartetNummer && !e.repeat && !lage.busy ? { aktion: 'uebernehmen', verhindern: true } : NICHTS;
  }
  const istSchuss = taste === 't' || taste === 'd' || taste === 'Enter';
  if (!istSchuss || lage.entschieden) { return NICHTS; }
  if (taste === 'Enter' && lage.fremderKnopf) { return NICHTS; }
  if (e.repeat || lage.busy) { return NUR_VERHINDERN; } // gehaltene Taste oder gesperrter Knopf: nichts erfassen, aber keinen Klick auslösen
  if (taste === 'd') { return { aktion: 'daneben', verhindern: true }; }
  if (taste === 'Enter' && lage.wartetNummer) { return { aktion: 'uebernehmen', verhindern: true }; }
  return { aktion: 'tor', verhindern: true };
}

/**
 * Die Öffnen-Taste (`OEFFNEN_TASTE`) öffnet den zugeklappten Strafstoß-Dialog (@SL-281). Nur die Einzeltaste ohne Strg/Cmd/Alt; in Eingabefeldern und bei offenem Dialog
 * (jede Rolle) wirkt nichts (@SL-142). Bewusst nicht in `tasteZuAktion`: die Taste gilt nur auf der Strafstoß-Fläche, nicht im übrigen Cockpit.
 */
export function oeffnenTaste(e: TastenEreignis, lage: { istEingabe: boolean; dialogOffen: boolean }): boolean {
  if (e.isComposing || e.type !== 'keydown' || e.repeat || lage.istEingabe || lage.dialogOffen) { return false; }
  return e.key.toLowerCase() === OEFFNEN_TASTE.toLowerCase() && !e.ctrlKey && !e.metaKey && !e.altKey;
}
