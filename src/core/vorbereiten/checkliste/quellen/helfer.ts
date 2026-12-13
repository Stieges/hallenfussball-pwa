import { baueZeile, beginnFuer, fernmessung, nichtPruefbarZeile, type ZeilenQuelle } from './kontext';
import type { ChecklistenZeile } from '../zeile';

const ZIEL = { punkt: 'turniertagHelfer' } as const;

/** „Feld n ohne Helfer“ und „n Anfrage(n) wartet“: ab dem Fertigstellen, nie im Gast-Turnier, ohne Netz „nicht prüfbar“. */
export const helfer: ZeilenQuelle = (kontext) => {
  const zeilen: ChecklistenZeile[] = [];
  const { felderOhneHelfer, wartendeAnfragen } = kontext.eingabe.messwerte;

  const feldBeginn = beginnFuer(kontext, 'feldOhneHelfer');
  if (feldBeginn !== 'keine') {
    const m = fernmessung(kontext, felderOhneHelfer);
    const grund = { art: 'feldOhneHelfer', beginn: feldBeginn, ziel: ZIEL } as const;
    if (!m) {
      // Ohne Netz bleibt jedes zuletzt gemessene Feld eine eigene Zeile, damit die Zahl nicht sinkt (Kopf der Übersicht).
      const letzte = felderOhneHelfer;
      if (letzte && letzte.wert.length > 0) {
        for (const feld of letzte.wert) {
          zeilen.push(
            nichtPruefbarZeile(
              kontext,
              { ...grund, schluessel: `feldOhneHelfer:${feld}`, parameter: { feld } },
              { wert: feld, gemessenUm: letzte.gemessenUm },
            ),
          );
        }
      } else {
        const alt = letzte ? { wert: '', gemessenUm: letzte.gemessenUm } : undefined;
        zeilen.push(nichtPruefbarZeile(kontext, { ...grund, schluessel: 'feldOhneHelfer' }, alt));
      }
    } else if (m.wert.length === 0) {
      zeilen.push(baueZeile({ ...grund, schluessel: 'feldOhneHelfer', stand: 'erledigt', messung: { wert: undefined, gemessenUm: m.gemessenUm } }));
    } else {
      for (const feld of m.wert) {
        zeilen.push(
          baueZeile({
            ...grund,
            schluessel: `feldOhneHelfer:${feld}`,
            stand: 'offen',
            parameter: { feld },
            messung: { wert: feld, gemessenUm: m.gemessenUm },
          }),
        );
      }
    }
  }

  const anfrageBeginn = beginnFuer(kontext, 'anfrageWartet');
  if (anfrageBeginn !== 'keine') {
    const m = fernmessung(kontext, wartendeAnfragen);
    const grund = { schluessel: 'anfrageWartet', art: 'anfrageWartet', beginn: anfrageBeginn, ziel: ZIEL } as const;
    if (!m) {
      const alt = wartendeAnfragen ? { wert: wartendeAnfragen.wert, gemessenUm: wartendeAnfragen.gemessenUm } : undefined;
      zeilen.push(nichtPruefbarZeile(kontext, grund, alt));
    } else {
      zeilen.push(
        baueZeile({
          ...grund,
          stand: m.wert > 0 ? 'offen' : 'erledigt',
          parameter: { anzahl: m.wert },
          messung: { wert: m.wert, gemessenUm: m.gemessenUm },
        }),
      );
    }
  }
  return zeilen;
};
