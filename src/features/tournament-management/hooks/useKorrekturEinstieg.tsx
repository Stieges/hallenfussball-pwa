/**
 * useKorrekturEinstieg (@EK-063): der EINE Einstieg in die Korrektur eines beendeten Spiels – für den Spielplan („Ergebnis
 * korrigieren“ in der Aktionsauswahl, @SL-193) und das Cockpit („Korrigieren“ nach dem Abpfiff, @SL-159). Beide öffnen denselben
 * Dialog (`CockpitKorrekturDialog`: bisher und neu, bei K.-o.-Gleichstand mit Strafstoßschießen, @EK-070) und danach denselben Weg (`enterScore` der Schnelleingabe: Stand-Abgleich,
 * Grund-Auswahl @EK-004, `CORRECTION`). Nur die Turnierleitung bekommt einen Handler; der Helfer keinen (@HE-043, @FU-113).
 * Solange die Korrektur offen ist, melden `pause.onBeginn`/`onEnde` das (Countdown des Endstands im Cockpit, @SL-163, @SL-164).
 */
import { useCallback, useState, type ReactElement } from 'react';
import { binnenGrenze } from '../../../core/utils/serverGrenze';
import { CockpitKorrekturDialog } from '../components/CockpitKorrekturDialog';
import type { KorrekturLage, KorrekturLageQuelle } from './korrekturLage';
import type { EnterScore } from './useScheduleResultEntry';

export interface KorrekturSpiel {
  number: number;
  homeName: string;
  awayName: string;
  /** Das bisher geltende Ergebnis (ohne Strafstoßschießen) */
  scoreHome: number;
  scoreAway: number;
  /** Das geltende Strafstoßergebnis, wo es eins gibt (@EK-068) */
  penalty?: { a: number; b: number };
}

export interface KorrekturPause {
  /** Korrektur geöffnet: Countdown des Endstands anhalten (@SL-163). */
  onBeginn?: (matchId: string) => void;
  /** Korrektur gespeichert, abgelehnt oder abgebrochen: Countdown fortsetzen (@SL-164). */
  onEnde?: () => void;
}

export interface KorrekturEinstieg {
  /** Fehlt für Helfer. */
  onKorrigieren: ((matchId: string) => void) | undefined;
  /** Der Dialog (erster Schritt), wenn offen; sonst `null`. Die Grund-Auswahl zeigt der Aufrufer über `ScheduleResultEntryPrompt`. */
  dialog: ReactElement | null;
}

export function useKorrekturEinstieg(options: {
  enterScore: EnterScore;
  spielOf: (matchId: string) => KorrekturSpiel | null;
  istLeitung: boolean;
  korrekturLage: KorrekturLageQuelle;
  pause?: KorrekturPause;
}): KorrekturEinstieg {
  const { enterScore, spielOf, istLeitung, korrekturLage, pause = {} } = options;
  const { onBeginn, onEnde } = pause;
  // Beim Öffnen festgehalten: das „bisher“ des Dialogs (@FU-082). Läuft während des offenen Dialogs ein fremdes Ergebnis ein oder liegt es
  // schon am Server, bleibt es stehen; das Speichern vergleicht damit und lehnt dann mit Namen ab. Dann (@EK-032) öffnet derselbe Dialog
  // mit dem neuen Stand als „bisher“ und dem Hinweis; dieser Stand ist die neue Basis, gesendet wird erst beim erneuten Speichern.
  const [offen, setOffen] = useState<{ matchId: string; spiel: KorrekturSpiel | null; hinweis: string | null; sendet: boolean; lage: KorrekturLage; geladen: boolean; eingabe?: { home: number; away: number; penalty?: { a: number; b: number } } } | null>(null);
  /**
   * Liest beim Server nach und reicht die Angaben dem noch offenen Dialog desselben Spiels nach. Nach Fehler oder Nachlese-Grenze gilt
   * die Lage als geladen (ein echtes 0:0 hängt nie, @EK-067); eine spätere Antwort wird noch übernommen.
   */
  const ladeLage = useCallback((matchId: string) => {
    const nachtragen = (teil: { lage?: KorrekturLage }) => {
      setOffen((bisher) => (bisher?.matchId === matchId ? { ...bisher, ...teil, geladen: true } : bisher));
    };
    const laden = korrekturLage.lade(matchId).then((lage) => { nachtragen({ lage }); });
    void binnenGrenze(laden).catch(() => undefined).then(() => { nachtragen({}); });
  }, [korrekturLage]);
  const onKorrigieren = useCallback((matchId: string) => {
    setOffen({ matchId, spiel: spielOf(matchId), hinweis: null, sendet: false, lage: korrekturLage.lies(matchId), geladen: false });
    ladeLage(matchId);
    onBeginn?.(matchId);
  }, [spielOf, onBeginn, korrekturLage, ladeLage]);
  const spiel = offen !== null ? offen.spiel ?? spielOf(offen.matchId) : null;

  const dialog = spiel !== null && offen !== null && !offen.sendet
    ? (
      <CockpitKorrekturDialog
        key={`${offen.matchId}:${spiel.scoreHome}:${spiel.scoreAway}:${spiel.penalty?.a}:${spiel.penalty?.b}`} matchNumber={spiel.number} homeName={spiel.homeName} awayName={spiel.awayName}
        scoreHome={spiel.scoreHome} scoreAway={spiel.scoreAway} penalty={spiel.penalty} staleHint={offen.hinweis ?? undefined} knockout={offen.lage.knockout} regel={offen.lage.regel} beideNichtAngetreten={offen.lage.beideNichtAngetreten} lageGeladen={offen.geladen} eingabe={offen.eingabe}
        wiederOeffnen={offen.lage.wiederOeffnen === undefined ? undefined : () => {
          const oeffne = offen.lage.wiederOeffnen;
          setOffen(null); // @EK-066: von der Korrektur wird nichts gespeichert
          oeffne?.();
          onEnde?.();
        }}
        onAbbrechen={() => { setOffen(null); onEnde?.(); }}
        onWeiter={(home, away, shootout) => {
          // Während die Grund-Auswahl bzw. das Senden läuft, ist der Dialog ausgeblendet (Prompt und Dialog nie zugleich, @SL-163).
          setOffen({ ...offen, sendet: true });
          let abgelehnt = false;
          let nichtGeschrieben = false;
          const bekannt = { a: spiel.scoreHome, b: spiel.scoreAway, ...(spiel.penalty === undefined ? {} : { penalty: spiel.penalty }) };
          void enterScore(offen.matchId, home, away, bekannt, ({ message, now }) => {
            abgelehnt = true;
            setOffen({ matchId: offen.matchId, spiel: { ...spiel, scoreHome: now.a, scoreAway: now.b, penalty: now.penalty }, hinweis: message, sendet: false, lage: korrekturLage.lies(offen.matchId), geladen: false });
            ladeLage(offen.matchId);
          }, shootout, () => { nichtGeschrieben = true; }).then(() => {
            if (nichtGeschrieben) {
              // @TM-252: der Dialog kommt mit den getippten Zahlen wieder
              setOffen({ ...offen, sendet: false, eingabe: { home, away, ...(shootout === undefined ? {} : { penalty: shootout }) } });
            } else if (!abgelehnt) {
              setOffen(null);
              onEnde?.();
            }
          }, () => {
            setOffen(null);
            onEnde?.();
          });
        }}
      />
    )
    : null;

  return { onKorrigieren: istLeitung ? onKorrigieren : undefined, dialog };
}
