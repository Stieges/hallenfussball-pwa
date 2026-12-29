/**
 * tests/e2e/cloud/weiterkommenCup.ts – Vorlage „Weiterkommen“ (@TM-231): 8 Teams, 2 Gruppen, Halbfinale, Spiel um
 * Platz 3, Finale. Der Seed legt sie an (`scripts/lib/e2eWeiterkommenSeed.ts`), kein Test ändert sie: jeder Fall
 * arbeitet auf einer eigenen Kopie (`weiterkommenHilfen.ts`).
 */
import { e2eUuid } from './e2eUuid';

export const E2E_WEITERKOMMEN_CUP_ID = e2eUuid('tournament:weiterkommen-vorlage');
export const E2E_WEITERKOMMEN_CUP_TITLE = 'Weiterkommen-Vorlage';
/** Die ersten vier Namen bilden Gruppe A, die übrigen Gruppe B; die Reihenfolge ist die gewünschte Tabelle. */
export const E2E_WEITERKOMMEN_GRUPPEN = {
  A: ['FC Nord', 'TSV West', 'VfB Ost', 'SG Mitte'],
  B: ['SV Süd', 'DJK Berg', 'SC Tal', 'FV Hang'],
} as const;
