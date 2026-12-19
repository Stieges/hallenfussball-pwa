/**
 * @AB-068 (Ü-3): Nichts in der App führt auf `/tournament/<id>/turniertag`. Die Seite ist in der ersten Scheibe nur per Adresse erreichbar;
 * Verlinken folgt erst mit dem Schalter in PR-D. Erlaubt sind nur die Route selbst und der Arbeitsplatz (Phasenleiste zeigt auf sich).
 */
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const ERLAUBT = [/^src\/features\/arbeitsplatz\//, /^src\/core\/routing\/routeRegistry\.ts$/, /^src\/screens\/ArbeitsplatzScreen\.tsx$/, /\/__tests__\//, /\.test\.tsx?$/];

describe('@AB-068 Ü-3 Nichts verlinkt die neue Ansicht [Regel]', () => {
  it('@AB-068 Zeile 1 [Regel] außerhalb von Route und Arbeitsplatz kommt „/turniertag“ im Code nicht vor', () => {
    const suche = spawnSync('git', ['grep', '-l', '--untracked', '/turniertag', '--', 'src'], { cwd: ROOT, encoding: 'utf8' });
    const treffer = suche.stdout.split('\n').filter((z) => z !== '' && !ERLAUBT.some((r) => r.test(z)) && !z.includes('/i18n/'));
    expect(treffer).toEqual([]);
  }, 30_000);
});
