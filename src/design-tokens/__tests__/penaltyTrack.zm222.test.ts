import { describe, expect, it } from 'vitest';
import { displayLayout, mixHex, monitorThemes } from '..';

describe('@ZM-222 Spur des Zeitstrafen-Rings: ein Anteil, zwei Schreibweisen', () => {
  it('@ZM-222 Prozentangabe für color-mix und Zahl für mixHex stammen aus demselben Anteil', () => {
    const L = displayLayout.scoreArea;
    expect(L.penaltyTrackMix).toBe('22%');
    expect(L.penaltyTrackShare).toBe(0.22);
  });

  it('@ZM-222 der Ersatz in JS rechnet dieselbe Farbe wie color-mix im aktuellen Browser (gemessen: dunkel 68/74/89, hell 195/200/207)', () => {
    const L = displayLayout.scoreArea;
    expect(mixHex(monitorThemes.dark.background, monitorThemes.dark.text, L.penaltyTrackShare).toLowerCase()).toBe('#444a59');
    expect(mixHex(monitorThemes.light.background, monitorThemes.light.text, L.penaltyTrackShare).toLowerCase()).toBe('#c3c8cf');
  });
});
