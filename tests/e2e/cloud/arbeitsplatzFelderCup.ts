/**
 * tests/e2e/cloud/arbeitsplatzFelderCup.ts – Testdaten des Cups „Arbeitsplatz Felder“ (@AB-066 letzte Zeile, Plan PR-C): ein Turnier mit zwei Feldern,
 * auf jedem Feld läuft ein Spiel (Anpfiff vor 60 s, Tor Heim vor 30 s, 1 : 0). `scripts/e2e-seed.ts` legt es an
 * (`scripts/lib/e2eArbeitsplatzFelderSeed.ts`), `arbeitsplatz-felder.cloud.spec.ts` liest es. Nur lokaler Stack, nie Produktion.
 */
import { e2eUuid } from './e2eUuid';

export const E2E_ARBEITSPLATZ_FELDER_CUP_ID = e2eUuid('tournament:arbeitsplatz-felder-cup');
export const E2E_ARBEITSPLATZ_FELDER_CUP_TITLE = 'Arbeitsplatz-Felder-Cup';
export const E2E_ARBEITSPLATZ_FELDER_TEAM_NAMES = ['Felder Team 1', 'Felder Team 2', 'Felder Team 3', 'Felder Team 4'] as const;
export const arbeitsplatzFelderTeamId = (name: (typeof E2E_ARBEITSPLATZ_FELDER_TEAM_NAMES)[number]): string => e2eUuid(`team:arbeitsplatz-felder-cup:${name}`);
