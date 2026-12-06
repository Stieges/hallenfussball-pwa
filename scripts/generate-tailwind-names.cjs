#!/usr/bin/env node
/**
 * Erzeugt die Namensliste für Tailwind (`src/styles/tailwind-names.generated.css`, Plan Schritt 2, @GS-005, @GS-006).
 *
 * Es werden NUR Namen erzeugt, nie Werte: jede Zeile verweist auf die Variable der globalen Stildatei (`var(--…)`).
 * `@theme inline reference` gibt keine Variable aus; die Werte (und damit die drei Themen) kommen allein aus
 * `src/styles/global.css`. Quelle ist der `:root`-Block; die Themenblöcke überschreiben dieselben Namen.
 *
 * Aufruf:  node scripts/generate-tailwind-names.cjs           schreibt die Datei
 *          node scripts/generate-tailwind-names.cjs --check   prüft nur (Exit 1, wenn die Datei veraltet ist)
 */
'use strict';

const fs = require('fs');
const path = require('path');

const PFAD_GLOBAL = path.join(__dirname, '..', 'src', 'styles', 'global.css');
const PFAD_AUSGABE = path.join(__dirname, '..', 'src', 'styles', 'tailwind-names.generated.css');
/** Klassenliste für die Prüfseite „Gestaltung“ (Plan Schritt 3): jede Token-Klasse als ganze Zeichenkette, damit der Klassen-Scan sie findet. */
const PFAD_AUSGABE_KLASSEN = path.join(__dirname, '..', 'src', 'dev', 'gestaltung', 'tokenKlassen.generated.ts');

/**
 * Welche Variablen der globalen Stildatei welchen Namensraum von Tailwind bekommen (Präfix der Variable → Präfix des Themas).
 * `--font-size-*` heißt bei Tailwind `--text-*`, `--border-radius-*` heißt `--radius-*`; alles andere behält den Namen.
 * Nicht aufgenommen (E-8): Zeilenhöhe, Buchstabenabstand, Schriftfamilien, Z-Index, Animationen.
 */
const NAMENSRAEUME = [
  { von: '--color-', nach: '--color-' },
  { von: '--spacing-', nach: '--spacing-' },
  { von: '--font-weight-', nach: '--font-weight-' },
  { von: '--font-size-', nach: '--text-' },
  { von: '--border-radius-', nach: '--radius-' },
];

/** Klassen auf der Variable `--shadow-<name>`: `shadow-<name>` (der eingebaute Schatten von Tailwind würde den Wert einbacken). */
const SCHATTEN_VORPRAEFIX = '--shadow-';
/**
 * Abweichende Klassennamen. `shadow-focus` würde mit der Schattenfarbe aus `--color-focus` zusammenfallen: Tailwind erzeugt dann
 * zusätzlich `--tw-shadow-color` mit `color-mix` (Chrome 111, vom Paketwächter gesperrt, E-9). Gemessen im Schritt 2; deshalb
 * heißen die beiden Fokus-Schatten `shadow-ring-focus` und `shadow-ring-focus-error` (kein Farbname, kein Fund im Theme).
 */
const SCHATTEN_KLASSENNAMEN = { focus: 'ring-focus', 'focus-error': 'ring-focus-error' };
/** Klassen auf der Variable `--border-width-<name>`: `border-w-<name>` und `outline-w-<name>`. */
const RAHMEN_VORPRAEFIX = '--border-width-';
/** Klassen auf der Variable `--outline-offset-<name>`: `outline-offset-<name>` (das eingebaute `outline-offset-<n>` ist eine nackte Zahl, @GS-003). */
const ABSTAND_UMRISS_VORPRAEFIX = '--outline-offset-';

/** Inhalt des ersten `:root`-Blocks (Klammern gezählt). */
function wurzelBlock(css) {
  const start = css.indexOf(':root');
  if (start === -1) {return '';}
  let tiefe = 0;
  let von = -1;
  for (let i = start; i < css.length; i++) {
    if (css[i] === '{') {
      if (tiefe === 0) {von = i + 1;}
      tiefe++;
    } else if (css[i] === '}') {
      tiefe--;
      if (tiefe === 0) {return css.slice(von, i);}
    }
  }
  return '';
}

