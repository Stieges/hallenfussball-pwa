/**
 * @ZM-222 Die Restzeit der Zeitstrafe ist auch im alten Browser sichtbar: ohne `color-mix` bekommt der Ring eine gültige,
 * deckende Spurfarbe (sonst verwirft der Browser die ganze Verlaufsangabe); im aktuellen Browser bleibt die bisherige Mischfarbe wörtlich.
 * jsdom verwirft `conic-gradient` und `color-mix` selbst, darum wird hier die Farbe geprüft, die der Baustein dem Kreis übergibt.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { LivePenaltyCircles } from '../LivePenaltyCircles';
import { monitorThemes } from '../../../design-tokens';
import { getContrastRatio } from '../../../design-tokens/display';
import { palette } from '../../../design-tokens/colors/palette';
import type { OeffentlicheZeitstrafen } from '../../../core/view';
import type { StrafKreisProps } from '../../ui/atoms/StrafKreis';

const uebergeben = vi.hoisted(() => ({
  farben: [] as Array<{ ring: string; spur: string; scheibe: string; text: string }>,
  anteile: [] as number[],
}));

vi.mock('../../ui/atoms/StrafKreis', () => ({
  StrafKreis: (props: StrafKreisProps): ReactElement => {
    uebergeben.farben.push(props.farben);
    uebergeben.anteile.push(props.anteil);
    return <span data-zeitstrafe={props.nummer ?? ''}>{props.nummer ?? ''}</span>;
  },
}));

const STRAFE: OeffentlicheZeitstrafen = {
  home: [],
  away: [{ id: 'a', nummer: 5, restMs: 90_000, dauerMs: 120_000, anteil: 0.75 }],
  steht: false,
};

/** Kastenfarben (Trikotfarben) aus der Palette */
const KAESTEN = [
  ['Weiß', palette.neutral[0]],
  ['Gelb', palette.jersey.yellow],
  ['Schwarz', palette.kit.black],
  ['Navy', palette.kit.navy],
  ['Blau', palette.kit.blue],
] as const;
/** Mindestkontrast für Nicht-Text (WCAG 1.4.11), die Projektgrenze (`needsContrastFrame`) */
const NICHT_TEXT = 3;
/**
 * Kästen, bei denen weder die Spur noch der Rand in Scheibenfarbe den Kreis mit 3 : 1 vom Kasten trennt (gemessen, nicht hingebogen; im
 * aktuellen Browser dieselbe Farbe, also derselbe Bestand): dunkel Spur 2,37 / 1,85 und Rand 1,18 / 1,09; hell Spur 1,68 / 1,11 und Rand 1,10 / 1,38.
 */
const OHNE_TRENNUNG: Record<keyof typeof monitorThemes, string[]> = { dark: ['Schwarz', 'Navy'], light: ['Weiß', 'Gelb'] };

function browserMit(farbMischung: boolean): void {
  vi.stubGlobal('CSS', { supports: (_eigenschaft: string, wert: string) => farbMischung || !wert.includes('color-mix') });
}

function zeige(thema: keyof typeof monitorThemes): { spur: string; ring: string; scheibe: string; nummer: string | null } {
  uebergeben.farben.length = 0;
  uebergeben.anteile.length = 0;
  const { container } = render(<LivePenaltyCircles side="away" zeitstrafen={STRAFE} themeColors={monitorThemes[thema]} />);
  const { spur, ring, scheibe } = uebergeben.farben[0];
  return { spur, ring, scheibe, nummer: container.querySelector('[data-zeitstrafe]')?.textContent ?? null };
}

afterEach(() => vi.unstubAllGlobals());

describe('@ZM-222 Zeitstrafen-Ring je Browser', () => {
  it.each(['dark', 'light'] as const)('@ZM-222 alter Browser (%s): Rückennummer da, Restzeit-Anteil übergeben, Spur ohne color-mix als deckender Hex-Wert', (thema) => {
    browserMit(false);
    const { spur, ring, scheibe, nummer } = zeige(thema);
    expect(nummer).toBe('5');
    expect(uebergeben.anteile).toEqual([0.75]);
    expect(spur).not.toContain('color-mix');
    expect(spur).toMatch(/^#[0-9a-f]{6}$/i);
    expect(ring).toBe(monitorThemes[thema].text);
    expect(scheibe).toBe(monitorThemes[thema].background);
  });

  it.each(['dark', 'light'] as const)('@ZM-222 alter Browser (%s): Ring und Spur unterscheiden sich auf jeder Kastenfarbe um mindestens 3 : 1', (thema) => {
    browserMit(false);
    const { spur, ring } = zeige(thema);
    // die Spur ist deckend, die Kastenfarbe scheint nicht durch: der Kontrast gilt für jeden Kasten gleich
    for (const [name] of KAESTEN) {
      expect({ name, kontrast: getContrastRatio(ring, spur) >= NICHT_TEXT }).toEqual({ name, kontrast: true });
    }
  });

  it.each(['dark', 'light'] as const)('@ZM-222 alter Browser (%s): vom Kasten trennt den Kreis die Spur oder, wo sie ihm gleicht, der Rand in Scheibenfarbe', (thema) => {
    browserMit(false);
    const { spur, scheibe } = zeige(thema);
    const ohne = KAESTEN.filter(([, kasten]) => getContrastRatio(spur, kasten) < NICHT_TEXT && getContrastRatio(scheibe, kasten) < NICHT_TEXT);
    expect(ohne.map(([name]) => name)).toEqual(OHNE_TRENNUNG[thema]);
  });

  it.each(['dark', 'light'] as const)('@ZM-222 aktueller Browser (%s): die bisherige Mischfarbe bleibt wörtlich', (thema) => {
    browserMit(true);
    const { text, background } = monitorThemes[thema];
    expect(zeige(thema).spur).toBe(`color-mix(in srgb, ${text} 22%, ${background})`);
  });
});
