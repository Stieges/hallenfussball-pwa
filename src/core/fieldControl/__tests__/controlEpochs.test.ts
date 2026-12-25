// @vitest-environment jsdom
/**
 * hf-l4sb: die gemerkte eigene Steuer-Epoche (@FU-037, @FU-038) – je Konto, Turnier und Feld; nie eine fremde Nummer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../../../constants/storage';
import {
  bindMatchToField,
  controlEpochFor,
  learnOwnEpoch,
  noteFieldControlState,
  reloadControlEpochsForTests,
  resetControlEpochsForTests,
} from '../controlEpochs';

const TOM = { accountId: 'tom', tournamentId: 'hallencup', field: 2 };
const mein = (epoch: number, field = 2) => ({ field, epoch, isMine: true });
const fremd = (epoch: number, field = 2) => ({ field, epoch, isMine: false });

function epoche(binding = TOM): number | null {
  bindMatchToField('spiel-15', binding);
  return controlEpochFor('spiel-15');
}

describe('gemerkte Steuer-Epoche', () => {
  beforeEach(() => {
    resetControlEpochsForTests();
    learnOwnEpoch('tom', 'hallencup', mein(3));
    reloadControlEpochsForTests();
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('@FU-038 gleiches Konto, Turnier und Feld: die Nummer übersteht das Neuladen', () => {
    expect(epoche()).toBe(3);
  });

  it.each([
    ['anderes Konto', { ...TOM, accountId: 'olli' }],
    ['anderes Turnier', { ...TOM, tournamentId: 'sommercup' }],
    ['anderes Feld', { ...TOM, field: 1 }],
  ])('%s: keine Epoche', (_name, binding) => {
    expect(epoche(binding)).toBeNull();
  });

  it('ohne Zuordnung zu einem Feld (Spielplan, Gast): keine Epoche', () => {
    expect(controlEpochFor('spiel-15')).toBeNull();
  });

  it.each([
    ['fremd', [fremd(4)]],
    ['frei', [{ field: 2, epoch: 4, isMine: false }]],
    ['nie gesteuert (nicht genannt)', []],
  ])('gelesener Stand: Feld %s → Nummer gelöscht', (_name, list) => {
    noteFieldControlState('tom', 'hallencup', list);
    reloadControlEpochsForTests();
    expect(epoche()).toBeNull();
  });

  it('@FU-038 Schreib-Antwort „anderes Gerät“ löscht nicht: sonst lehnte der Server ab, statt zur Klärung zu legen', () => {
    learnOwnEpoch('tom', 'hallencup', fremd(4));
    expect(epoche()).toBe(3);
  });

  it('eine überholte Antwort (kleinere Epoche) ändert nichts', () => {
    learnOwnEpoch('tom', 'hallencup', mein(5));
    noteFieldControlState('tom', 'hallencup', [fremd(4)]);
    noteFieldControlState('tom', 'hallencup', []);
    learnOwnEpoch('tom', 'hallencup', mein(4));
    expect(epoche()).toBe(5);
  });

  it.each(['kein json', 'null', '7', '{"2":"3"}', '{"2":-1}'])('kaputter Inhalt %s: keine Epoche, kein Wurf', (inhalt) => {
    localStorage.setItem(STORAGE_KEYS.fieldEpochs('tom', 'hallencup'), inhalt);
    expect(epoche()).toBeNull();
  });

  it('Speicher nimmt den neuen Wert nicht: in dieser Sitzung gilt er, der alte bleibt nicht liegen', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    learnOwnEpoch('tom', 'hallencup', mein(5));
    expect(epoche()).toBe(5);
    reloadControlEpochsForTests();
    expect(epoche()).toBeNull();
  });
});
