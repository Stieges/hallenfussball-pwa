/**
 * LegacyPlayArea – heutige Spielfläche des Live-Cockpits (Scheibe 1, ohne Sichtänderung).
 *
 * Hinweis „Nächstes“, zwei Team-Spalten (`TeamColumn`, seit Aufgabe 3.3) und (ab Desktop) die Ereignis-`Sidebar`.
 * Uhr und Zustand zeigt seit Aufgabe 2.4 die Tafel (`ScoreboardArea`), die Bedienung seit Aufgabe 3.6 die Daumenleiste
 * (`ThumbBarArea`, von der Hülle gerendert). Platz der Spalten je Zustand: Entscheidung offen zeigt keine, das
 * Strafstoßschießen seine Form (sonst die Spalten). Übergangsweise: die Ereignisliste (4.1) ersetzt die Sidebar, 4.3 löscht den Bereich.
 */
import type { ReactElement, ReactNode } from 'react';
import type { LiveMatch } from '../types';
import { Sidebar } from '../components';
import type { SidebarProps } from '../components';
import type { CockpitZustand } from '../model/cockpitPhase';
import type { TeamSummaryModel } from '../model/toTeamSummaryModel';
import type { StrafenModel } from '../model/toStrafenModel';
import { TeamColumn, type TeamColumnProps } from './TeamColumn';
import { TeamSummary } from './TeamSummary';
import { Rollbar } from './Rollbar';
import { SchiriZeile } from './SchiriZeile';
import styles from './LegacyAreas.module.css';

export interface LegacyPlayAreaProps {
  match: LiveMatch;
  /** Karte der Leibchen am Laptop: unten in der Spalte der Einträge, über der Leiste (@SL-218) – nimmt der Fläche links nichts weg. */
  karte?: ReactNode;
  /** Zeile „Nächstes“ im Fluss unter der Tafel (LT-3, `NextMatchArea`). */
  naechstes?: ReactNode;
  isMobile: boolean;
  isDesktop: boolean;
  /** Tafel, Hinweise und Ausgangs-Meldung: stehen über den Spalten, im Laptop-Layout links neben der Liste (Mockup Rahmen a). */
  kopf: ReactNode;
  /** Zustand des Spiels: bestimmt den Platz der Spalten-Fläche. */
  zustand: CockpitZustand;
  /** Form des Strafstoßschießens (B-09b); ohne sie bleiben im Zustand `strafstoss` die Spalten stehen. */
  strafstossForm?: ReactNode;
  /** Die beiden Spalten in Anzeige-Reihenfolge (`useSideOrder`): wer links, wer rechts steht. */
  columns: { links: Omit<TeamColumnProps, 'kompakt' | 'breit' | 'namen'>; rechts: Omit<TeamColumnProps, 'kompakt' | 'breit' | 'namen'> };
  /** Nach dem Abpfiff statt der Tastenblöcke: Tore, Karten, Zeitstrafen, Fouls je Team (@SL-048); in Anzeige-Reihenfolge. */
  zusammenfassung?: { links: TeamSummaryModel; rechts: TeamSummaryModel } | null;
  sidebar: {
    /** Laufende Zeitstrafen als Karten (@SL-186). */
    strafen: StrafenModel;
    onEventEdit?: SidebarProps['onEventEdit'];
  };
}

const cls = (...names: Array<string | false>): string => names.filter(Boolean).join(' ');

export function LegacyPlayArea(props: LegacyPlayAreaProps): ReactElement {
  const { match, naechstes, karte = null, isMobile, isDesktop, kopf, zustand, strafstossForm, columns, zusammenfassung, sidebar } = props;
  const namen = [columns.links.model.name, columns.rechts.model.name]; // beide Köpfe in gleicher Schrift: der längste Name entscheidet (@SL-245)
  const schiri = <SchiriZeile team={match.refereeTeamName} matchId={match.id} />;
  const spalte = (spaltenProps: LegacyPlayAreaProps['columns']['links']): ReactElement => (
    <TeamColumn {...spaltenProps} namen={namen} kompakt={isMobile} breit={isDesktop} strafenInTafel={!isDesktop} />
  );

  return (
    <div className={cls(styles.flaeche, isDesktop && styles.flaecheBreit, !isDesktop && styles.flaecheDaumen)} data-testid="cockpit-flaeche">
      <Rollbar als="div" className={cls(styles.links, isDesktop && styles.linksBreit, isMobile && styles.linksMobile, !isDesktop && styles.linksDaumen)}>
        {kopf}
        {naechstes}
        <Rollbar als="div" testId="cockpit-tastenflaeche" className={cls(styles.scoreboard, isMobile && styles.scoreboardMobile, isDesktop && styles.scoreboardBreit, !isDesktop && styles.scoreboardDaumen)}>
          {zustand === 'strafstoss' && strafstossForm ? strafstossForm : zustand !== 'entscheidung' && (
            /* Team-Spalten – „Seiten tauschen“ vertauscht nur die Anzeige */
            <div className={cls(styles.scoreRow, isMobile && styles.scoreRowMobile, isDesktop && styles.scoreRowBreit)}>
              {zusammenfassung ? <TeamSummary model={zusammenfassung.links} breit={isDesktop} kompakt={isMobile} namen={namen} /> : spalte(columns.links)}
              {zusammenfassung ? <TeamSummary model={zusammenfassung.rechts} breit={isDesktop} kompakt={isMobile} namen={namen} /> : spalte(columns.rechts)}
            </div>
          )}
          {/* @W3-055: unter 1024 px unter den Tasten – so verschiebt die Zeile nichts (@SL-061, @SL-187) */}
          {!isDesktop && schiri}
        </Rollbar>
      </Rollbar>

      {/* Liste der Einträge neben der Fläche – nur ab 1024 px, eigenes Scrollen (Plan LT-2) */}
      {isDesktop && (
        <div className={styles.ereignisseSpalte}>
        {/* @W3-055: ab 1024 px über der Liste der Einträge – Tafel und Tasten links behalten ihre Höhe (@SL-187) */}
        {schiri}
        <div className={styles.ereignisse}>
          <Sidebar
            strafen={sidebar.strafen}
            events={match.events}
            retractedEvents={match.retractedEvents}
            shootoutKicks={match.shootoutKicks}
            discardedEntries={match.discardedEntries}
            homeTeamName={match.homeTeam.name}
            awayTeamName={match.awayTeam.name}
            homeTeamId={match.homeTeam.id}
            awayTeamId={match.awayTeam.id}
            // BUG-010 / Task R2 Fixrunde 2 (M2/Rule 1): Bearbeiten nur bei echter readOnly-Sperre
            // ausgeblendet (`undefined`), nicht bei beendetem Spiel allein.
            onEventEdit={sidebar.onEventEdit}
            matchId={match.id}
            minutenRegeln={match.minutenRegeln}
          />
        </div>
        {karte}
        </div>
      )}
    </div>
  );
}
