/**
 * @W3-028 Ebene Komponente: Im freien Farbwähler (echtes react-colorful) bleibt der Farbton, wenn nach dem Farbton-Regler die Farbfläche
 * angeklickt wird. Das Elternteil gibt den gespeicherten Wert erst verzögert zurück (gespeichert wird beim Loslassen), so wie im Reiter „Teams“.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, act } from '@testing-library/react';
import { useState } from 'react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../test/realDeI18n';
import { TeamColorField } from '../components/TeamColorField';

await initRealDeI18n();

const SPEICHER_VERZOEGERUNG_MS = 100;

function Eltern({ gespeichert }: { gespeichert: (c: string | undefined) => void }) {
  const [wert, setWert] = useState<string | undefined>('#C62828');
  return (
    <TeamColorField
      value={wert}
      onCommit={(c) => {
        gespeichert(c);
        setTimeout(() => setWert(c), SPEICHER_VERZOEGERUNG_MS);
      }}
    />
  );
}

function messen(el: Element, breite: number, hoehe: number) {
  el.getBoundingClientRect = () => ({ left: 0, top: 0, right: breite, bottom: hoehe, width: breite, height: hoehe, x: 0, y: 0, toJSON: () => ({}) });
}

function klick(el: Element | null, links: number, oben: number) {
  const ziel = el as HTMLElement;
  fireEvent.mouseDown(ziel, { clientX: links, clientY: oben, pageX: links, pageY: oben, buttons: 1 });
  fireEvent.mouseUp(ziel, { clientX: links, clientY: oben, buttons: 0 });
  fireEvent.pointerUp(ziel);
}

beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); });
afterEach(() => { vi.useRealTimers(); });

describe('@W3-028 Komponente: Farbton ändern, dann Fläche anklicken', () => {
  it('Hellblau: der Farbton aus dem ersten Klick bleibt beim Klick auf die Fläche erhalten', () => {
    const gespeichert = vi.fn();
    const { container } = render(<Eltern gespeichert={gespeichert} />);
    fireEvent.click(container.querySelector('button[aria-haspopup="true"]')!);
    const regler = container.querySelector('.react-colorful__hue .react-colorful__interactive');
    const flaeche = container.querySelector('.react-colorful__saturation .react-colorful__interactive');
    messen(regler!, 200, 24);
    messen(flaeche!, 200, 150);
    // Hellblau #4FC3F7 liegt bei Farbton 199° (55 % der Breite), Sättigung 68 %, Helligkeit 97 %
    klick(regler, 200 * 0.553, 12);
    klick(flaeche, 200 * 0.68, 150 * 0.03);
    act(() => { vi.advanceTimersByTime(SPEICHER_VERZOEGERUNG_MS * 3); });
    const letzte = gespeichert.mock.calls.at(-1)?.[0] as string;
    expect(letzte).toBeDefined();
    expect(parseInt(letzte.slice(1, 3), 16), `Rotanteil ${letzte}`).toBeLessThan(0xA0);
    expect(parseInt(letzte.slice(5, 7), 16), `Blauanteil ${letzte}`).toBeGreaterThan(0xD0);
  });
});
