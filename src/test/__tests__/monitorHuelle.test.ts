/**
 * Chrome-109-Schutz für den Monitor (Plan Schritt 5a): Hülle über den Import-Graphen (@GS-011), echte Probe-Klassen gegen die Paketprüfung (@GS-010)
 * und die Messung am Gerät (@GS-009, nicht automatisierbar).
 *
 * Titel: Kennung, Zeile (Dann/Und/Aber des Szenarios, von 1 an) und Ebene. Ebenen: `[Hülle]` = Import-Graph und Klassen der vom Monitor erreichten Dateien,
 * `[Paket]` = Paketprüfung `check-css-bundle` an echter Tailwind-Ausgabe, `[Gerät]` = Hallen-PC mit Chrome 109 (Foto, Plan 5b).
 * Fixture-Klassen stehen als zusammengesetzte Zeichenketten, damit Tailwinds Scanner sie nicht als echte Klassen findet.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { compile } from '@tailwindcss/node';
import { transform } from 'lightningcss';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { pruefeDist } from '../../../scripts/check-css-bundle.mjs';
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { pruefeHuelle, sammleHuelle } from '../../../scripts/tailwind/monitor-huelle.mjs';

interface Befund { datei: string; zeile: number; was: string; grund: string }
interface Huelle { dateien: string[]; konservativ: { datei: string; grund: string }[]; befunde: Befund[] }
interface Grenzen { ausnahmen: unknown[]; baseline: Record<string, Record<string, number>> }
const huelle = pruefeHuelle as (wurzel: string, optionen?: { start?: string[]; tailwindWurzel?: string }) => Promise<Huelle>;
const sammle = sammleHuelle as (wurzel: string, start?: string[]) => { dateien: string[]; konservativ: { datei: string; grund: string }[] };
const pruefe = pruefeDist as (dist: string, grenzen: Grenzen) => { fehler: string[] };

const WURZEL = resolve(__dirname, '..', '..', '..');
const grenzen = JSON.parse(readFileSync(join(WURZEL, 'scripts', 'css-bundle-grenzen.json'), 'utf8')) as Grenzen;
const aufraeumen: string[] = [];
afterAll(() => aufraeumen.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Zusammengesetzte Zeichenkette (siehe Kopf). */
const k = (...teile: string[]): string => teile.join('');
const TEXT_BALANCE = k('text-', 'balance');
const MONITOR = 'src/features/monitor-display';

/** Baut einen kleinen Quellbaum (`src/…`) in einem eigenen Ordner. */
function baum(dateien: Record<string, string>): string {
  const wurzel = mkdtempSync(join(tmpdir(), 'huelle-'));
  aufraeumen.push(wurzel);
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    mkdirSync(dirname(join(wurzel, pfad)), { recursive: true });
    writeFileSync(join(wurzel, pfad), inhalt);
  }
  return wurzel;
}
const seite = (...importe: string[]): string => `${importe.join('\n')}\nexport const Seite = () => null;\n`;
const baustein = (name: string, klassen: string): string => `export const ${name} = () => <div className="${klassen}">x</div>;\n`;
const huelleVon = (wurzel: string): Promise<Huelle> => huelle(wurzel, { start: [MONITOR], tailwindWurzel: WURZEL });

