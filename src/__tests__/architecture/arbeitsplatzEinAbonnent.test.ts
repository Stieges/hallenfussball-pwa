/**
 * Plan „Arbeitsplatz – erste sichtbare Scheibe“ 4.2 (Realtime-Falle): auf der Seite `/tournament/<id>/turniertag` gibt es GENAU EINEN Abonnenten der Turnier-Leitung.
 * Der Lader `useTournamentManager` (im Screen) abonniert über `useRealtimeTournament`; kein weiterer Aufruf davon, kein eigener Kanal, kein zweiter Lader im Arbeitsplatz.
 * `useCockpitExecution` (Spiel-Nachholen für Engine-Spiele) kommt genau einmal vor und abonniert keine Turnier-Leitung.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

function dateien(ordner: string): string[] {
  return readdirSync(join(ROOT, ordner)).flatMap((name) => {
    const pfad = `${ordner}/${name}`;
    if (name === '__tests__') { return []; }
    return statSync(join(ROOT, pfad)).isDirectory() ? dateien(pfad) : /\.tsx?$/.test(name) ? [pfad] : [];
  });
}

const QUELLEN = [...dateien('src/features/arbeitsplatz'), 'src/screens/ArbeitsplatzScreen.tsx'];
const zaehle = (muster: RegExp): number => QUELLEN.reduce((summe, d) => summe + (readFileSync(join(ROOT, d), 'utf8').match(muster)?.length ?? 0), 0);

describe('Arbeitsplatz hat genau einen Abonnenten der Turnier-Leitung [Regel]', () => {
  it('der Lader `useTournamentManager` wird genau einmal aufgerufen (im Screen)', () => {
    expect(zaehle(/useTournamentManager\(/g)).toBe(1);
  });

  it('kein eigenes Abo: weder `useRealtimeTournament` noch `RealtimeService` noch ein eigener Kanal', () => {
    expect(zaehle(/useRealtimeTournament|RealtimeService|\.channel\(/g)).toBe(0);
  });

  it('`useCockpitExecution` kommt genau einmal vor (nur Nachholen der Spiele)', () => {
    expect(zaehle(/useCockpitExecution\(/g)).toBe(1);
  });
});
