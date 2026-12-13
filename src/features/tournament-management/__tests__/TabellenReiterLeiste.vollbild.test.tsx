/**
 * @OB-092 – Die Taste „Vollbild“ der Gesamtplatzierung verdeckt nichts (Ebene Komponente). Aus dem Gherkin: die Taste steht in der
 * Leiste mit „Tabelle“, „Gesamtplatzierung“ und „Endstand“; sie schwebt nicht; nach dem Tippen heißt sie „Vollbild beenden“ (an
 * derselben Stelle); in „Tabelle“ und „Endstand“ gibt es sie nicht. Die Geräte-Beispielzeilen prüft Playwright
 * (`tests/e2e/flows/tabellen-vollbild-taste.spec.ts`), weil Maße und Überdeckung im Browser entstehen.
 */
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TabellenReiterLeiste } from '../TabellenReiterLeiste';
import type { TabellenAnsicht } from '../tabellenAnsicht';
import { i18nWrapper } from '../standings/__tests__/tieTestKit';

vi.unmock('i18next');
vi.unmock('react-i18next');

function Probe({ start, onToggle }: { start: TabellenAnsicht; onToggle?: () => void }): React.ReactElement {
  const [view, setView] = useState<TabellenAnsicht>(start);
  const [full, setFull] = useState(false);
  return (
    <TabellenReiterLeiste
      viewMode={view} onSelect={setView} singleTable finished={false} isMobile={false}
      isFullscreen={full} onToggleFullscreen={() => { setFull((v) => !v); onToggle?.(); }}
    />
  );
}

async function zeige(start: TabellenAnsicht, lng: 'de' | 'en' = 'de'): Promise<void> {
  const Wrapper = await i18nWrapper(lng);
  render(<Wrapper><Probe start={start} /></Wrapper>);
}

describe('@OB-092 Taste „Vollbild“ der Gesamtplatzierung', () => {
  it('Komponente: steht in der Leiste der Reiter und schwebt nicht (kein position: fixed)', async () => {
    await zeige('ranking');
    const taste = screen.getByTestId('tabellen-vollbild');
    const leiste = screen.getByTestId('tabellen-reiter-leiste');
    expect(leiste).toContainElement(taste);
    for (const name of ['Tabelle', 'Gesamtplatzierung', 'Endstand'] as const) {
      expect(leiste).toContainElement(screen.getByRole('button', { name }));
    }
    expect(taste).toHaveAccessibleName('Vollbild');
    expect(getComputedStyle(taste).position).not.toBe('fixed');
    expect(taste.style.minHeight).toBe('var(--touch-target-minimum)');
  });

  it('Komponente: nur die gültige Beschriftung ist sichtbar, die andere bleibt in beiden Zuständen unsichtbar', async () => {
    await zeige('ranking');
    expect(screen.getByText('Vollbild', { selector: 'span' })).toBeVisible();
    expect(screen.getByText('Vollbild beenden', { selector: 'span' })).not.toBeVisible();
    await userEvent.click(screen.getByTestId('tabellen-vollbild'));
    expect(screen.getByText('Vollbild beenden', { selector: 'span' })).toBeVisible();
    expect(screen.getByText('Vollbild', { selector: 'span' })).not.toBeVisible();
  });

  it('Komponente: nach dem Tippen heißt sie „Vollbild beenden“ (EN „Exit fullscreen“), bleibt dieselbe Taste in derselben Leiste', async () => {
    await zeige('ranking');
    const taste = screen.getByTestId('tabellen-vollbild');
    await userEvent.click(taste);
    expect(screen.getByTestId('tabellen-vollbild')).toBe(taste);
    expect(taste).toHaveAccessibleName('Vollbild beenden');
    expect(screen.getByTestId('tabellen-reiter-leiste')).toContainElement(taste);
  });

  it('Komponente: englisch heißt sie „Fullscreen“ und danach „Exit fullscreen“', async () => {
    await zeige('ranking', 'en');
    const taste = screen.getByTestId('tabellen-vollbild');
    expect(taste).toHaveAccessibleName('Fullscreen');
    await userEvent.click(taste);
    expect(taste).toHaveAccessibleName('Exit fullscreen');
  });

  it('Komponente: in „Tabelle“ und „Endstand“ gibt es die Taste nicht, in „Gesamtplatzierung“ schon', async () => {
    await zeige('groups');
    expect(screen.queryByTestId('tabellen-vollbild')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Gesamtplatzierung' }));
    expect(screen.getByTestId('tabellen-vollbild')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Endstand' }));
    expect(screen.queryByTestId('tabellen-vollbild')).toBeNull();
  });
});
