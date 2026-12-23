/**
 * @OB-038 „den Seitenkopf eines Bereichs der Verwaltung → dasselbe Symbol wie im Menü“: jede Bereichsseite gibt ihrem Kopf
 * den Symbol-Baustein mit der eigenen Kennung (dieselbe Angabe wie das Menü), nie ein Zeichen als Text.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SEITEN: ReadonlyArray<[string, string]> = [
  ['Dashboard', 'dashboard'], ['ActivityLog', 'activity-log'], ['Exports', 'exports'], ['TeamHelpers', 'team-helpers'],
  ['Sponsors', 'sponsors'], ['Settings', 'settings'], ['MatchCockpit', 'match-cockpit'], ['Hallenton', 'hallenton'],
  ['Visibility', 'visibility'], ['Metadata', 'metadata'], ['DangerZone', 'danger-zone'],
];

describe('@OB-038 Seitenköpfe der Verwaltung', () => {
  it.each(SEITEN)('%s trägt im Kopf das Symbol des Bereichs „%s“', (ordner, id) => {
    const quelle = readFileSync(resolve(__dirname, `../categories/${ordner}/index.tsx`), 'utf8');
    expect(quelle).toMatch(new RegExp(`icon(=\\{|: )<AdminCategoryIcon id="${id}" />`));
  });
});
