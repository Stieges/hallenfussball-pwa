/**
 * [App] @SL-267 Z. 2 (und Zusatz zu Z. 1): Setzen zwei Geräte dasselbe Spiel fort, gilt das zuerst Angekommene. Die Datenbank lehnt das zweite Fortsetzen mit
 * `INVALID_TRANSITION` und `detail.reason = ALREADY_CONTINUED` ab (Migration 20261213_001). Das Gerät zeigt dazu „schon fortgesetzt“, nicht den allgemeinen
 * Satz „passt nicht zum Spielablauf“. Gegenprobe: dieselbe Ablehnung ohne diesen Grund bleibt beim allgemeinen Satz. Echte Texte (DE), EN über die Schlüssel-Parität.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../../test/realDeI18n';
import type { RejectedEntry } from '../../../../core/match/client/matchCopy';
import { RejectedEntriesPanel } from '../RejectedEntriesPanel';
import { rejectionReasonKey } from '../rejectionText';
import deCommon from '../../../../i18n/locales/de/common.json';
import enCommon from '../../../../i18n/locales/en/common.json';
import deCockpit from '../../../../i18n/locales/de/cockpit.json';
import enCockpit from '../../../../i18n/locales/en/cockpit.json';

await initRealDeI18n();

const reopen = (detail?: unknown): RejectedEntry => ({
  event: { id: 'e-reopen', type: 'REOPEN', actor: 'helper', at: 1_000, section: null, clockMs: null, teamId: null, targetId: null, payload: {} },
  code: 'INVALID_TRANSITION',
  ...(detail !== undefined ? { detail } : {}),
  rejectedAt: 2_000,
});

describe('[App] @SL-267 Z. 2 Toms zweites Fortsetzen: „schon fortgesetzt“', () => {
  it('[App] @SL-267 Z. 2 Ollis Fortsetzen kam zuerst, Toms Gerät bekommt INVALID_TRANSITION mit ALREADY_CONTINUED → die Ablehnungsliste sagt „schon fortgesetzt“ und nennt das Spiel nicht als geändert', () => {
    render(<RejectedEntriesPanel entries={[reopen({ reason: 'ALREADY_CONTINUED' })]} onDismiss={() => undefined} />);
    const zeile = screen.getByTestId('outbox-rejected-item');
    expect(zeile).toHaveTextContent('Schon fortgesetzt: Das Spiel läuft bereits wieder, dieses Fortsetzen ändert nichts.');
    expect(zeile).not.toHaveTextContent('passt nicht zum aktuellen Spielablauf');
  });

  it('Zusatz zu @SL-267 Z. 1: Ollis Gerät (Leitung, steuert schon) bekommt dieselbe Ablehnung → derselbe Satz', () => {
    expect(rejectionReasonKey('INVALID_TRANSITION', { reason: 'ALREADY_CONTINUED' })).toBe('outbox.rejection.ALREADY_CONTINUED');
  });

  it('Gegenprobe: INVALID_TRANSITION ohne diesen Grund (oder mit anderem) bleibt beim allgemeinen Satz', () => {
    expect(rejectionReasonKey('INVALID_TRANSITION')).toBe('outbox.rejection.INVALID_TRANSITION');
    expect(rejectionReasonKey('INVALID_TRANSITION', { reason: 'SHOOTOUT_FINISHED' })).toBe('outbox.rejection.INVALID_TRANSITION');
    expect(rejectionReasonKey('FORBIDDEN_ACTOR', { reason: 'ALREADY_CONTINUED' })).toBe('outbox.rejection.FORBIDDEN_ACTOR');
  });

  it('EN/DE-Parität: beide Sprachen führen den Satz (Ablehnungsliste und Übernahme-Dialog)', () => {
    expect(enCommon.outbox.rejection.ALREADY_CONTINUED).toMatch(/^Already continued/);
    expect(deCommon.outbox.rejection.ALREADY_CONTINUED).toMatch(/^Schon fortgesetzt/);
    expect(enCockpit.steuer.schonFortgesetzt).toContain('{{number}}');
    expect(deCockpit.steuer.schonFortgesetzt).toContain('{{number}}');
  });
});
