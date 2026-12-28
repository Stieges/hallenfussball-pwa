/**
 * useEndstandFortsetzen (Plan Spiel fortsetzen, PR-4; @SL-152, @SL-162, @SL-269, @SL-271, @AP-015, @EK-061): welches beendete Spiel des Felds noch
 * „Spiel fortsetzen“ anbietet – unabhängig davon, ob „Nächstes Spiel“ schon getippt wurde (Entscheidung B: der Wechsel beendet das Fenster nicht).
 *
 * Das Fenster hängt am Abpfiff-Zeitpunkt der Engine (`finishedAt`, Serverzeit) und gehört dem Feld: 30 Sekunden ab dem Abpfiff (`abpfiffFortsetzenAngebot`),
 * kürzer mit dem Anpfiff eines SPÄTER angepfiffenen Spiels desselben Felds (Regel D, `folgespielAmFeld`), dem Anpfiff eines K.-o.-Folgespiels (Sieger oder
 * Verlierer) auf irgendeinem Feld (@SL-266, `koFolgespielOf`; „Korrigieren“ bleibt), einer Korrektur der Turnierleitung nach dem
 * Abpfiff und dem Fortsetzen selbst (dann ist das Spiel nicht mehr beendet). Ein Anpfiff auf einem anderen Feld ändert es nicht. Gleiche Sperre wie die Taste
 * (`fortsetzenSperreAmGeraet`: Strafstoßschießen). Ohne Steuerrecht und ohne Leitung gibt es statt der Taste den Weg über die
 * Turnierleitung (`weg`). Der Endstand des Cockpits (`useEndstandHalten`) bleibt davon unberührt.
 */
import { useCallback, useEffect, useState } from 'react';
import type { ScheduledMatch } from '../../../core/generators';
import type { MatchEngine } from '../../../core/match/client';
import { fortsetzenSperreAmGeraet } from '../../../core/match/client/fortsetzenSperre';
import { QUITTUNG_MS, quittungRestOf } from '../../../core/match/client/phaseView';
import { abpfiffFortsetzenAngebot, type AbpfiffRolle } from '../../../core/match/fenster';
import type { LiveMatch } from '../../../components/live-cockpit/types';
import { folgespielAmFeld, type FortsetzbaresSpiel } from '../../../components/live-cockpit/model/fortsetzen';
import { fortsetzenPruefungenOf, type SpielPruefung } from '../../../components/live-cockpit/model/fortsetzenPruefungen';
import { liveMatchFinalScore } from '../../../utils/matchScore';
import { useMatchEngineContextOptional } from '../../match-engine/useMatchEngineContext';
import { feldSpieleOf, folgespielAmFeldOf, koFolgespielOf, type TurnierSpielKopie } from './useFolgespielAmFeld';

/** Reserve, damit der Wechsel nach dem Fristende sicher hinter ihr liegt (wie `useEndstandHalten`). */
const NACHLAUF_MS = 50;

/**
 * Rein: das beendete Spiel des Felds mit dem jüngsten Abpfiff, wenn sein „Spiel fortsetzen“ noch offen ist; sonst `null`. `rolle`: Gerät mit Steuerrecht,
 * Helfer ohne Steuerrecht (Weg über die Turnierleitung) oder `null` (Turnierleitung ohne Steuerrecht: sie liest nur, hier gibt es nichts anzubieten).
 */
export function fortsetzbaresSpielOf(
  fieldMatches: readonly ScheduledMatch[],
  liveMatches: ReadonlyMap<string, LiveMatch>,
  engine: Pick<MatchEngine, 'view' | 'serverNow'> | null,
  turnierSpiele: readonly TurnierSpielKopie[],
  rolle: AbpfiffRolle | null,
): FortsetzbaresSpiel | null {
  if (engine === null || rolle === null) { return null; }
  const jetzt = engine.serverNow();
  let juengstes: { match: ScheduledMatch; live: LiveMatch; abpfiffAt: number } | null = null;
  for (const match of fieldMatches) {
    const live = liveMatches.get(match.id);
    const zustand = engine.view(match.id)?.result.state;
    // Nur ein echter Abpfiff (Ablauf, Hand, Strafstoßschießen) trägt „Spiel fortsetzen“; ein Direkteintrag im Spielplan (`baseDecidedBy` leer) nicht
    if (live?.status !== 'FINISHED' || zustand === undefined) { continue; }
    if (zustand.finishedAt === null || zustand.baseDecidedBy === null) { continue; }
    if (juengstes === null || zustand.finishedAt > juengstes.abpfiffAt) { juengstes = { match, live, abpfiffAt: zustand.finishedAt }; }
  }
  if (juengstes === null) { return null; }
  const { match, live, abpfiffAt } = juengstes;
  const zustand = engine.view(match.id)?.result.state;
  if (zustand === undefined || (quittungRestOf(zustand, jetzt) ?? 0) <= 0) { return null; }
  if (engine.view(match.id)?.result.fortsetzenPruefung !== undefined) { return null; } // @SL-147: schon getippt, die Zeile zur Prüfung steht
  if (rolle === 'steuerndesGeraet' && fortsetzenSperreAmGeraet(zustand, jetzt) !== null) { return null; }
  const spiele = feldSpieleOf(fieldMatches, liveMatches, engine, turnierSpiele);
  const dieses = spiele.find((s) => s.id === match.id);
  // Regel D (selbes Feld) und die K.-o.-Sperre (Folgespiel des Siegers oder Verlierers auf irgendeinem Feld, @SL-266) beenden das Angebot gleich
  const folgespiel = (dieses !== undefined && folgespielAmFeld(dieses, spiele)) || koFolgespielOf(match.id, liveMatches, engine, turnierSpiele) !== null;
  const korrigiert = zustand.overrides.some((o) => o.kind === 'correction' && o.at >= abpfiffAt);
  const angebot = abpfiffFortsetzenAngebot({
    abpfiffAt, jetzt, folgespiel: folgespiel ? 'selbesFeldAngepfiffen' : 'nichtAngepfiffen',
    weiterGetippt: false, // „Nächstes Spiel“ beendet das Fenster nicht (@SL-162, @AP-015)
    ergebnisKorrigiert: korrigiert, rolle,
  });
  if (!angebot.angeboten && angebot.weg === null) { return null; }
  const stand = liveMatchFinalScore(live);
  return {
    matchId: match.id, spielNummer: live.number, stand: `${String(stand.a)}:${String(stand.b)}`,
    homeTeamId: live.homeTeam.id, awayTeamId: live.awayTeam.id, homeTeamName: live.homeTeam.name, awayTeamName: live.awayTeam.name, abpfiffAt, weg: angebot.angeboten ? null : angebot.weg,
  };
}

