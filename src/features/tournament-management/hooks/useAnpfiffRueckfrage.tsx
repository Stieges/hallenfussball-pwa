/**
 * useAnpfiffRueckfrage (@SL-290, @SL-291): hält den Anpfiff an, solange auf dem Feld des Zielspiels ein anderes Spiel offen ist, und zeigt
 * „Spiel 9 läuft noch auf Feld 1“. Die Lage kommt aus denselben Daten wie die Zeile zum hängenden Spiel (`feldSpieleOf`) und wird bei jedem
 * Rendern neu gelesen: endet Spiel 9 anderswo, nennt die Frage das nächste offene Spiel oder schließt sich.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ScheduledMatch } from '../../../core/generators';
import type { Match } from '../../../types/tournament';
import type { LiveMatch } from '../../../components/live-cockpit/types';
import { offenesSpielVorAnpfiff } from '../../../components/live-cockpit/model/anpfiffRueckfrage';
import { DOPPELTIPP_SPERRE_MS } from '../../../components/live-cockpit/model/doppeltippSperre';
import { ohnePfiff } from '../../../components/live-cockpit/hooks/useWhistle';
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

interface Anfrage { zielId: string; anpfeifen: () => void; pfeife: (eventId: string | null) => void }

/** Zustände der Engine, in denen ein Spiel nicht offen ist. */
const NICHT_OFFEN: ReadonlySet<string> = new Set(['scheduled', 'finished', 'skipped']);

export function useAnpfiffRueckfrage(p: AnpfiffRueckfrageParams): {
  vorAnpfiff: (matchId: string, anpfeifen: () => void, pfeife: (eventId: string | null) => void) => void;
  dialog: ReactNode;
} {
  const { allMatches, liveMatches, turnierSpiele, kannSteuern, halteSpiel } = p;
  const { t } = useTranslation('cockpit');
  const { t: tTurnier } = useTranslation('tournament');
  const { showInfo } = useToast();
  const engine = useMatchEngineContextOptional()?.engine ?? null;
  const [anfrage, setAnfrage] = useState<Anfrage | null>(null);
  // Doppeltipp (@SL-289): nach dem Öffnen, nach einem Wechsel des genannten Spiels und nach einer Antwort zählt für eine Sekunde kein
  // weiterer Tipp, weder in der Frage noch auf „Anpfiff“ darunter. Escape und die Zurück-Taste wirken sofort.
  const gesperrtBis = useRef(0);
  const sperre = (): void => { gesperrtBis.current = Date.now() + DOPPELTIPP_SPERRE_MS; };

  const offenesZu = (zielId: string): { spiel: ScheduledMatch; feld: number } | null => {
    const ziel = allMatches.find((m) => m.id === zielId);
    if (ziel?.field === undefined) { return null; }
    const imFeld = matchesOfFieldInPlayOrder([...allMatches], ziel.field);
    // Kennt die Engine Einträge zu einem Spiel, gilt sie vor der Turnierkopie (z. B. nach zurückgenommenem Anpfiff)
    const lage = feldSpieleOf(imFeld, liveMatches, engine, turnierSpiele).map((s) => {
      const view = engine?.view(s.id);
      if (view && view.log.length > 0) {
        const { status } = view.result.state;
        return { ...s, laeuft: !NICHT_OFFEN.has(status), ausgefallen: status === 'skipped' };
      }
      return liveMatches.get(s.id)?.status === 'FINISHED' ? { ...s, laeuft: false } : s;
    });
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

  // Vor jeder Eingabe: öffnet die Frage oder nennt sie ein anderes Spiel, sperrt sie zuerst
  const genannt = anfrage && !hinfaellig ? offen?.spiel.id : undefined;
  useLayoutEffect(() => {
    if (genannt !== undefined) { gesperrtBis.current = Date.now() + DOPPELTIPP_SPERRE_MS; }
  }, [genannt]);

  const vorAnpfiff = (matchId: string, anpfeifen: () => void, pfeife: (eventId: string | null) => void): void => {
    if (Date.now() < gesperrtBis.current) { return; }
    if (offenesZu(matchId) === null) { anpfeifen(); return; }
    setAnfrage({ zielId: matchId, anpfeifen, pfeife });
  };

  /** „Abbrechen“ und Abdunkelung: wie die Antworten erst nach Ablauf der Sperre. */
  const abbrechen = (): void => {
    if (Date.now() >= gesperrtBis.current) { setAnfrage(null); }
  };

  /** Genau eine Antwort je Rückfrage: die Sperre greift sofort, auch vor dem nächsten Rendern. */
  const antworte = (tu: (a: Anfrage) => void): void => {
    if (!anfrage || Date.now() < gesperrtBis.current) { return; }
    sperre();
    setAnfrage(null);
    halteSpiel(anfrage.zielId);
    tu(anfrage);
  };

  const abpfeifen = async (matchId: string, nummer: number, stand: string, pfeife: Anfrage['pfeife']): Promise<void> => {
    const ergebnis = await p.abpfeifen(matchId);
    if (ergebnis.art === 'beendet') {
      pfeife(ergebnis.pfiffId); // Ton und Vibration wie beim Abpfiff (@HT-033); abgelaufene Spiele bleiben still
      // Sonst keine Meldung: die Zeile „Spiel 9 · Ende … / fortsetzen“ sagt es, eine Meldung läge am Handy über „Anpfiff“
      if (ergebnis.rueckwirkend) { showInfo(t(stand ? 'anpfiffRueckfrage.beendet' : 'anpfiffRueckfrage.beendetOhneStand', { spiel: nummer, stand })); }
    } else if (ergebnis.art === 'imCockpit') {
      if (ergebnis.stillesEndeId !== null) { ohnePfiff(ergebnis.stillesEndeId); } // abgelaufen: auch das nachgetragene Ende bleibt still
      p.oeffneSpiel(matchId);
      showInfo(t(ergebnis.halbzeit ? 'anpfiffRueckfrage.imCockpitHalbzeit' : 'anpfiffRueckfrage.imCockpit', { spiel: nummer }));
    }
  };

  const live = offen ? liveMatches.get(offen.spiel.id) : undefined;
  const dialog = anfrage && offen && !hinfaellig ? (
    <AnpfiffRueckfrage
      spielNummer={offen.spiel.matchNumber}
      feldName={tTurnier('management.field', { number: offen.feld })}
      stand={live ? { heim: live.homeTeam.name, gast: live.awayTeam.name, stand: `${live.homeScore}:${live.awayScore}` } : null}
      onAbpfeifen={() => { antworte((a) => { void abpfeifen(offen.spiel.id, offen.spiel.matchNumber, live ? `${live.homeScore}:${live.awayScore}` : '', a.pfeife); }); }}
      onTrotzdem={() => { antworte((a) => { a.anpfeifen(); }); }}
      onAbbrechen={abbrechen}
      onSchliessen={() => { setAnfrage(null); }}
    />
  ) : null;

  return { vorAnpfiff, dialog };
}
