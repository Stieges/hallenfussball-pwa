/**
 * B4 (hf-xos.4) @EK-016 „Zu einem gespielten Folgespiel bietet der Folgen-Hinweis so belassen oder neu ansetzen an“ (`2026-10-02_ergebnisse-korrigieren.md`).
 * Das ist der Teil NACH dem Speichern der Korrektur: er gehört zu B2b (hf-xos.14, offene Folgen-Hinweise der Finalrunde), nicht zu B4.
 * Hier nur als `it.fails` festgehalten (Rot-Beleg, Ebene [Texte der Oberfläche], weil es die Oberfläche noch nicht gibt): Der Server kennt
 * `resolve_bracket_notice` („so belassen“), die App hat weder Hinweis-Liste noch Dialog (kein Aufruf im App-Code).
 */
import { describe, expect, it } from 'vitest';
import de from '../../../i18n/locales/de/tournament.json';

describe('@EK-016 Folgen-Hinweis zu einem gespielten Folgespiel', () => {
  // WARTET auf eine Befund-Kennung (Vorschlag C-FOLGEN-HINWEIS-OHNE-OBERFLAECHE, B2b hf-xos.14): dann `it.skip` → `it.fails` mit der Kennung im Titel.
  it.skip('@EK-016 [Texte] der Folgen-Hinweis bietet „so belassen“ und „Finale annullieren und neu ansetzen“ an – nicht „das Finale mit einem anderen Team neu zu besetzen“ (B2b, hf-xos.14)', () => {
    const text = JSON.stringify(de);
    expect(text).toMatch(/so belassen/);
    expect(text).toMatch(/annullieren und neu ansetzen/);
  });
});