describe('@GS-011 Geteilter Baustein mit gesperrter Klasse', () => {
  it('@GS-011 Zeile 1 [Hülle]: ein vom Monitor erreichter Baustein mit text-balance macht den Wächter rot, mit Datei und Zeile', async () => {
    const w = baum({
      [`${MONITOR}/Seite.tsx`]: seite("import { TeamName } from '../../components/ui/atoms/TeamName';"),
      'src/components/ui/atoms/TeamName.tsx': baustein('TeamName', TEXT_BALANCE),
    });
    const r = await huelleVon(w);
    expect(r.befunde).toHaveLength(1);
    expect(r.befunde[0]).toMatchObject({ datei: 'src/components/ui/atoms/TeamName.tsx', zeile: 1, was: TEXT_BALANCE });
    expect(r.befunde[0]?.grund).toContain('text-wrap');
  }, 60000);

  it('@GS-011 Zeile 2 [Hülle]: ein vom Monitor neu importierter Baustein erscheint in der Liste der erfassten Dateien', () => {
    const dateien = {
      'src/components/ui/atoms/TeamName.tsx': baustein('TeamName', 'flex'),
      'src/components/ui/atoms/Neu.tsx': baustein('Neu', 'flex'),
    };
    const vorher = sammle(baum({ ...dateien, [`${MONITOR}/Seite.tsx`]: seite("import { TeamName } from '../../components/ui/atoms/TeamName';") }), [MONITOR]).dateien;
    const nachher = sammle(baum({
      ...dateien,
      [`${MONITOR}/Seite.tsx`]: seite("import { TeamName } from '../../components/ui/atoms/TeamName';", "import { Neu } from '../../components/ui/atoms/Neu';"),
    }), [MONITOR]).dateien;
    expect(vorher).not.toContain('src/components/ui/atoms/Neu.tsx');
    expect(nachher).toContain('src/components/ui/atoms/Neu.tsx');
    expect(nachher.length).toBe(vorher.length + 1);
  });

  it('@GS-011 Zeile 3 [Hülle]: ein Baustein, den nur der Arbeitsplatz erreicht, darf text-balance tragen', async () => {
    const w = baum({
      [`${MONITOR}/Seite.tsx`]: seite("import { TeamName } from '../../components/ui/atoms/TeamName';"),
      'src/components/ui/atoms/TeamName.tsx': baustein('TeamName', 'flex'),
      'src/components/ui/atoms/NurArbeitsplatz.tsx': baustein('NurArbeitsplatz', TEXT_BALANCE),
      'src/components/arbeitsplatz/Platz.tsx': seite("import { NurArbeitsplatz } from '../ui/atoms/NurArbeitsplatz';"),
    });
    const r = await huelleVon(w);
    expect(r.dateien).not.toContain('src/components/ui/atoms/NurArbeitsplatz.tsx');
    expect(r.befunde).toEqual([]);
  }, 60000);
});

