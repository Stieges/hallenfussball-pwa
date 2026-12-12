/**
 * useFeldStaende – Stand und Restzeit jedes Felds mit laufendem Spiel, nur LESEND (@AB-034). Stand aus der lokalen Kopie (`liveMatches`),
 * Restzeit aus der Engine-Sicht des Geräts (`phaseViewOf`, wie `useEnginePhase`, aber für mehrere Spiele); die Anzeige taktet einmal je
 * Sekunde, solange irgendwo ein Spiel läuft, und sonst nur bei einer Änderung der Engine. Schreibt nichts (@AB-066).
 */
import { useEffect, useState } from 'react';
import type { MatchState } from '../../../core/match';
import { phaseViewOf } from '../../../core/match/client/phaseView';
import { getEffectiveScore } from '../../../utils/matchScore';
import type { LiveMatch } from '../../../components/live-cockpit/types';
import { useMatchEngineContextOptional } from '../../match-engine/useMatchEngineContext';
import { feldStaende, type FeldStand, type SpielMomentaufnahme, type UhrRegeln } from '../model/feldStaende';
import type { FeldLage } from '../model/leerHinweis';

const TAKT_MS = 1000;

/** Die Team-IDs stehen als Schlüssel in `state.scores` (wie in `useEnginePhase`). */
function kontextVon(matchId: string, state: MatchState): { matchId: string; teamAId: string; teamBId: string } | null {
  const [teamAId, teamBId, ...rest] = Object.keys(state.scores);
  return teamAId === undefined || teamBId === undefined || rest.length > 0 ? null : { matchId, teamAId, teamBId };
}

export function useFeldStaende(lage: readonly FeldLage[], liveMatches: ReadonlyMap<string, LiveMatch>, regeln: UhrRegeln = {}): FeldStand[] {
  const engine = useMatchEngineContextOptional()?.engine ?? null;
  const [, setTakt] = useState(0);
  const eineLaeuft = lage.some((f) => f.laufend !== null);
  useEffect(() => {
    if (engine === null) { return undefined; }
    const unsubscribe = engine.subscribe(() => { setTakt((n) => n + 1); });
    const timer = eineLaeuft ? setInterval(() => { setTakt((n) => n + 1); }, TAKT_MS) : undefined;
    return () => { unsubscribe(); if (timer !== undefined) { clearInterval(timer); } };
  }, [engine, eineLaeuft]);

  // Jede Änderung des Takts rendert neu; die Uhr und die Engine ändern sich außerhalb von React, deshalb wird bei jedem Render frisch gelesen
  const aufnahme = (spielId: string): SpielMomentaufnahme | undefined => {
    const live = liveMatches.get(spielId);
    if (live === undefined) { return undefined; }
    const { home, away } = getEffectiveScore(live);
    const state = engine?.view(spielId)?.result.state ?? null;
    const kontext = state === null ? null : kontextVon(spielId, state);
    const ansicht = state !== null && kontext !== null && engine !== null ? phaseViewOf(state, kontext, engine.serverNow()) : null;
    return { tore: { heim: home, gast: away }, uhr: ansicht === null ? null : {
      limitMs: ansicht.sectionLimitMs, gespieltMs: ansicht.sectionElapsedMs, abschnitt: ansicht.section, abschnitte: ansicht.sections,
      verlaengerung: ansicht.phase === 'overtime', pauseRestMs: ansicht.breakRemainingMs,
    } };
  };
  return feldStaende(lage, aufnahme, regeln);
}
