/**
 * Das Zeichen der Verbindung im Kopf des Arbeitsplatzes (Ebene „UI“), aus dem Gherkin von @AB-048, @AB-046 Zeile 1 und @AB-062 Zeile 2
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md). Netz, Ausgang und Verbinden-Versuch sind ersetzt; der Baustein `VerbindungsStatus` ist echt.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { ArbeitsplatzVerbindung } from '../ArbeitsplatzVerbindung';

vi.unmock('i18next');
vi.unmock('react-i18next');

const welt = vi.hoisted(() => ({ online: true, wartend: 0, blockiert: false, laeuft: false, verbinde: vi.fn() }));
vi.mock('../../../hooks/useOnlineStatus', () => ({ useOnlineStatus: () => ({ isOnline: welt.online, wasOffline: false }) }));
vi.mock('../../match-engine/useEngineOutboxSummary', () => ({ useEngineOutboxSummary: () => ({ pendingCount: welt.wartend, sendBlocked: welt.blockiert }) }));
vi.mock('../../match-engine/useVerbindenVersuch', () => ({ useVerbindenVersuch: () => ({ verbinde: welt.verbinde, laeuft: welt.laeuft }) }));

beforeAll(async () => { await initRealDeI18n(); });
beforeEach(() => { welt.online = true; welt.wartend = 0; welt.blockiert = false; welt.laeuft = false; welt.verbinde.mockReset(); });

const zeichen = (): HTMLElement => screen.getByTestId('arbeitsplatz-verbindung');

describe('@AB-048 Das Gerät zeigt, ob alles gespeichert ist, und bietet bei fehlendem Netz „Verbinden“ an [UI]', () => {
  it('@AB-048 Zeile 1 [UI] das Netz ist da, alles übertragen: „gespeichert“, kein Knopf', () => {
    render(<ArbeitsplatzVerbindung turnierId="t1" />);
    expect(zeichen()).toHaveTextContent('gespeichert');
    expect(zeichen()).toHaveAttribute('data-status', 'online');
    expect(screen.queryByTestId('arbeitsplatz-verbindung-verbinden')).toBeNull();
  });

  it('@AB-048 Zeile 2 [UI] das Netz fehlt seit 2 Minuten: „Keine Verbindung – wird nachgereicht“ in Warnfarbe (Zustand „offline“)', () => {
    welt.online = false;
    render(<ArbeitsplatzVerbindung turnierId="t1" />);
    expect(zeichen()).toHaveTextContent('Keine Verbindung – wird nachgereicht');
    expect(zeichen()).toHaveAttribute('data-status', 'offline');
  });

  it('@AB-048 Zeile 3 [UI] das Netz fehlt und 3 Einträge warten: „Offline“, „3 Einträge warten“ und „Verbinden“; ein Tipp versucht es sofort, währenddessen „Verbinde …“', () => {
    welt.online = false;
    welt.wartend = 3;
    const { rerender } = render(<ArbeitsplatzVerbindung turnierId="t1" />);
    expect(zeichen()).toHaveTextContent('Offline');
    expect(screen.getByTestId('arbeitsplatz-verbindung-wartend')).toHaveTextContent('3 Einträge warten');
    fireEvent.click(screen.getByTestId('arbeitsplatz-verbindung-verbinden'));
    expect(welt.verbinde).toHaveBeenCalledTimes(1);
    welt.laeuft = true;
    rerender(<ArbeitsplatzVerbindung turnierId="t1" />);
    expect(screen.getByTestId('arbeitsplatz-verbindung-verbinden')).toHaveTextContent('Verbinde …');
  });

  it('@AB-048 Zeile 4 [UI] das Netz kommt zurück: solange noch Einträge unterwegs sind, steht „Wird übertragen …“, erst wenn alles nachgereicht ist, wieder „gespeichert“', () => {
    welt.online = false;
    welt.wartend = 3;
    const { rerender } = render(<ArbeitsplatzVerbindung turnierId="t1" />);
    expect(zeichen()).toHaveAttribute('data-status', 'offline');
    welt.online = true; // Netz zurück, die 3 Einträge sind noch unterwegs
    rerender(<ArbeitsplatzVerbindung turnierId="t1" />);
    expect(zeichen()).toHaveTextContent('Wird übertragen …');
    expect(zeichen()).not.toHaveTextContent('gespeichert');
    welt.wartend = 0; // alles nachgereicht
    rerender(<ArbeitsplatzVerbindung turnierId="t1" />);
    expect(zeichen()).toHaveTextContent('gespeichert');
    expect(zeichen()).toHaveAttribute('data-status', 'online');
  });

  it('@AB-048 Zeile 5 [UI] das Netz ist da, Einträge sind noch unterwegs: ruhig „Wird übertragen …“ ohne Warnfarbe (Zustand „online“), ohne Knopf, nicht „gespeichert“', () => {
    welt.wartend = 2;
    render(<ArbeitsplatzVerbindung turnierId="t1" />);
    expect(zeichen()).toHaveTextContent('Wird übertragen …');
    expect(zeichen()).not.toHaveTextContent('gespeichert');
    expect(zeichen()).toHaveAttribute('data-status', 'online'); // der Warnzustand heißt „offline“
    expect(screen.queryByTestId('arbeitsplatz-verbindung-verbinden')).toBeNull();
  });
});

describe('@AB-046 / @AB-062 Das Zeichen begleitet den Stand vom Gerät [UI]', () => {
  it('@AB-046 Zeile 1 [UI] das Gerät kennt das Turnier, das Netz antwortet noch nicht: den Stand vom Gerät mit dem Zeichen „gespeichert“', () => {
    render(<ArbeitsplatzVerbindung turnierId="t1" />);
    expect(zeichen()).toHaveTextContent('gespeichert');
  });

  it('@AB-062 Zeile 2 [UI] der Server antwortet mit einem Fehler (das Netz selbst steht): das Zeichen sagt „Keine Verbindung – wird nachgereicht“, nicht „gespeichert“', () => {
    render(<ArbeitsplatzVerbindung turnierId="t1" serverAntwortetNicht />);
    expect(zeichen()).toHaveTextContent('Keine Verbindung – wird nachgereicht');
    expect(zeichen()).not.toHaveTextContent('gespeichert');
  });
});
