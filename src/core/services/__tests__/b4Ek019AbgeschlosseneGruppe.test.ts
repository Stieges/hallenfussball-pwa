/**
 * B4 (hf-xos.4) @EK-019 „In einer abgeschlossenen Gruppe korrigiert Olli direkt, ohne die Gruppe wieder zu öffnen“ (`2026-10-02_ergebnisse-korrigieren.md`),
 * Ebene [Kern] (lokale Besetzung, Zwilling des Servers; die Server-Seite deckt group-completion-check.sh RT-9 @TM-071 ab).
 * Gherkin: Gruppe A ist abgeschlossen mit 1. FC Nord und 2. SV Süd, Halbfinale 1 hat die Heimseite „FC Nord“. Olli korrigiert Spiel 7 so,
 * dass SV Süd Erster und FC Nord Zweiter ist. Dann bleibt Gruppe A abgeschlossen, und
 *  Zeile 1 „ist nicht angepfiffen“: Heimseite von Halbfinale 1 ist „SV Süd“, als neu besetzt markiert;
 *  Zeile 2 „läuft“: die Paarung von Halbfinale 1 bleibt unverändert (den Folgen-Hinweis führt nur der Server, B2b).
 * NUR TEIL: das „Wenn“ (Korrektur ausführen) prüft useScheduleResultEntry.b4KoKorrektur (@EK-019:teil [App]); der Folgen-Hinweis der Zeile „läuft“ ist B2b
 * (dort `it.fails`, C-FOLGEN-HINWEIS-OHNE-OBERFLAECHE). Diese Datei ist ein Test der lokalen Besetzung (`placeFollowUps`); „Gruppe bleibt abgeschlossen“
 * ist hier nur Nebenprobe, belegt wird es am Server (group-completion-check.sh RT-9, @TM-071).
 * Testwerte: Hallencup Nord (HC.nord = FC Nord, HC.sued = SV Süd), wie followUpPlacement.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { placeFollowUps } from '../followUpPlacement';
import { HC, matchLabelled, tournamentFromFixture } from '../../standings/__tests__/groupCompletionKit';
import { slotTeamId } from '../../models/matchSlot';

const NORD_ERSTER = [HC.nord, HC.sued, HC.west, HC.ost];
const SUED_ERSTER = [HC.sued, HC.nord, HC.west, HC.ost];
const heim = (t: ReturnType<typeof tournamentFromFixture>) => slotTeamId(matchLabelled(t, '1. Halbfinale').slotA);
const abgeschlossen = () => placeFollowUps(tournamentFromFixture('hallencup'), 'A', NORD_ERSTER).tournament;

describe('@EK-019 Korrektur in einer abgeschlossenen Gruppe', () => {
  it('@EK-019:teil [Kern] Zeile „ist nicht angepfiffen“: SV Süd Erster → Heimseite von Halbfinale 1 ist „SV Süd“, neu besetzt, Gruppe bleibt abgeschlossen', () => {
    const start = abgeschlossen();
    expect(heim(start)).toBe(HC.nord);
    const { tournament, changed } = placeFollowUps(start, 'A', SUED_ERSTER);
    expect(heim(tournament)).toBe(HC.sued);
    expect(changed).toContainEqual(expect.objectContaining({ side: 'A', result: 'reassigned' }));
    expect(tournament.groupCompletions).toEqual(start.groupCompletions);
  });

  it('@EK-019:teil [Kern] Zeile „läuft“: die Paarung von Halbfinale 1 bleibt unverändert', () => {
    const start = abgeschlossen();
    const hf1 = matchLabelled(start, '1. Halbfinale');
    const laeuft = { ...start, matches: start.matches.map((m) => (m.id === hf1.id ? { ...m, matchStatus: 'running' as const } : m)) };
    const { tournament } = placeFollowUps(laeuft, 'A', SUED_ERSTER);
    expect(heim(tournament)).toBe(HC.nord);
  });
});
