/**
 * @ZP-109: „Und solange ein Blatt über dem Spielplan offen ist (Blatt eines Spiels, „Aktionen“, Filter), steht die schwebende Taste nicht;
 * sie verdeckt nie eine Taste des Blatts“. Die Blätter sind hier die echten Bausteine der App (ActionSheet: Blatt eines Spiels;
 * BottomSheet: Filter-Blatt); die Karte gilt als aus dem Bild gescrollt (Attrappe des IntersectionObserver).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { ActionSheet } from '../../../../components/ui/molecules/ActionSheet';
import { BottomSheet } from '../../../../components/ui/BottomSheet';
import { JumpToLiveButton } from '../JumpToLiveButton';

await initRealDeI18n();

let melde: (inView: boolean) => void = () => undefined;

class AttrappeBeobachter {
  constructor(private readonly callback: IntersectionObserverCallback) {
    melde = (inView) => this.callback([{ isIntersecting: inView } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
  observe(): void { /* die Attrappe meldet nur auf Zuruf */ }
  disconnect(): void { melde = () => undefined; }
}

const TARGET = 'schedule-current-card-m5';
const nichts = (): void => undefined;

function Seite({ spiel = false, filter = false }: { spiel?: boolean; filter?: boolean }) {
  return (
    <>
      <div data-testid={TARGET} tabIndex={-1} />
      <JumpToLiveButton targetId={TARGET} />
      <ActionSheet isOpen={spiel} onClose={nichts} title="Spiel 1" closeLabel="Schließen" items={[{ id: 'protocol', label: 'Protokoll ansehen', testId: 'p', onSelect: nichts }]} />
      <BottomSheet isOpen={filter} onClose={nichts} title="Filter">Inhalt</BottomSheet>
    </>
  );
}

const taste = () => screen.queryByTestId('schedule-jump-to-live');
const ausDemBild = () => act(() => { melde(false); });

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', AttrappeBeobachter);
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 400 });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('@ZP-109 schwebende Taste bei offenem Blatt', () => {
  it.each([['Blatt eines Spiels', { spiel: true }], ['Filter-Blatt', { filter: true }]])('@ZP-109 %s offen: keine Taste; geschlossen: wieder da', (_name, offen) => {
    const { rerender } = render(<Seite />);
    ausDemBild();
    expect(taste()).not.toBeNull();
    rerender(<Seite {...offen} />);
    expect(taste()).toBeNull();
    rerender(<Seite />);
    expect(taste()).not.toBeNull();
  });

  it('@ZP-109 zwei Blätter übereinander: erst wenn beide zu sind, steht die Taste wieder', () => {
    const { rerender } = render(<Seite />);
    ausDemBild();
    rerender(<Seite spiel filter />);
    rerender(<Seite filter />);
    expect(taste()).toBeNull();
    rerender(<Seite />);
    expect(taste()).not.toBeNull();
  });

  it('@ZP-109 die Karte rückt erst bei offenem Blatt aus dem Bild: die Taste steht trotzdem erst nach dem Schließen', () => {
    const { rerender } = render(<Seite />);
    rerender(<Seite spiel />);
    ausDemBild();
    expect(taste()).toBeNull();
    rerender(<Seite />);
    expect(taste()).not.toBeNull();
  });

  it('@ZP-109 Gegenbeispiel: Blatt zu, Karte im Bild: keine Taste', () => {
    const { rerender } = render(<Seite />);
    rerender(<Seite spiel />);
    rerender(<Seite />);
    expect(taste()).toBeNull();
  });
});
