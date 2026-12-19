/**
 * @AE-023 @AE-022 `MatchView.minutenRegeln`: die Regeln der Spielminute (Abschnitte, reguläre Spielzeit) stehen an JEDEM Spiel der
 * Ansicht, auch beendet und geplant – nicht nur live wie `clockRules`. Ohne sie wäre „genau 10:00 am Ende der 1. Halbzeit“ nach dem
 * Abpfiff „11.“ statt „10.“ (Zuschauer-Zusammenfassung, Klärungsliste, Ablehnungstext).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { minutenRegelnOf, buildTournamentView } from '../tournamentView';
import { regulaereSpielminuteKurz } from '../../match/spielminute';
import { fES, fPAUSE, GAME, type Hallencup } from '../__fixtures__/hallencupNord';

let pause: Hallencup;
let ende: Hallencup;
beforeAll(async () => {
  pause = await fPAUSE();
  ende = await fES();
});

const view = (cup: Hallencup) => buildTournamentView(cup.tournament, { audience: 'screen', medium: 'app', locale: 'de' });

describe('@AE-023 MatchView.minutenRegeln für jedes Spiel', () => {
  it('@AE-023 laufendes Spiel: Regeln = Abschnitte und Abschnittsdauer der Uhr-Regeln', () => {
    const live = view(pause).byId.get(pause.tournament.matches[GAME[8]].id);

    expect(live?.clockRules).toBeDefined();
    expect(live?.minutenRegeln).toEqual({
      abschnitte: live?.clockRules?.sections,
      regulaerEndeMs: (live?.clockRules?.sections ?? 0) * (live?.clockRules?.sectionSeconds ?? 0) * 1000,
    });
  });

  it('@AE-023 @AE-022 beendetes Spiel hat die Regeln ebenfalls (Gegenbeispiel zu clockRules, das nur live gesetzt ist)', () => {
    const beendet = view(ende).byId.get(ende.tournament.matches[GAME.FINAL].id);

    expect(beendet?.isLive).toBe(false);
    expect(beendet?.clockRules).toBeUndefined();
    expect(beendet?.minutenRegeln).toBeDefined();
  });

  it('@AE-023 @AE-022 mit den Regeln eines beendeten Spiels ist genau 10:00 am Ende der 1. Halbzeit „10“, ohne sie „11“', () => {
    const regeln = view(ende).byId.get(ende.tournament.matches[GAME.FINAL].id)?.minutenRegeln;
    const halbzeitEndeMs = (regeln?.regulaerEndeMs ?? 0) / (regeln?.abschnitte ?? 1);

    expect(regulaereSpielminuteKurz({ clockMs: halbzeitEndeMs, section: 1 }, regeln).kurz).toBe(String(Math.ceil(halbzeitEndeMs / 60_000)));
    expect(regulaereSpielminuteKurz({ clockMs: halbzeitEndeMs, section: 1 }, null).kurz).toBe(String(Math.floor(halbzeitEndeMs / 60_000) + 1));
  });

  it('@AE-023 minutenRegelnOf: dieselbe Quelle wie der Export (Spiel und Turnier-Einstellungen)', () => {
    const match = ende.tournament.matches[GAME.FINAL];

    expect(minutenRegelnOf(match, ende.tournament)).toEqual(view(ende).byId.get(match.id)?.minutenRegeln);
  });
});
