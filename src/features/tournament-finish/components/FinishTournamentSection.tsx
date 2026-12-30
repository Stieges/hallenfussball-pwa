/**
 * „Turnier abschließen“ in der Verwaltung (Plan R3-4 = B-33; @LZ-002, @LZ-005, @LZ-007, @LZ-008, @LZ-009, @LZ-022, E9):
 *   Läuft + alles entschieden    → Vorschlag „Alles entschieden – Endstand prüfen und Turnier abschließen“ (Haupttaste)
 *   Läuft + etwas offen          → Karte „Turnierstand“ mit „Turnier abschließen“ als zweiter Taste (öffnet Dialog A, @LZ-008)
 *   Abgeschlossen                → Zustand C (`FinishedStateSection`)
 *   Festgelegt, vor dem Anpfiff  → der Satz „Abschließen kannst du, sobald alle Spiele entschieden sind“ (@LZ-093)
 * Nur mit Recht `manageLifecycle` (Helfer: bietet die App das nicht an, @LZ-022) und nur für Turniere mit Konto (E9). Der Dienst
 * bekommt den frisch gelesenen rohen Cloud-Stand, nie die Überlagerung der Anzeige (Review #393 H-2).
 */
import { useFolgenHinweise } from '../../folgenhinweise/useFolgenHinweise';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Tournament } from '../../../types/tournament';
import { LocalStorageRepository } from '../../../core/repositories/LocalStorageRepository';
import { useRepositories } from '../../../core/contexts/RepositoryContext';
import { openReviewCount } from '../../../core/match/review/reviewCases';
import { cssVars } from '../../../design-tokens';
import { lifecycleOf } from '../../../core/services/lifecycle';
import { readServerTournament } from '../../../core/services/readServerTournament';
import { useFinishTournament } from '../../../hooks/useFinishTournament';
import { useCan } from '../../auth/hooks/useCan';
import { useMatchReviews } from '../../klaerungsliste/useMatchReviews';
import { finishFacts, lateFinishHint, shouldSuggestFinish } from '../model/finishSummary';
import { useServerLifecyclePoll } from '../hooks/useServerLifecyclePoll';
import { FinishedStateSection } from './FinishedStateSection';
import { FinishNotYetCard, FinishSectionCards } from './FinishSectionCards';
import { FinishTournamentDialog } from './FinishTournamentDialog';

/** Abstand nach unten nur, wenn der Bereich etwas zeigt (kein leerer Rahmen im Dashboard, Review #395 M-1). */
const gap = { marginBottom: cssVars.spacing.lg } as const;
/** Im Spielplan steht der Vorschlag über der Karte des Spielplans, mit demselben Rand wie sie. */
const scheduleGap = { padding: `${cssVars.spacing.md} ${cssVars.spacing.md} 0` } as const;

export interface FinishTournamentSectionProps {
  /** Das Turnier der Ansicht (kann mit der Spielsteuerung überlagert sein; nur zur Anzeige und für die Vorschlags-Regel). */
  tournament: Tournament;
  /** Turnier frisch neu laden (nach dem Abschluss, nach „Stand neu laden“). */
  onReload: () => Promise<void> | void;
  /**
   * Wo der Bereich steht: `overview` (Übersicht der Verwaltung) zeigt alles – Vorschlag, Stand, Satz vor dem Anpfiff, Zustand
   * „abgeschlossen“; `schedule` (oben im Spielplan) nur den Vorschlag, sobald alles entschieden ist (@LZ-007).
   */
  placement?: 'overview' | 'schedule';
}

