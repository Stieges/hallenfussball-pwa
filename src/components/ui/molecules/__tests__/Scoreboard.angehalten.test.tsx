/**
 * Scoreboard: angehaltene Uhr (PR-06). Gestrichelter Rahmen um Stand und Uhr, ohne Warnfarbe, nur bei Pause im laufenden Abschnitt;
 * Ansage „Uhr angehalten“ für Bildschirmleser. Die Texte kommen fertig im Modell (kein i18n im Baustein).
 * Szenarien: @AP-018 (Rahmen, Kontrast 3:1, ohne Warnfarbe), @AP-019 (nur im laufenden Abschnitt, Zeilen 2 bis 4), @AP-022 (Rahmen weg), @AP-023 (Ansage).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Scoreboard, type ScoreboardModel } from '../Scoreboard';
import { MIN_UI_CONTRAST, contrastRatio, readThemeTokens, resolveToken, type ThemeName } from '../../../../test/contrast';

const laeuft: ScoreboardModel = {
  badge: { kind: 'badge', state: 'live' }, links: { name: 'FC Nord', tore: 1 }, rechts: { name: 'SV Süd', tore: 0 },
  uhr: { rest: '2:48', gespielt: '3:12', label: 'Restzeit', unterzeile: 'Spielzeit 3:12', hervorgehoben: false, steht: false, schlussphase: false },
  abschnittText: '2. Halbzeit', hinweise: [], uhrAnsage: null,
  eintraegeWartenText: null, helferAnfragenText: null, ariaStand: 'FC Nord 1, SV Süd 0',
};
const steht: ScoreboardModel = {
  ...laeuft, uhrAnsage: 'Uhr angehalten',
  uhr: { ...laeuft.uhr!, steht: true, hervorgehoben: true, label: 'angehalten seit 0:23' },
};
const GROESSEN = ['compact', 'regular', 'wide'] as const;

describe.each(GROESSEN)('Scoreboard (%s): angehaltene Uhr', (size) => {
  it('@AP-018 die angehaltene Uhr trägt einen gestrichelten Rahmen um Stand und Uhr und daneben „angehalten seit 0:23“', () => {
    render(<Scoreboard model={steht} size={size} meldezeile={null} testId="scoreboard" />);
    const rahmen = screen.getByTestId('scoreboard-rahmen');
    expect(rahmen).toHaveAttribute('data-angehalten', 'true');
    expect(rahmen.className).toMatch(/angehalten/);
    expect(rahmen).toContainElement(screen.getByTestId('scoreboard-clock'));
    expect(rahmen).toContainElement(screen.getByTestId('scoreboard-box-links'));
    expect(screen.getByTestId('scoreboard-clock-label')).toHaveTextContent('angehalten seit 0:23');
  });

  it('@AP-018 der Rahmen ist keine Warnfarbe: die Uhr selbst trägt keinen eigenen Umriss in der Hervorhebungsfarbe', () => {
    render(<Scoreboard model={steht} size={size} meldezeile={null} testId="scoreboard" />);
    expect(screen.getByTestId('scoreboard-clock').style.outline).toBe('');
  });

  it('@AP-018 der Rahmen ändert die Maße nicht: kein Rand, kein Innenabstand (die Tafel springt nicht)', () => {
    render(<Scoreboard model={steht} size={size} meldezeile={null} testId="scoreboard" />);
    const rahmen = screen.getByTestId('scoreboard-rahmen');
    expect(rahmen.style.border).toBe('');
    expect(rahmen.style.padding).toBe('');
  });

  it('@AP-019 Gegenbeispiel (laufend, Halbzeitpause, noch nicht angepfiffen, beendet): ohne angehaltene Uhr steht kein Rahmen', () => {
    render(<Scoreboard model={laeuft} size={size} meldezeile={null} testId="scoreboard" />);
    const rahmen = screen.getByTestId('scoreboard-rahmen');
    expect(rahmen).toHaveAttribute('data-angehalten', 'false');
    expect(rahmen.className).not.toMatch(/angehalten/);
  });

  it('@AP-019 ohne Uhr (vor dem Anpfiff, „kein Spiel“) steht kein Rahmen', () => {
    render(<Scoreboard model={{ ...laeuft, uhr: null }} size={size} meldezeile={null} testId="scoreboard" />);
    expect(screen.getByTestId('scoreboard-rahmen')).toHaveAttribute('data-angehalten', 'false');
  });

  it('@AP-023 die Ansage „Uhr angehalten“ steht in einem Statusbereich für Bildschirmleser; ohne angehaltene Uhr ist er leer', () => {
    const { rerender } = render(<Scoreboard model={laeuft} size={size} meldezeile={null} testId="scoreboard" />);
    const ansage = screen.getByTestId('scoreboard-ansage');
    expect(ansage).toHaveAttribute('role', 'status');
    expect(ansage).toHaveAttribute('aria-live', 'polite');
    expect(ansage).toBeEmptyDOMElement();
    rerender(<Scoreboard model={steht} size={size} meldezeile={null} testId="scoreboard" />);
    expect(screen.getByTestId('scoreboard-ansage')).toHaveTextContent('Uhr angehalten');
  });

  it('@AP-023 die tickende Zeit „angehalten seit …“ liegt nicht im Statusbereich (sie wird nicht jede Sekunde vorgelesen)', () => {
    render(<Scoreboard model={steht} size={size} meldezeile={null} testId="scoreboard" />);
    expect(screen.getByTestId('scoreboard-ansage')).not.toContainElement(screen.getByTestId('scoreboard-clock-label'));
    expect(screen.getByTestId('scoreboard-clock')).not.toHaveAttribute('aria-live');
  });
});

describe('Rahmen der angehaltenen Uhr: Farbe und Kontrast', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/components/ui/molecules/Scoreboard.module.css'), 'utf8');
  const regel = /\.angehalten\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';

  it('@AP-018 der Rahmen ist gestrichelt und hat die Farbe der Bedien-Ränder (border-control), keine Warn- und keine Hervorhebungsfarbe', () => {
    expect(regel).toMatch(/dashed/);
    expect(regel).toMatch(/var\(--color-border-control\)/);
    expect(regel).not.toMatch(/scoreboard-highlight|warning|danger|error/);
    expect(regel).not.toMatch(/#[0-9a-f]{3,8}|rgba?\(/i);
  });

  it.each<ThemeName>(['dark', 'light', 'high-contrast'])('@AP-018 der Rahmen hat zum Grund der Tafel mindestens 3:1 Kontrast (WCAG 1.4.11), Darstellung %s', (thema) => {
    const tokens = readThemeTokens(thema);
    const rand = resolveToken(thema, tokens['--color-border-control']);
    const grund = resolveToken(thema, tokens['--color-scoreboard-bg']);
    expect(contrastRatio(rand, grund)).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
  });
});
