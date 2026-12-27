/**
 * Testdaten zu @ET-069 und @TM-199: Turnier mit Finalrunde, Gruppe A mit 5, Gruppe B mit 4 Teams, alle Gruppenspiele
 * gespielt, die Finalspiele noch nicht besetzt. DJK Kammer (A) hat 10 Punkte aus 4 Spielen, TSV Waging 2 (B) 9 Punkte aus
 * 3 Spielen. Nur Testumgebung.
 */
import { GRUPPE_B, zweiGruppen } from '../../../core/standings/__tests__/tb4Kit';
import type { Tournament } from '../../../types/tournament';

const GRUPPE_A = 'K–R 2:1; K–M 1:0; K–U 1:0; N–K 0:0; R–N 3:0; R–M 2:0; U–R 1:0; M–U 1:0; N–M 1:1; U–N 2:0';

export function fuenfUndVier(): Tournament {
  return { ...zweiGruppen('KRMUN', GRUPPE_A, 'XPST', GRUPPE_B), finalsConfig: { preset: 'top-4' } };
}