/** Alle Variablennamen, die der `:root`-Block definiert (Kommentare ausgenommen), in Reihenfolge, ohne Doppelte. */
function wurzelVariablen(globalCss) {
  const block = wurzelBlock(globalCss).replace(/\/\*[\s\S]*?\*\//g, '');
  const namen = [];
  for (const m of block.matchAll(/(?:^|[;{\s])(--[a-z0-9-]+)\s*:/g)) {
    if (!namen.includes(m[1])) {namen.push(m[1]);}
  }
  return namen;
}

/** Erzeugt den Text der Namensdatei aus dem Text der globalen Stildatei. */
function erzeugeNamen(globalCss) {
  const variablen = wurzelVariablen(globalCss);
  const zeilen = [];
  for (const raum of NAMENSRAEUME) {
    for (const v of variablen.filter((n) => n.startsWith(raum.von))) {
      zeilen.push(`  ${raum.nach}${v.slice(raum.von.length)}: var(${v});`);
    }
  }
  const schatten = variablen.filter((n) => n.startsWith(SCHATTEN_VORPRAEFIX));
  const rahmen = variablen.filter((n) => n.startsWith(RAHMEN_VORPRAEFIX));
  const umrissAbstand = variablen.filter((n) => n.startsWith(ABSTAND_UMRISS_VORPRAEFIX));
  const teile = [
    '/*',
    ' * ERZEUGT von scripts/generate-tailwind-names.cjs (npm run tokens:generate) – nicht von Hand ändern.',
    ' * Nur Namen, keine Werte: jede Zeile verweist auf die Variable aus src/styles/global.css (@GS-005).',
    ' * `inline reference` gibt keine Variable aus; die drei Themen schalten allein [data-theme] in global.css (@GS-006).',
    ' */',
    '@theme inline reference {',
    ...zeilen,
    '}',
    '',
    '/* Schatten: der eingebaute Schatten von Tailwind backt den Wert ein; hier steht nur der Verweis, das Thema bestimmt den Wert (@GS-006). */',
    ...schatten.map((v) => {
      const name = v.slice(SCHATTEN_VORPRAEFIX.length);
      return `@utility shadow-${SCHATTEN_KLASSENNAMEN[name] ?? name} {\n  box-shadow: var(${v});\n}`;
    }),
    '',
    '/* Rahmen- und Umrissbreiten aus --border-width-* (Zahlen wie `border-2` sind gesperrt, @GS-003). */',
    ...rahmen.map((v) => `@utility border-w-${v.slice(RAHMEN_VORPRAEFIX.length)} {\n  border-width: var(${v});\n}`),
    ...rahmen.map((v) => `@utility outline-w-${v.slice(RAHMEN_VORPRAEFIX.length)} {\n  outline-width: var(${v});\n}`),
    '',
    '/* Abstand des Umrisses vom Rand aus --outline-offset-* (@AP-018, @GS-003). */',
    ...umrissAbstand.map((v) => `@utility outline-offset-${v.slice(ABSTAND_UMRISS_VORPRAEFIX.length)} {\n  outline-offset: var(${v});\n}`),
    '',
  ];
  return teile.join('\n');
}

/** Klassenlisten je Gruppe: `[Gruppenname, Variablen-Präfix, Klassenname aus dem Namen]` in der Reihenfolge der Prüfseite. */
const KLASSEN_GRUPPEN = [
  ['farben', '--color-', (n) => `bg-${n}`],
  ['abstaende', '--spacing-', (n) => `p-${n}`],
  ['radien', '--border-radius-', (n) => `rounded-${n}`],
  ['schatten', SCHATTEN_VORPRAEFIX, (n) => `shadow-${SCHATTEN_KLASSENNAMEN[n] ?? n}`],
  ['schriftgroessen', '--font-size-', (n) => `text-${n}`],
  ['schriftgewichte', '--font-weight-', (n) => `font-${n}`],
  ['rahmenbreiten', RAHMEN_VORPRAEFIX, (n) => `border-w-${n}`],
];

/** Erzeugt den Text der Klassenliste (TypeScript) aus dem Text der globalen Stildatei; nur Namen, keine Werte. */
function erzeugeKlassenListe(globalCss) {
  const variablen = wurzelVariablen(globalCss);
  const teile = [
    '/*',
    ' * ERZEUGT von scripts/generate-tailwind-names.cjs (npm run tokens:generate) – nicht von Hand ändern.',
    ' * Alle Token-Klassen der Prüfseite „Gestaltung“ als ganze Zeichenketten (Tailwind findet nur ganze Klassen im Quelltext).',
    ' */',
    'export const TOKEN_KLASSEN = {',
  ];
  for (const [gruppe, vorpraefix, klasse] of KLASSEN_GRUPPEN) {
    const klassen = variablen.filter((v) => v.startsWith(vorpraefix)).map((v) => `'${klasse(v.slice(vorpraefix.length))}'`);
    teile.push(`  ${gruppe}: [${klassen.join(', ')}],`);
  }
  teile.push('} as const;', '');
  return teile.join('\n');
}

/**
 * Gleichlauf-Prüfung (@GS-005): stimmt die Namensdatei mit der globalen Stildatei überein? Gibt die Unterschiede als Liste zurück
 * (leer = in Ordnung). Fehlt eine Variable in der Namensdatei oder steht dort ein Name, den die globale Stildatei nicht mehr hat,
 * ist die Namensliste nicht erneuert worden.
 */
function gleichlaufFehler(globalCss, namenText) {
  const soll = erzeugeNamen(globalCss).split('\n');
  const ist = new Set(namenText.split('\n'));
  const fehler = [];
  for (const zeile of soll) {
    if (zeile.trim() !== '' && !ist.has(zeile)) {fehler.push(`fehlt in der Namensliste: ${zeile.trim()}`);}
  }
  const sollMenge = new Set(soll);
  for (const zeile of ist) {
    if (/^\s*--[a-z0-9-]+:\s*var\(/.test(zeile) && !sollMenge.has(zeile)) {fehler.push(`steht in der Namensliste, aber nicht mehr in global.css: ${zeile.trim()}`);}
  }
  return fehler;
}

function main() {
  const globalCss = fs.readFileSync(PFAD_GLOBAL, 'utf8');
  const ausgaben = [[PFAD_AUSGABE, erzeugeNamen(globalCss)], [PFAD_AUSGABE_KLASSEN, erzeugeKlassenListe(globalCss)]];
  if (process.argv.includes('--check')) {
    for (const [pfad, text] of ausgaben) {
      const vorhanden = fs.existsSync(pfad) ? fs.readFileSync(pfad, 'utf8') : '';
      if (vorhanden !== text) {
        process.stderr.write(`Namensliste veraltet (${path.relative(process.cwd(), pfad)}): \`npm run tokens:generate\` ausführen und die Datei einchecken.\n`);
        process.exit(1);
      }
    }
    return;
  }
  for (const [pfad, text] of ausgaben) {
    fs.mkdirSync(path.dirname(pfad), { recursive: true });
    fs.writeFileSync(pfad, text);
    process.stdout.write(`Namensliste geschrieben: ${path.relative(process.cwd(), pfad)}\n`);
  }
}

if (require.main === module) {main();}

module.exports = { erzeugeNamen, erzeugeKlassenListe, gleichlaufFehler, wurzelVariablen, NAMENSRAEUME, SCHATTEN_VORPRAEFIX, SCHATTEN_KLASSENNAMEN, RAHMEN_VORPRAEFIX, PFAD_AUSGABE, PFAD_AUSGABE_KLASSEN };