export interface EndstandFortsetzenParams {
  fieldMatches: readonly ScheduledMatch[];
  liveMatches: ReadonlyMap<string, LiveMatch>;
  turnierSpiele: readonly TurnierSpielKopie[];
  /** Das gezeigte Spiel (`null`: keins). */
  gezeigteId: string | null;
  kannSteuern: boolean;
  istLeitung: boolean;
  /** Spiel bewusst öffnen (nach dem Fortsetzen aus der Zeile: das fortgesetzte Spiel). */
  waehleSpiel: (id: string | null) => void;
}

export interface EndstandFortsetzen {
  /** Das Spiel mit offener Frist (auch wenn das Cockpit schon ein anderes zeigt); sonst `null`. */
  fortsetzbar: FortsetzbaresSpiel | null;
  /** „Spiel fortsetzen“ wartet auf die Datenbank oder wurde abgewiesen (@SL-147). */
  pruefungen: SpielPruefung[];
  /** Steht für das GEZEIGTE Spiel „Spiel fortsetzen“ in der Leiste? (Frist offen, dieses Gerät darf; nicht nach Fristende, Anpfiff, Korrektur.) */
  endstandSteht: boolean;
  /** Regel D für das gezeigte Spiel (@SL-263): ein später angepfiffenes Spiel steht auf dem Feld. */
  folgespielAmFeld: boolean;
  /** Spielnummer des angepfiffenen K.-o.-Folgespiels des gezeigten Spiels (@SL-266: der Hinweis auf die Folgen einer Korrektur); `null`: keins oder Nummer unbekannt. */
  koFolgespielNummer: number | null;
  /** Spiel 11 wurde über die Zeile fortgesetzt: das Cockpit zeigt es wieder. */
  onFortgesetzt: (matchId: string) => void;
}

export function useEndstandFortsetzen({ fieldMatches, liveMatches, turnierSpiele, gezeigteId, kannSteuern, istLeitung, waehleSpiel }: EndstandFortsetzenParams): EndstandFortsetzen {
  const engine = useMatchEngineContextOptional()?.engine ?? null;
  // Zähler zum Neurechnen am Fristende: nichts anderes meldet das Ablaufen (die Engine meldet nicht über React-Zustand)
  const [takt, setTakt] = useState(0);
  const rolle: AbpfiffRolle | null = kannSteuern ? 'steuerndesGeraet' : istLeitung ? null : 'helferOhneSteuerrecht';
  const fortsetzbar = fortsetzbaresSpielOf(fieldMatches, liveMatches, engine, turnierSpiele, rolle);
  const abpfiffAt = fortsetzbar?.abpfiffAt ?? null;

  useEffect(() => {
    if (engine === null || abpfiffAt === null) { return undefined; }
    const timer = setTimeout(() => { setTakt((n) => n + 1); }, Math.max(0, abpfiffAt + QUITTUNG_MS - engine.serverNow()) + NACHLAUF_MS);
    return () => { clearTimeout(timer); };
  }, [engine, abpfiffAt, takt]);

  const koFolgespiel = gezeigteId === null ? null : koFolgespielOf(gezeigteId, liveMatches, engine, turnierSpiele);
  const onFortgesetzt = useCallback((matchId: string) => { waehleSpiel(matchId); }, [waehleSpiel]);
  return {
    fortsetzbar,
    pruefungen: fortsetzenPruefungenOf(fieldMatches, engine),
    endstandSteht: fortsetzbar?.weg === null && fortsetzbar.matchId === gezeigteId,
    folgespielAmFeld: folgespielAmFeldOf(gezeigteId, fieldMatches, liveMatches, engine, turnierSpiele) || koFolgespiel !== null,
    koFolgespielNummer: koFolgespiel?.nummer ?? null,
    onFortgesetzt,
  };
}
