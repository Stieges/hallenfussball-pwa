/**
 * Folgespiel am Feld, rein (Datei `useFolgespielAmFeld`; den Hook gleichen Namens gibt es nicht mehr, `useEndstandFortsetzen` und `useFieldMatchSelection` rufen die reinen Funktionen) (@SL-075 Z. 1, @SL-263, @AP-015): Steht auf dem Feld ein SPÄTER angepfiffenes anderes Spiel als das gezeigte (Regel D)?
 * Dann bietet das Cockpit „Spiel fortsetzen“ nicht mehr an; ein früher angepfiffenes, noch laufendes („hängendes“) Spiel sperrt nicht.
 * Die Regel selbst steht rein in `folgespielAmFeld` (live-cockpit/model/fortsetzen.ts); hier nur, was dieses Gerät über die Spiele des
 * Felds weiß: laufend oder pausiert aus der Engine-Sicht (`liveMatches`) oder dem gespeicherten Spielstatus des Turniers, den Anpfiff
 * laut Server aus der Turnierkopie (`actualStart`, kommt mit jedem Neulesen nach einer Realtime-Meldung) und den Anpfiff aus dem
 * angenommenen `MATCH_START` der Engine (Serverzeit; Wertung und Direkteintrag haben keinen). Verglichen wird nur Gleichartiges.
 * Kommt der Anpfiff von einem anderen Gerät, ändert sich `liveMatches` oder die Kopie und die Taste entfällt, sobald er hier ankommt.
 */
import type { ScheduledMatch } from '../../../core/generators';
import type { MatchEngine } from '../../../core/match/client';
import type { LiveMatch } from '../../../components/live-cockpit/types';
import { folgespielAmFeld, type FeldSpiel } from '../../../components/live-cockpit/model/fortsetzen';
import { laeuftOderRuht } from '../../../core/models/feldAnpfiff';
import { istFolgespielVon, type MatchOrigins } from '../../../core/models/matchOrigin';
import type { MatchState } from '../../../core/match/types';

/** Zeit des jüngsten nicht zurückgenommenen Anpfiffs (`MATCH_START`) im Engine-Zustand; `null`, wenn das Spiel nie angepfiffen wurde. */
export function anpfiffOf(state: Pick<MatchState, 'accepted' | 'retracted'> | undefined): number | null {
  // eine unvollständige Ansicht (noch ohne Liste der angenommenen Ereignisse) kennt keinen Anpfiff
  if (state === undefined || (state.accepted as MatchState['accepted'] | undefined) === undefined) { return null; }
  let juengster: number | null = null;
  for (const e of Object.values(state.accepted)) {
    if (e.type === 'MATCH_START' && !state.retracted.includes(e.id) && (juengster === null || e.at > juengster)) { juengster = e.at; }
  }
  return juengster;
}

/** ISO-Zeit in ms; `null` bei fehlender oder unlesbarer Angabe. */
function msOf(iso: string | undefined): number | null {
  const ms = iso === undefined ? Number.NaN : Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

/** Ein Spiel der Turnierkopie; Feld und Herkunft nur für die K.-o.-Sperre (@SL-266). */
export type TurnierSpielKopie = { id: string; matchStatus?: string; actualStart?: string; finishedAt?: string; field?: number; matchNumber?: number } & MatchOrigins;

/** Rein: die Spiele des Felds, wie dieses Gerät sie kennt (Engine-Sicht, Spielstatus und Anpfiff der Turnierkopie) – Grundlage für Regel D und „hängend“ (@SL-264). */
export function feldSpieleOf(
  fieldMatches: readonly Pick<ScheduledMatch, 'id'>[],
  liveMatches: ReadonlyMap<string, Pick<LiveMatch, 'status'>>,
  engine: Pick<MatchEngine, 'view'> | null,
  turnierSpiele: readonly TurnierSpielKopie[] = [],
): FeldSpiel[] {
  const kopien = new Map(turnierSpiele.map((m) => [m.id, m]));
  return fieldMatches.map((m): FeldSpiel => {
    const kopie = kopien.get(m.id);
    return {
      id: m.id,
      laeuft: laeuftOderRuht({ liveStatus: liveMatches.get(m.id)?.status, kopieStatus: kopie?.matchStatus }),
      angepfiffenAm: anpfiffOf(engine?.view(m.id)?.result.state),
      actualStart: msOf(kopie?.actualStart),
      abgepfiffenAm: msOf(kopie?.finishedAt),
      ausgefallen: kopie?.matchStatus === 'skipped',
    };
  });
}

/** Rein: `folgespielAmFeld` für das gezeigte Spiel aus dem, was das Gerät über die Spiele des Felds kennt. */
export function folgespielAmFeldOf(
  gezeigteId: string | null,
  fieldMatches: readonly Pick<ScheduledMatch, 'id'>[],
  liveMatches: ReadonlyMap<string, Pick<LiveMatch, 'status'>>,
  engine: Pick<MatchEngine, 'view'> | null,
  turnierSpiele: readonly TurnierSpielKopie[] = [],
): boolean {
  if (gezeigteId === null) { return false; }
  const spiele = feldSpieleOf(fieldMatches, liveMatches, engine, turnierSpiele);
  const dieses = spiele.find((s) => s.id === gezeigteId);
  return dieses === undefined ? false : folgespielAmFeld(dieses, spiele);
}

/**
 * Rein: ist ein K.-o.-Folgespiel (Sieger oder Verlierer) von `matchId` auf irgendeinem Feld schon angepfiffen (@SL-266)? Angepfiffen wie in der Datenbank: Anpfiff laut
 * Server (Turnierkopie), läuft oder ruht (Engine-Sicht oder Spielstatus), oder der Anpfiff steht im Engine-Zustand dieses Geräts. Ein gewertetes oder
 * direkt eingetragenes Spiel hat keinen Anpfiff und sperrt nicht. Zuerst nach der Herkunft filtern, nur für die Treffer die Engine-Sicht rechnen.
 * Liefert das Folgespiel (Nummer und Feld für den Hinweis) oder `null`; mehrere: das erste der Liste.
 */
export function koFolgespielOf(
  matchId: string,
  liveMatches: ReadonlyMap<string, Pick<LiveMatch, 'status'> & { number?: number }>,
  engine: Pick<MatchEngine, 'view'> | null,
  turnierSpiele: readonly TurnierSpielKopie[],
): { matchId: string; field: number | null; nummer: number | null } | null {
  const treffer = turnierSpiele.find((m) => istFolgespielVon(m, matchId) && (
    msOf(m.actualStart) !== null
    || laeuftOderRuht({ liveStatus: liveMatches.get(m.id)?.status, kopieStatus: m.matchStatus })
    || anpfiffOf(engine?.view(m.id)?.result.state) !== null
  ));
  return treffer === undefined ? null : { matchId: treffer.id, field: treffer.field ?? null, nummer: treffer.matchNumber ?? liveMatches.get(treffer.id)?.number ?? null };
}