export function FinishTournamentSection({ tournament, onReload, placement = 'overview' }: FinishTournamentSectionProps) {
  const navigate = useNavigate();
  const { tournamentRepository } = useRepositories();
  // Ruling #394 H-1: nach dem Abschluss ist `manageLifecycle` gesperrt – dieser Bereich liest nur und bleibt offen
  const canManage = useCan('manageLifecycle', tournament.id, { openAfterClose: true });
  const { reviews, unbekanntOffen = 0 } = useMatchReviews(tournament.id);
  const [open, setOpen] = useState(false);
  // nur bei geöffnetem Dialog lesen: der Kopf (ManagementChrome) fragt dieselben Hinweise schon, im Spielplan-Tab also nicht doppelt (N10)
  const folgen = useFolgenHinweise(tournament.id, { aktiv: open });
  const [now] = useState(() => new Date());
  const lifecycle = lifecycleOf(tournament);
  const openReviews = openReviewCount(reviews) + unbekanntOffen; // @TM-183
  const loadRaw = useCallback(() => readServerTournament(tournamentRepository, tournament.id), [tournamentRepository, tournament.id]);
  const reloadFresh = useCallback(async () => { await onReload(); }, [onReload]);
  const finish = useFinishTournament(tournament, { reload: reloadFresh, loadRaw });
  const facts = useMemo(() => finishFacts(tournament), [tournament]);
  const suggest = shouldSuggestFinish(tournament, lifecycle, openReviews);
  const lateHint = lateFinishHint(tournament, lifecycle, now);
  const local = tournamentRepository instanceof LocalStorageRepository;
  // Ein anderes Gerät schließt ab: die Ansicht folgt dem Server (Realtime kennt `tournaments` nicht), die Startseite lädt ebenfalls neu
  useServerLifecyclePoll(tournament.id, canManage && !local && lifecycle === 'running', () => {
    void reloadFresh().then(() => { window.dispatchEvent(new Event('tournament-updated')); });
  });
  // m-2 (Review #395): wird das Turnier abgeschlossen (oder abgebrochen), bleibt kein offener Dialog zurück – auch nicht nach dem Wiederöffnen
  // über den Notweg. Nur dieser Zustand schließt: ein kurzes Neuladen der Ansicht (Cloud-Stand wird gelesen) darf den Dialog nicht schließen.
  const ended = lifecycle === 'finished' || lifecycle === 'cancelled';
  useEffect(() => { if (ended) { setOpen(false); } }, [ended]);
  // @LZ-029 „kurz danach“: der Server nennt einen Folgen-Hinweis, den der letzte Abruf noch nicht kannte → sofort neu lesen,
  // damit der Eintrag die Teams nennt („DJK Berg statt FC Nord im Finale“) und nicht den neutralen Satz. Je Kennung einmal.
  const abgefragt = useRef(new Set<number>());
  const fehlend = finish.state.phase === 'rejected' && finish.state.reason.code === 'OPEN_ITEMS'
    ? finish.state.reason.items.flatMap((item) => (item.kind === 'notice_open' && !folgen.alle.some((h) => h.id === item.noticeId) ? [item.noticeId] : []))
    : [];
  const fehlendKey = fehlend.join(',');
  const { enabled: folgenAktiv, online: folgenOnline, refresh: folgenRefresh } = folgen;
  useEffect(() => {
    const neu = fehlendKey === '' ? [] : fehlendKey.split(',').map(Number).filter((id) => !abgefragt.current.has(id));
    if (neu.length > 0 && folgenAktiv && folgenOnline) {
      neu.forEach((id) => abgefragt.current.add(id));
      void folgenRefresh();
    }
  }, [fehlendKey, folgenAktiv, folgenOnline, folgenRefresh]);

  if (!canManage || local) {
    return null;
  }
  if (placement === 'schedule' && !(lifecycle === 'running' && suggest)) {
    return null;
  }
  if (lifecycle === 'finished') {
    return <div style={gap}><FinishedStateSection tournament={tournament} showLate /></div>;
  }
  if (lifecycle === 'fixed') {
    return <div style={gap}><FinishNotYetCard /></div>;
  }
  if (lifecycle !== 'running') {
    return null;
  }

  const closeDialog = (): void => { setOpen(false); };
  const jump = (target: string): void => { setOpen(false); void navigate(target); };
  return (
    <div style={placement === 'schedule' ? scheduleGap : gap}>
      <FinishSectionCards suggest={suggest} facts={facts} openReviews={openReviews} lateSince={placement === 'schedule' ? null : lateHint} onOpen={() => { setOpen(true); }} />
      <FinishTournamentDialog
        isOpen={open} tournament={tournament} finish={finish} onClose={closeDialog} onJump={jump}
        onReloadState={async () => { await reloadFresh(); }} hinweise={folgen.alle}
      />
    </div>
  );
}
