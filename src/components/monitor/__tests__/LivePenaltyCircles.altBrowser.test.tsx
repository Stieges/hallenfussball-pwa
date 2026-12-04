/**
 * @ZM-222 Die Restzeit der Zeitstrafe ist auch im alten Browser sichtbar: ohne `color-mix` bekommt der Ring eine gültige
 * Spurfarbe (sonst verwirft der Browser die ganze Verlaufsangabe); im aktuellen Browser bleibt die bisherige Mischfarbe wörtlich.
 * jsdom verwirft `conic-gradient` und `color-mix` selbst, darum wird hier die Farbe geprüft, die der Baustein dem Kreis übergibt.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { LivePenaltyCircles } from '../LivePenaltyCircles';
import { monitorThemes } from '../../../design-tokens';
import type { OeffentlicheZeitstrafen } from '../../../core/view';
import type { StrafKreisProps } from '../../ui/atoms/StrafKreis';

const uebergeben = vi.hoisted(() => ({ farben: [] as Array<{ ring: string; spur: string; scheibe: string; text: string }> }));

vi.mock('../../ui/atoms/StrafKreis', () => ({
  StrafKreis: (props: StrafKreisProps): ReactElement => {
    uebergeben.farben.push(props.farben);
    return <span data-zeitstrafe={props.nummer ?? ''}>{props.nummer ?? ''}</span>;
  },
}));

const STRAFE: OeffentlicheZeitstrafen = {
  home: [],
  away: [{ id: 'a', nummer: 5, restMs: 90_000, dauerMs: 120_000, anteil: 0.75 }],
  steht: false,
};

function browserMit(farbMischung: boolean): void {
  vi.stubGlobal('CSS', { supports: (_eigenschaft: string, wert: string) => farbMischung || !wert.includes('color-mix') });
}

function zeige(thema: keyof typeof monitorThemes): { spur: string; ring: string; scheibe: string; nummer: string | null } {
  uebergeben.farben.length = 0;
  const { container } = render(<LivePenaltyCircles side="away" zeitstrafen={STRAFE} themeColors={monitorThemes[thema]} />);
  const { spur, ring, scheibe } = uebergeben.farben[0];
  return { spur, ring, scheibe, nummer: container.querySelector('[data-zeitstrafe]')?.textContent ?? null };
}

afterEach(() => vi.unstubAllGlobals());

describe('@ZM-222 Zeitstrafen-Ring je Browser', () => {
  it.each(['dark', 'light'] as const)('@ZM-222 alter Browser (%s): Rückennummer da, Spur ohne color-mix, farbig und vom Grund unterscheidbar', (thema) => {
    browserMit(false);
    const { spur, ring, scheibe, nummer } = zeige(thema);
    expect(nummer).toBe('5');
    expect(spur).not.toContain('color-mix');
    expect(spur).toBe(monitorThemes[thema].progressTrack);
    expect(spur).not.toBe(scheibe);
    expect(spur).not.toBe(ring);
    expect(spur).toMatch(/^rgba\(/);
  });

  it.each(['dark', 'light'] as const)('@ZM-222 aktueller Browser (%s): die bisherige Mischfarbe bleibt wörtlich', (thema) => {
    browserMit(true);
    const { text, background } = monitorThemes[thema];
    expect(zeige(thema).spur).toBe(`color-mix(in srgb, ${text} 22%, ${background})`);
  });
});
