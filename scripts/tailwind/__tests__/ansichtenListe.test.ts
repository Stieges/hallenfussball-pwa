/**
 * @GS-002 Der Stil-Vergleich öffnet mindestens eine Ansicht mit geöffneter Spielplan-Vorschau des Assistenten: Die Ansichtenliste
 * (`scripts/visual-metrics/ansichten.json`, Quelle des Stil-Vergleichs mit `--ansichten alle`) enthält eine Ansicht, die im Assistenten
 * das Bedienelement `wizard-show-preview` anklickt und dann den Spielplan (`.schedule-display`) erwartet.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

interface Ansicht { id: string; app: string; erwarte: string; gruppen: string[]; klick?: string[] }
const WURZEL = resolve(__dirname, '..', '..', '..');
const liste = (JSON.parse(readFileSync(resolve(WURZEL, 'scripts/visual-metrics/ansichten.json'), 'utf8')) as { ansichten: Ansicht[] }).ansichten;
const VORSCHAU = '[data-testid="wizard-show-preview"]';

describe('@GS-002 Ansichtenliste des Stil-Vergleichs: Vorschau des Assistenten', () => {
  it('@GS-002 der Stil-Vergleich öffnet mindestens eine Ansicht mit geöffneter Spielplan-Vorschau des Assistenten', () => {
    const treffer = liste.filter((a) => a.app.includes('/tournament/') && (a.klick ?? []).includes(VORSCHAU));
    expect(treffer.length).toBeGreaterThanOrEqual(1);
    for (const a of treffer) {
      expect(a.erwarte, `${a.id} wartet auf den Spielplan`).toBe('.schedule-display');
      expect(a.gruppen.length).toBeGreaterThan(0);
    }
  });

  it('@GS-002 die Ansichten ohne Bedienschritt bleiben unverändert: wizard-show-preview wartet dort nur auf das Bedienelement (Gegenprobe)', () => {
    const ohneKlick = liste.filter((a) => a.erwarte === VORSCHAU);
    expect(ohneKlick.map((a) => a.id).sort()).toEqual(['wizard-bearbeiten', 'wizard-entwurf-6', 'wizard-neu-6']);
    for (const a of ohneKlick) expect(a.klick).toBeUndefined();
  });
});