describe('@GS-011 Auflösung des Import-Graphen (Plan 5a, Review 2, N7)', () => {
  const sammeldatei = [
    "export { Eins } from './Eins';",
    "export { Zwei } from './Zwei';",
    "export * from './Drei';",
  ].join('\n');
  const baumMitSammeldatei = (importZeile: string): string => baum({
    [`${MONITOR}/Seite.tsx`]: seite(importZeile),
    'src/components/ui/atoms/index.ts': sammeldatei,
    'src/components/ui/atoms/Eins.tsx': baustein('Eins', 'flex'),
    'src/components/ui/atoms/Zwei.tsx': baustein('Zwei', 'flex'),
    'src/components/ui/atoms/Drei.tsx': baustein('Drei', 'flex'),
  });

  it('@GS-011 ein Baustein, den der Monitor nur über die Sammeldatei nicht importiert, liegt nicht in der Hülle', () => {
    const r = sammle(baumMitSammeldatei("import { Eins } from '../../components/ui/atoms';"), [MONITOR]);
    expect(r.dateien).toContain('src/components/ui/atoms/Eins.tsx');
    expect(r.dateien).toContain('src/components/ui/atoms/index.ts');
    expect(r.dateien).not.toContain('src/components/ui/atoms/Zwei.tsx');
    expect(r.dateien).not.toContain('src/components/ui/atoms/Drei.tsx');
    expect(r.konservativ).toEqual([]);
  });

  it('@GS-011 ein Name aus einem Stern-Export der Sammeldatei wird auf die Datei aufgelöst, die ihn ausgibt', () => {
    const r = sammle(baumMitSammeldatei("import { Drei } from '../../components/ui/atoms';"), [MONITOR]);
    expect(r.dateien).toContain('src/components/ui/atoms/Drei.tsx');
    expect(r.dateien).not.toContain('src/components/ui/atoms/Eins.tsx');
  });

  it('@GS-011 ein Name, der nicht aufzulösen ist, nimmt konservativ die ganze Sammeldatei in die Hülle, mit Vermerk', () => {
    const r = sammle(baumMitSammeldatei("import { Unbekannt } from '../../components/ui/atoms';"), [MONITOR]);
    expect(r.dateien).toEqual(expect.arrayContaining(['Eins', 'Zwei', 'Drei'].map((n) => `src/components/ui/atoms/${n}.tsx`)));
    expect(r.konservativ).toHaveLength(1);
    expect(r.konservativ[0]?.datei).toBe('src/components/ui/atoms/index.ts');
  });

  it('@GS-011 ein Namensraum-Import (* as) nimmt die ganze Sammeldatei in die Hülle', () => {
    const r = sammle(baumMitSammeldatei("import * as Atome from '../../components/ui/atoms';"), [MONITOR]);
    expect(r.dateien).toEqual(expect.arrayContaining(['Eins', 'Zwei', 'Drei'].map((n) => `src/components/ui/atoms/${n}.tsx`)));
  });

  it('@GS-011 eine Sammeldatei, die nach Namen aufgelöst wird, nimmt ihre eigenen Nebenwirkungs-Importe mit (import \'./init\')', () => {
    const w = baum({
      [`${MONITOR}/Seite.tsx`]: seite("import { Eins } from '../../components/ui/atoms';"),
      'src/components/ui/atoms/index.ts': "import './init';\nexport { Eins } from './Eins';\nexport { Zwei } from './Zwei';\n",
      'src/components/ui/atoms/init.ts': 'export const init = 1;\n',
      'src/components/ui/atoms/Eins.tsx': baustein('Eins', 'flex'),
      'src/components/ui/atoms/Zwei.tsx': baustein('Zwei', 'flex'),
    });
    const r = sammle(w, [MONITOR]);
    expect(r.dateien).toContain('src/components/ui/atoms/init.ts');
    expect(r.dateien).not.toContain('src/components/ui/atoms/Zwei.tsx');
  });

  it('@GS-011 ein dynamischer Import in einer Hüllen-Datei nimmt sein Ziel in die Hülle auf', () => {
    const w = baum({
      [`${MONITOR}/Seite.tsx`]: "export const Lazy = () => import('../../components/Spaeter');\n",
      'src/components/Spaeter.tsx': baustein('Spaeter', 'flex'),
    });
    expect(sammle(w, [MONITOR]).dateien).toContain('src/components/Spaeter.tsx');
  });

  it('@GS-011 ein Pfad-Alias @/ wird auf src/ aufgelöst', () => {
    const w = baum({
      [`${MONITOR}/Seite.tsx`]: seite("import { Via } from '@/components/ui/atoms/Via';"),
      'src/components/ui/atoms/Via.tsx': baustein('Via', 'flex'),
    });
    expect(sammle(w, [MONITOR]).dateien).toContain('src/components/ui/atoms/Via.tsx');
  });

  it('@GS-011 ein reiner Typ-Import und Testdateien nehmen nichts in die Hülle auf', () => {
    const w = baum({
      [`${MONITOR}/Seite.tsx`]: seite("import type { Nur } from '../../components/ui/atoms/NurTyp';"),
      [`${MONITOR}/__tests__/Seite.test.tsx`]: seite("import { Test } from '../../../components/ui/atoms/NurImTest';"),
      'src/components/ui/atoms/NurTyp.tsx': baustein('NurTyp', 'flex'),
      'src/components/ui/atoms/NurImTest.tsx': baustein('NurImTest', 'flex'),
    });
    const r = sammle(w, [MONITOR]);
    expect(r.dateien).not.toContain('src/components/ui/atoms/NurTyp.tsx');
    expect(r.dateien).not.toContain('src/components/ui/atoms/NurImTest.tsx');
  });

  it('@GS-011 neuere Laufzeit-Funktionen (E-11) in einer erreichten Datei werden gemeldet, Chrome 109 kennt sie nicht', async () => {
    const w = baum({
      [`${MONITOR}/Seite.tsx`]: seite("import { liste } from '../../utils/liste';"),
      'src/utils/liste.ts': 'export const liste = (a: number[]) => a.toSorted();\n',
    });
    const r = await huelleVon(w);
    expect(r.befunde.map((b) => `${b.datei}:${b.was}`)).toEqual(['src/utils/liste.ts:toSorted']);
  });
});

describe('@GS-011 Bestand auf main: die echte Hülle des Monitors', () => {
  it('@GS-011 Bestand [Hülle]: erfasst sind die geteilten Bausteine des Monitors (Teamname, Zeitbalken, Spielstatus-Plakette), und es gibt keinen Befund', async () => {
    const r = await huelle(WURZEL);
    expect(r.dateien).toEqual(expect.arrayContaining([
      'src/components/ui/atoms/TeamName.tsx',
      'src/components/ui/atoms/ZeitBalken.tsx',
      'src/components/ui/molecules/MatchStatusBadge.tsx',
    ]));
    expect(r.befunde, r.befunde.map((b) => `${b.datei}:${b.zeile} ${b.was} – ${b.grund}`).join('\n')).toEqual([]);
  }, 120000);

  it('@GS-011 Bestand [Hülle]: ein Baustein, den der Monitor nur über die Sammeldatei der Atome nicht importiert, ist nicht erfasst (HoldButton)', () => {
    const r = sammle(WURZEL);
    expect(r.dateien).not.toContain('src/components/ui/atoms/HoldButton.tsx');
    expect(r.konservativ).toEqual([]);
  });
});

