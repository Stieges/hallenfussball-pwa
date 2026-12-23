/**
 * useAnpfiffRueckfrage (@SL-290, @SL-291): hält den Anpfiff an, solange auf dem Feld des Zielspiels ein anderes Spiel offen ist, und zeigt
 * „Spiel 9 läuft noch auf Feld 1“. Die Lage kommt aus denselben Daten wie die Zeile zum hängenden Spiel (`feldSpieleOf`) und wird bei jedem
 * Rendern neu gelesen: endet Spiel 9 anderswo, nennt die Frage das nächste offene Spiel oder schließt sich.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ScheduledMatch } from '../../../core/generators';
import type { Match } from '../../../types/tournament';
import type { LiveMatch } from '../../../components/live-cockpit/types';
import { offenesSpielVorAnpfiff } from '../../../components/live-cockpit/model/anpfiffRueckfrage';
import { DOPPELTIPP_SPERRE_MS } from '../../../components/live-cockpit/model/doppeltippSperre';
import { useToast } from '../../../components/ui/Toast';
import type { AbpfiffErgebnis } from '../../../hooks/engineCommandWiringTypes';
import { useMatchEngineContextOptional } from '../../match-engine/useMatchEngineContext';
import { AnpfiffRueckfrage } from '../components/AnpfiffRueckfrage';
import { matchesOfFieldInPlayOrder } from '../utils/fieldMatchOrder';
import { feldSpieleOf } from './useFolgespielAmFeld';

export interface AnpfiffRueckfrageParams {
  allMatches: readonly ScheduledMatch[];
  liveMatches: ReadonlyMap<string, LiveMatch>;
  turnierSpiele: readonly Match[];
  kannSteuern: boolean;
  abpfeifen: (matchId: string) => Promise<AbpfiffErgebnis>;
  halteSpiel: (matchId: string) => void;
  oeffneSpiel: (matchId: string) => void;
}

interface Anfrage { zielId: string; anpfeifen: () => void }

export function useAnpfiffRueckfrage(p: AnpfiffRueckfrageParams): { vorAnpfiff: (matchId: string, anpfeifen: () => void) => void; dialog: ReactNode } {
  const { allMatches, liveMatches, turnierSpiele, kannSteuern, halteSpiel } = p;
  const { t } = useTranslation('cockpit');
  const { t: tTurnier } = useTranslation('tournament');
  const { showInfo } = useToast();
  const engine = useMatchEngineContextOptional()?.engine ?? null;
  const [anfrage, setAnfrage] = useState<Anfrage | null>(null);
  // Doppeltipp: nach einer Antwort zählt für eine Sekunde kein weiterer Tipp, auch nicht auf „Anpfiff“ darunter (@SL-108-Muster)
  const gesperrtBis = useRef(0);
  const sperre = (): void => { gesperrtBis.current = Date.now() + DOPPELTIPP_SPERRE_MS; };

  const offenesZu = (zielId: string): { spiel: ScheduledMatch; feld: number } | null => {
    const ziel = allMatches.find((m) => m.id === zielId);
    if (ziel?.field === undefined) { return null; }
    const imFeld = matchesOfFieldInPlayOrder([...allMatches], ziel.field);
    // Die Engine weiß ein Ende vor der Turnierkopie: ein beendetes Spiel ist nie mehr offen
    const lage = feldSpieleOf(imFeld, liveMatches, engine, turnierSpiele).map((s) => (liveMatches.get(s.id)?.status === 'FINISHED' ? { ...s, laeuft: false } : s));
    const offen = offenesSpielVorAnpfiff(zielId, lage);
    const spiel = imFeld.find((m) => m.id === offen?.id);
    return spiel ? { spiel, feld: ziel.field } : null;
  };

  const offen = anfrage ? offenesZu(anfrage.zielId) : null;
  // Zielspiel inzwischen selbst angepfiffen (anderes Gerät), Steuer weg oder nichts mehr offen: die Rückfrage gilt nicht mehr
  const zielStatus = anfrage ? liveMatches.get(anfrage.zielId)?.status : undefined;
  const hinfaellig = anfrage !== null && (offen === null || !kannSteuern || (zielStatus !== undefined && zielStatus !== 'NOT_STARTED'));
  useEffect(() => {
    if (!hinfaellig || !anfrage) { return; }
    halteSpiel(anfrage.zielId);
    sperre();
    setAnfrage(null);
  }, [hinfaellig, anfrage, halteSpiel]);

  const vorAnpfiff = (matchId: string, anpfeifen: () => void): void => {
    if (Date.now() < gesperrtBis.current) { return; }
    if (offenesZu(matchId) === null) { anpfeifen(); return; }
    setAnfrage({ zielId: matchId, anpfeifen });
  };

  /** Genau eine Antwort je Rückfrage: die Sperre greift sofort, auch vor dem nächsten Rendern. */
  const antworte = (tu: (a: Anfrage) => void): void => {
    if (!anfrage || Date.now() < gesperrtBis.current) { return; }
    sperre();
    setAnfrage(null);
    halteSpiel(anfrage.zielId);
    tu(anfrage);
  };

  const abpfeifen = async (matchId: string, nummer: number): Promise<void> => {
    const ergebnis = await p.abpfeifen(matchId);
    // Bei Erfolg keine Meldung: die Zeile „Spiel 9 · Ende … / fortsetzen“ sagt es, eine Meldung läge am Handy über „Anpfiff“
    if (ergebnis === 'imCockpit') {
      p.oeffneSpiel(matchId);
      showInfo(t('anpfiffRueckfrage.imCockpit', { spiel: nummer }));
    }
  };

  const live = offen ? liveMatches.get(offen.spiel.id) : undefined;
  const dialog = anfrage && offen && !hinfaellig ? (
    <AnpfiffRueckfrage
      spielNummer={offen.spiel.matchNumber}
      feldName={tTurnier('management.field', { number: offen.feld })}
      stand={live ? { heim: live.homeTeam.name, gast: live.awayTeam.name, stand: `${live.homeScore}:${live.awayScore}` } : null}
      onAbpfeifen={() => { antworte(() => { void abpfeifen(offen.spiel.id, offen.spiel.matchNumber); }); }}
      onTrotzdem={() => { antworte((a) => { a.anpfeifen(); }); }}
      onSchliessen={() => { setAnfrage(null); }}
    />
  ) : null;

  return { vorAnpfiff, dialog };
}
