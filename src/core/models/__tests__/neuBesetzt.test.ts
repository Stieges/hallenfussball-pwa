/**
 * @TM-165 (Record Turniermodi): Die Marke „neu besetzt“ steht bis zum Anpfiff und nur bei Turnierleitung und Helfern.
 * Gegenbeispiel @EK-017: ohne `reassigned_at` des Servers keine Marke.
 */
import { describe, it, expect } from 'vitest';
import { istNeuBesetztMarkiert } from '../neuBesetzt';

const GESETZT = '2026-11-14T14:19:00.000Z';

describe('@TM-165 istNeuBesetztMarkiert', () => {
  it('Finale nach einer Korrektur neu besetzt und nicht angepfiffen → markiert', () => {
    expect(istNeuBesetztMarkiert({ reassignedAt: GESETZT, matchStatus: 'scheduled' })).toBe(true);
  });

  it('ohne Status (neues Spiel, Altbestand) gilt das Spiel als nicht angepfiffen → markiert', () => {
    expect(istNeuBesetztMarkiert({ reassignedAt: GESETZT })).toBe(true);
  });

  it('@EK-017 Gegenbeispiel: ohne reassigned_at keine Marke', () => {
    expect(istNeuBesetztMarkiert({ matchStatus: 'scheduled' })).toBe(false);
    expect(istNeuBesetztMarkiert({ reassignedAt: undefined, matchStatus: 'scheduled' })).toBe(false);
  });

  it('„wartet auf das Vorspiel“ ist nicht angepfiffen → markiert', () => {
    expect(istNeuBesetztMarkiert({ reassignedAt: GESETZT, matchStatus: 'waiting' })).toBe(true);
  });

  it.each(['running', 'paused', 'finished', 'skipped'] as const)('nach dem Anpfiff (%s) zeigt kein Gerät mehr „neu besetzt“', (matchStatus) => {
    expect(istNeuBesetztMarkiert({ reassignedAt: GESETZT, matchStatus })).toBe(false);
  });
});