describe('@GS-010 Probe-Baustein mit echten Tailwind-Klassen, gebaut mit dem Bauziel Chrome 109', () => {
  /** Übersetzt Klassen mit der echten Eintrittsdatei und dem Bauziel; liefert ein `dist` mit dem Ergebnis. */
  async function baueDist(klassen: string[]): Promise<string> {
    const eintritt = join(WURZEL, 'src', 'styles', 'tailwind.css');
    const kompiliert = await compile(readFileSync(eintritt, 'utf8'), { base: dirname(eintritt), onDependency: () => undefined });
    const css = transform({ filename: 'probe.css', code: Buffer.from(kompiliert.build(klassen)), targets: { chrome: 109 << 16 } }).code.toString();
    const ordner = mkdtempSync(join(tmpdir(), 'probe-'));
    aufraeumen.push(ordner);
    mkdirSync(join(ordner, 'assets'));
    writeFileSync(join(ordner, 'assets', 'probe-abc123.css'), css);
    // Im echten Bau steht die benannte Bestands-Ausnahme (text-wrap in ScoreboardDesktop, Regel .name) daneben und verbraucht ihren einen Platz.
    writeFileSync(join(ordner, 'assets', 'bestand-def456.css'), '._name_x1y2z{text-wrap:balance}');
    return ordner;
  }

  const gruppen: [string, string][] = [
    ['Deckkraft', k('bg-primary/', '50')],
    ['Schatten mit Deckkraft', k('shadow-primary/', '30')],
    ['Verlauf mit Farbraum', k('bg-linear-to-r/', 'oklch')],
    ['field-sizing', k('field-sizing-', 'content')],
    ['text-wrap', TEXT_BALANCE],
    ['transition-behavior', k('transition-', 'discrete')],
    [':user-valid', k('user-valid:', 'border-primary')],
    ['scripting: none', k('noscript:', 'hidden')],
  ];
  for (const [name, klasse] of gruppen) {
    it(`@GS-010 Zeile 3 [Paket]: Probeklasse der Gruppe ${name} (${klasse}) lässt die Paketprüfung anschlagen`, async () => {
      const r = pruefe(await baueDist([klasse]), grenzen);
      expect(r.fehler.length, `Tailwind-Ausgabe für ${klasse} hat keinen Treffer der Sperrliste: die Liste ist zu ergänzen`).toBeGreaterThan(0);
    }, 60000);
  }

  it('@GS-010 Zeile 4 [Paket]: Klassen, die :has( oder @container erzeugen, lassen die Paketprüfung nicht anschlagen', async () => {
    const ordner = await baueDist([k('has-', 'checked:flex'), k('@', 'container'), k('@min-', '[20rem]:flex')]);
    const gebaut = readFileSync(join(ordner, 'assets', 'probe-abc123.css'), 'utf8');
    // Die Variante erzeugt wirklich eine Container-Abfrage und :has( (sonst wäre die Probe leer)
    expect(gebaut).toMatch(/@container\s*\(/);
    expect(gebaut).toContain(':has(');
    expect(pruefe(ordner, grenzen).fehler).toEqual([]);
  }, 60000);
});

describe('@GS-009 Eine Monitor-Seite lädt auf Chrome 109 und zeigt Stand, Uhr und Teamnamen', () => {
  // Der Beleg ist das Foto am Hallen-PC (Plan 5b, Record: „Lücke: nicht automatisiert“). Bis dahin stehen die Zeilen als offen.
  it.todo('@GS-009 Zeile 1 [Gerät]: die Seite zeigt lesbar Spielstand, Uhr, Teamnamen und Farben (Foto am Hallen-PC, Plan 5b)');
  it.todo('@GS-009 Zeile 2 [Gerät]: fehlen darf nur die abschließende Liste (drei Mischfarben, Folgen des fehlenden Teilrasters; Foto am Hallen-PC, Plan 5b)');
  it.todo('@GS-009 Zeile 3 [Gerät]: fehlt eine Ziffer, ein Name oder die Uhr, wird der Änderungsantrag nicht gemergt (Foto am Hallen-PC, Plan 5b)');
  it.todo('@GS-009 Zeile 4 [Gerät]: die Messung am Gerät wird bei jedem Änderungsantrag wiederholt, der einen vom Monitor erreichten Baustein auf Klassen umstellt (Foto, Plan 5b)');
});
