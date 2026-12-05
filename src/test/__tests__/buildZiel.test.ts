/**
 * @GS-001 Das Bauziel steht ausdrücklich in `vite.config.ts` und ein Test hält es fest.
 *
 * Die Monitor-Seiten laufen auf dem Hallen-PC mit Chrome 109. Das Bauwerkzeug soll mit diesem Ziel übersetzen;
 * Tailwinds eigene Verkleinerung (`optimize`) hat feste, jüngere Ziele und bleibt aus. Gelesen wird der Text der
 * Einstellungsdatei, nicht die Laufzeit: ein Paketupdate des Bauwerkzeugs darf das Ziel nicht still verschieben.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const WURZEL = resolve(__dirname, '..', '..', '..');
const gelesen = (pfad: string): string => readFileSync(resolve(WURZEL, pfad), 'utf8');

const SOLL_ZIEL = ['chrome109', 'edge109', 'firefox128', 'safari16.4', 'ios16.4'];

/** Liest eine Listenliteral-Zuweisung `name: [ ... ]` aus dem Text; `null` wenn sie fehlt oder keine Zeichenketten-Liste ist. */
function leseListe(text: string, name: string): string[] | null {
  const treffer = new RegExp(`\\b${name}\\s*:\\s*\\[([^\\]]*)\\]`).exec(text);
  if (!treffer?.[1]) {return null;}
  const teile = treffer[1].split(',').map((t) => t.trim()).filter((t) => t.length > 0);
  const liste = teile.map((t) => /^(['"`])(.+)\1$/.exec(t)?.[2]);
  return liste.every((e): e is string => typeof e === 'string') ? liste : null;
}

/** Fehler des Bauziels in einem Text der Einstellungsdatei; leer = in Ordnung. */
function bauzielFehler(text: string): string[] {
  const fehler: string[] = [];
  for (const name of ['target', 'cssTarget']) {
    const liste = leseListe(text, name);
    if (liste === null) {
      fehler.push(`${name}: keine ausdrückliche Liste`);
      continue;
    }
    if (JSON.stringify(liste) !== JSON.stringify(SOLL_ZIEL)) {fehler.push(`${name}: ${liste.join(',')} statt ${SOLL_ZIEL.join(',')}`);}
  }
  if (!/tailwindcss\(\s*\{\s*optimize\s*:\s*false\s*\}\s*\)/.test(text)) {fehler.push('optimize: false fehlt');}
  return fehler;
}

describe('@GS-001 Bauziel (vite.config.ts)', () => {
  const config = gelesen('vite.config.ts');

  it('@GS-001 Bauziel steht ausdrücklich in vite.config.ts', () => {
    expect(leseListe(config, 'target'), 'build.target als Listenliteral').toEqual(SOLL_ZIEL);
    expect(leseListe(config, 'cssTarget'), 'build.cssTarget als Listenliteral').toEqual(SOLL_ZIEL);
    expect(bauzielFehler(config)).toEqual([]);
  });

  it('@GS-001 Bauziel nennt chrome109 für Monitor-Seiten', () => {
    expect(leseListe(config, 'target')).toContain('chrome109');
    expect(leseListe(config, 'cssTarget')).toContain('chrome109');
    // Safari 16.4, Firefox 128 und iOS 16.4 sind die Untergrenze der übrigen Seiten
    for (const ziel of ['edge109', 'firefox128', 'safari16.4', 'ios16.4']) {expect(leseListe(config, 'target')).toContain(ziel);}
  });

  it('@GS-001 optimize ist ausgeschaltet', () => {
    expect(config).toMatch(/tailwindcss\(\s*\{\s*optimize\s*:\s*false\s*\}\s*\)/);
    expect(config).not.toMatch(/optimize\s*:\s*true/);
  });

  it('@GS-001 setzt jemand das Ziel auf Chrome 111, wird der Test rot', () => {
    expect(bauzielFehler(config), 'Ausgangslage in Ordnung').toEqual([]);
    const geaendert = config.replace(/chrome109/g, 'chrome111');
    expect(bauzielFehler(geaendert).length).toBeGreaterThan(0);
  });

  it('@GS-001 entfernt jemand das Ziel, wird der Test rot', () => {
    expect(bauzielFehler(config), 'Ausgangslage in Ordnung').toEqual([]);
    const ohneTarget = config.replace(/\btarget\s*:\s*\[[^\]]*\],?/, '');
    const ohneCssTarget = config.replace(/\bcssTarget\s*:\s*\[[^\]]*\],?/, '');
    expect(bauzielFehler(ohneTarget).length).toBeGreaterThan(0);
    expect(bauzielFehler(ohneCssTarget).length).toBeGreaterThan(0);
    // ein berechnetes Ziel (z. B. ein Standardwert des Bauwerkzeugs) zählt nicht als ausdrücklich
    expect(bauzielFehler(config.replace(/\btarget\s*:\s*\[[^\]]*\]/, "target: 'baseline-widely-available'")).length).toBeGreaterThan(0);
    // Eigene Verkleinerung wieder an: rot
    expect(bauzielFehler(config.replace(/optimize\s*:\s*false/, 'optimize: true')).length).toBeGreaterThan(0);
  });

  it('@GS-001 ein Paketupdate verschiebt das Ziel nicht still', () => {
    // Das Ziel steht als Liste in der Datei (nicht als Vorgabe des Pakets), und Tailwind ist exakt festgenagelt
    const paket = JSON.parse(gelesen('package.json')) as { devDependencies: Record<string, string> };
    for (const name of ['tailwindcss', '@tailwindcss/vite']) {
      expect(paket.devDependencies[name], `${name} exakt festgenagelt`).toMatch(/^\d+\.\d+\.\d+$/);
    }
    expect(paket.devDependencies.tailwindcss).toBe(paket.devDependencies['@tailwindcss/vite']);
  });
});
