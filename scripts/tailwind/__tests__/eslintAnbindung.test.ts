/**
 * Plan Schritt 4 (ohne eigene Kennung, Planinhalt zu @GS-003 und @GS-006): das ESLint-Plugin für Tailwind-Klassen ist genau in Version 4.11.0
 * eingebunden, nur für `*.tsx` unter `src`, mit der Eintrittsdatei, und `no-unknown-classes` bleibt aus (siehe Begründung in eslint.config.js).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const WURZEL = resolve(__dirname, '..', '..', '..');
const konfig = readFileSync(resolve(WURZEL, 'eslint.config.js'), 'utf8');
const paket = JSON.parse(readFileSync(resolve(WURZEL, 'package.json'), 'utf8')) as { devDependencies: Record<string, string> };

describe('ESLint-Anbindung der Tailwind-Klassen (Plan Schritt 4)', () => {
  it('das Plugin steht mit genau der Version 4.11.0 in den devDependencies (kein ^, kein ~)', () => {
    expect(paket.devDependencies['eslint-plugin-better-tailwindcss']).toBe('4.11.0');
  });

  it('die Regeln gelten für src/**/*.tsx ohne Tests und nutzen die Eintrittsdatei', () => {
    expect(konfig).toContain("files: ['src/**/*.tsx']");
    expect(konfig).toContain("entryPoint: 'src/styles/tailwind.css'");
    for (const regel of ['no-conflicting-classes', 'no-concatenated-classes', 'enforce-consistent-class-order', 'no-restricted-classes']) {
      expect(konfig).toContain(`'better-tailwindcss/${regel}'`);
    }
  });

  it('no-unknown-classes ist nicht aktiv (die 81 Bestandsklassen mit eigener Regel würden gemeldet)', () => {
    expect(konfig).not.toMatch(/'better-tailwindcss\/no-unknown-classes'\s*:/);
  });
});
