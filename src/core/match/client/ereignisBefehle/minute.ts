/**
 * Minute -> Rechenzeit (Plan PR-11a Task 11a.4, Auflage Review 4 R4-2): die Umkehrung der Spielminute.
 *
 * Nur diese Richtung. Eine aktuelle Spielminute rechnet dieses Modul nicht; „leer“ heißt beim Nachtragen
 * „aktuelle gespielte Zeit“ ohne Minutenzahl. Zählweise des Bestands: die Minute m beginnt bei
 * `(m - 1) * 60 000` ms kumulativer Spielzeit (2:00 bis 2:59 ist die 3. Minute, @AE-050). Der Abschnitt der
 * Minute ist der, in dem der Anfang der Minute liegt (Minute <= Abschnittsdauer: Abschnitt 1).
 */
import type { BefehlGrund } from './befehlTypen';

const MS_PRO_MINUTE = 60_000;

export interface SpielMass {
  sections: number;
  sectionSeconds: number;
}

export type RechenzeitErgebnis =
  | { ok: true; clockMs: number; section: number }
  | { ok: false; grund: Extract<BefehlGrund, 'ungueltigeMinute' | 'minuteNachSpielende'> };

export function rechenzeitVonMinute(minute: number, mass: SpielMass): RechenzeitErgebnis {
  if (!Number.isInteger(minute) || minute < 1) {
    return { ok: false, grund: 'ungueltigeMinute' };
  }
  const clockMs = (minute - 1) * MS_PRO_MINUTE;
  const abschnittMs = mass.sectionSeconds * 1000;
  if (clockMs >= mass.sections * abschnittMs) {
    return { ok: false, grund: 'minuteNachSpielende' };
  }
  return { ok: true, clockMs, section: Math.floor(clockMs / abschnittMs) + 1 };
}
