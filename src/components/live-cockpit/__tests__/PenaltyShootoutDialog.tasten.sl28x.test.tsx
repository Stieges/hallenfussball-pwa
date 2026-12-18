/**
 * @SL-282, @SL-283, @SL-284, @SL-286 [App]: Tasten im offenen Strafstoß-Dialog (T/Enter, D, Nummer + Enter, Strg/Cmd+Z, Esc), Hinweise nur mit Maus.
 * Gherkin: docs/anforderungen/2026-10-02_spiel-leiten.md.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { MausMediaQueryList } from '../../../test/mausMediaQueryList';
import { PenaltyShootoutDialog } from '../components/Tiebreaker/PenaltyShootoutDialog';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

const matchMediaAlt = window.matchMedia;
afterEach(() => { window.matchMedia = matchMediaAlt; });

function zeige(extra: { tasten?: boolean; maus?: boolean } = {}) {
  if (extra.maus) { window.matchMedia = (q: string) => new MausMediaQueryList(q); }
  const onCancel = vi.fn();
  const onRecordShot = vi.fn();
  render(<PenaltyShootoutDialog homeTeamName="FC Nord" awayTeamName="SC Ost" tasten={extra.tasten ?? true} onRecordShot={onRecordShot} onFinish={vi.fn()} onCancel={onCancel} />);
  return { onCancel, onRecordShot, user: userEvent.setup() };
}
const zustand = (id: string): string | null => screen.getByTestId(id).getAttribute('data-state');

describe('@SL-282 [App] Im Strafstoß-Dialog erfasst Olli einen Schuss per Taste', () => {
  it('@SL-282 Zeile „T“: T, 7, Enter → Treffer für FC Nord mit Nr. 7; als Nächstes ist SC Ost am Schuss', async () => {
    const { user, onRecordShot } = zeige();
    await user.keyboard('t7{Enter}');
    expect(onRecordShot).toHaveBeenCalledExactlyOnceWith('home', true, 7);
    expect(zustand('penalty-shot-1-home')).toBe('scored');
    expect(screen.getByTestId('penalty-shot-1-home-nr')).toHaveTextContent('7');
    expect(zustand('penalty-shot-1-away')).toBe('current');
  });
  it('@SL-282 Zeile „Enter“: Enter, 7, Enter → Treffer für FC Nord mit Nr. 7 (Enter auf dem fokussierten TOR löst keinen zweiten Schuss aus)', async () => {
    const { user, onRecordShot } = zeige();
    await user.keyboard('{Enter}7{Enter}');
    expect(onRecordShot).toHaveBeenCalledExactlyOnceWith('home', true, 7);
    expect(zustand('penalty-shot-1-home')).toBe('scored');
    expect(zustand('penalty-shot-1-away')).toBe('current');
  });
  it('@SL-282 Zeile „D“: D, 7, Enter → Fehlschuss für FC Nord mit Nr. 7; als Nächstes ist SC Ost am Schuss', async () => {
    const { user, onRecordShot } = zeige();
    await user.keyboard('d7{Enter}');
    expect(onRecordShot).toHaveBeenCalledExactlyOnceWith('home', false, 7);
    expect(zustand('penalty-shot-1-home')).toBe('missed');
    expect(screen.getByTestId('penalty-shot-1-home-nr')).toHaveTextContent('7');
    expect(zustand('penalty-shot-1-away')).toBe('current');
  });
  it('@SL-282 vor dem Enter steht noch nichts in der Punktreihe; die wartende Nummer ist sichtbar', async () => {
    const { user, onRecordShot } = zeige();
    await user.keyboard('t7');
    expect(onRecordShot).not.toHaveBeenCalled();
    expect(zustand('penalty-shot-1-home')).toBe('current');
    expect(screen.getByTestId('penalty-shooter-number')).toHaveValue('7');
    expect(screen.getByTestId('penalty-nummer-hinweis')).toHaveTextContent('Treffer – Nummer eingeben'); // nur für Vorleser, kein sichtbarer Hinweistext
  });
});

describe('@SL-282 [App] Enter auf dem fokussierten „Tor“ löst nur einmal aus (N1)', () => {
  it('@SL-282 Enter auf „Tor“ ist verhindert: kein nativer Klick, es entsteht kein Schuss vor der Nummer', async () => {
    const { onRecordShot } = zeige();
    const tor = screen.getByTestId('penalty-shot-scored');
    tor.focus();
    const ereignis = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    tor.dispatchEvent(ereignis);
    expect(ereignis.defaultPrevented).toBe(true);
    expect(onRecordShot).not.toHaveBeenCalled();
  });
});

describe('@SL-283 [App] Ohne Nummer bestätigt Olli mit einem leeren Enter', () => {
  it('@SL-283 SC Ost ist am Schuss: D und danach Enter ohne Ziffer → Fehlschuss ohne Nummer', async () => {
    const { user, onRecordShot } = zeige();
    await user.keyboard('t7{Enter}'); // FC Nord, damit SC Ost am Schuss ist
    await user.keyboard('d{Enter}');
    expect(onRecordShot).toHaveBeenLastCalledWith('away', false, undefined);
    expect(zustand('penalty-shot-1-away')).toBe('missed');
    expect(screen.queryByTestId('penalty-shot-1-away-nr')).toBeNull();
  });
});

describe('@SL-284 [App] Strg/Cmd+Z korrigiert den letzten Schuss', () => {
  it.each([['Strg', '{Control>}z{/Control}'], ['Cmd', '{Meta>}z{/Meta}']])('@SL-284 %s+Z nimmt den letzten Schuss zurück, FC Nord ist wieder am Schuss, frühere bleiben', async (_n, folge) => {
    const { user } = zeige();
    await user.keyboard('t3{Enter}');
    await user.keyboard('d{Enter}');
    await user.keyboard('t7{Enter}');
    await user.keyboard(folge);
    expect(zustand('penalty-shot-2-home')).toBe('current');
    expect(screen.queryByTestId('penalty-shot-2-home-nr')).toBeNull();
    expect(zustand('penalty-shot-1-home')).toBe('scored');
    expect(zustand('penalty-shot-1-away')).toBe('missed');
  });
  it('@SL-284 Gegenbeispiel: ohne erfassten Schuss tut Strg+Z nichts', async () => {
    const { user } = zeige();
    await user.keyboard('{Control>}z{/Control}');
    expect(zustand('penalty-shot-1-home')).toBe('current');
  });
});

describe('@SL-281 [App] Esc schließt den Dialog ohne Rückfrage', () => {
  it('@SL-281 Esc ruft das Schließen auf, Schüsse bleiben (Zustand liegt bei der Fläche)', async () => {
    const { user, onCancel } = zeige();
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('@SL-282 [App] Tasten-Chips „Enter“ und „Esc“ im Nummernfeld', () => {
  it('@SL-282 mit Maus und Tasten an: erst nach T/D stehen „Enter“ und „Esc“ im Nummernfeld, mit Hover-Erklärung; nach dem Schuss sind sie weg', async () => {
    const { user } = zeige({ maus: true });
    expect(screen.queryByTestId('penalty-taste-enter')).toBeNull();
    await user.keyboard('t');
    expect(screen.getByTestId('penalty-taste-enter')).toHaveTextContent('Enter');
    expect(screen.getByTestId('penalty-taste-esc')).toHaveTextContent('Esc');
    expect(screen.getByTestId('penalty-taste-enter').closest('[title]')).toHaveAttribute('title', 'Enter: Nummer übernehmen · Esc: ohne Nummer');
    await user.keyboard('{Enter}');
    expect(screen.queryByTestId('penalty-taste-enter')).toBeNull();
  });
  it('@SL-282 Gegenbeispiel: ohne feinen Zeiger (Handy/Tablet) keine Chips, die Vorleser-Zeile bleibt', async () => {
    const { user } = zeige({ maus: false });
    await user.keyboard('d');
    expect(screen.queryByTestId('penalty-taste-enter')).toBeNull();
    expect(screen.getByTestId('penalty-nummer-hinweis')).toHaveTextContent('Fehlschuss – Nummer eingeben');
  });
  it('@SL-282 Gegenbeispiel: Schalter aus (keine Tasten): nie Chips', async () => {
    const { user } = zeige({ maus: true, tasten: false });
    await user.keyboard('t');
    expect(screen.queryByTestId('penalty-taste-enter')).toBeNull();
  });
  it('@SL-282 kein sichtbarer Hinweistext nach T/D: die Statuszeile ist nur für Vorleser (außerhalb des Bilds geklippt)', async () => {
    const { user } = zeige({ maus: true });
    await user.keyboard('t');
    expect(screen.getByTestId('penalty-nummer-hinweis')).toHaveStyle({ position: 'absolute', overflow: 'hidden' });
  });
});

describe('@SL-287 [App] Esc bei wartender Nummer verwirft nur die Nummer', () => {
  it('@SL-287 T, 7, Esc → Treffer für FC Nord ohne Nummer; der Dialog bleibt offen (kein Schließen), SC Ost ist am Schuss', async () => {
    const { user, onRecordShot, onCancel } = zeige();
    await user.keyboard('t7{Escape}');
    expect(onRecordShot).toHaveBeenCalledExactlyOnceWith('home', true, undefined);
    expect(onCancel).not.toHaveBeenCalled();
    expect(zustand('penalty-shot-1-home')).toBe('scored');
    expect(screen.queryByTestId('penalty-shot-1-home-nr')).toBeNull();
    expect(zustand('penalty-shot-1-away')).toBe('current');
    expect(screen.getByTestId('penalty-shooter-number')).toHaveValue('');
  });
  it('@SL-287 Gegenbeispiel (@SL-281): Esc ohne wartende Nummer schließt den Dialog, es entsteht kein Schuss', async () => {
    const { user, onRecordShot, onCancel } = zeige();
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onRecordShot).not.toHaveBeenCalled();
  });
  it('@SL-287 Gegenbeispiel (Schalter aus): Esc schließt, weil keine Taste eine Nummer erwartet', async () => {
    const { user, onCancel, onRecordShot } = zeige({ tasten: false });
    await user.keyboard('t7{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onRecordShot).not.toHaveBeenCalled();
  });
});

describe('@SL-286 [App] Hinweise und Schalter', () => {
  it('@SL-286 mit Maus: „Tor“ trägt T und Enter, „Daneben“ trägt D als Hinweis (aria-keyshortcuts)', () => {
    zeige({ maus: true });
    expect(screen.getByTestId('penalty-taste-tor')).toHaveTextContent('T');
    expect(screen.getByTestId('penalty-taste-daneben')).toHaveTextContent('D');
    expect(screen.getByTestId('penalty-shot-scored')).toHaveAttribute('aria-keyshortcuts', 'T Enter');
    expect(screen.getByTestId('penalty-shot-missed')).toHaveAttribute('aria-keyshortcuts', 'D');
  });
  it('@SL-286 Gegenbeispiel: nur mit Fingerberührung (kein feiner Zeiger) keine Hinweise', () => {
    zeige({ maus: false });
    expect(screen.queryByTestId('penalty-taste-tor')).toBeNull();
    expect(screen.queryByTestId('penalty-taste-daneben')).toBeNull();
  });
  it('@SL-286 Schalter aus: keine Hinweise und keine dieser Tasten wirkt; Esc schließt weiter', async () => {
    const { user, onRecordShot, onCancel } = zeige({ maus: true, tasten: false });
    expect(screen.queryByTestId('penalty-taste-tor')).toBeNull();
    expect(screen.getByTestId('penalty-shot-scored')).not.toHaveAttribute('aria-keyshortcuts');
    await user.keyboard('d7'); // Enter bliebe auf dem fokussierten Knopf ein gewöhnlicher Knopfdruck (Tastatur-Bedienbarkeit), darum ohne Enter
    expect(screen.getByTestId('penalty-nummer-hinweis')).toBeEmptyDOMElement();
    expect(screen.getByTestId('penalty-shooter-number')).toHaveValue('');
    expect(onRecordShot).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
  it.each([['Enter', '{Enter}'], ['Leertaste', ' ']])('@SL-286 Schalter aus: %s auf der markierten Taste „Tor“ wirkt weiter wie ein Klick (Treffer ohne Nummer)', async (_n, taste) => {
    const { user, onRecordShot } = zeige({ tasten: false });
    expect(screen.getByTestId('penalty-shot-scored')).toHaveFocus();
    await user.keyboard(taste);
    expect(onRecordShot).toHaveBeenCalledExactlyOnceWith('home', true, undefined);
  });
  it('@SL-286 Schalter aus: Enter auf der markierten Taste „Daneben“ wirkt wie ein Klick (Fehlschuss)', async () => {
    const { user, onRecordShot } = zeige({ tasten: false });
    await user.tab();
    expect(screen.getByTestId('penalty-shot-missed')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onRecordShot).toHaveBeenCalledExactlyOnceWith('home', false, undefined);
  });
});
