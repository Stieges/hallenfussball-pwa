/**
 * Prüfstand „Offene Punkte“ (@TM-110, @FU-131, @FU-132): ECHTE Komponenten (Einstieg, Ansicht mit Seitenrahmen, Klärungsliste, Folgen-Hinweise, Cockpit-Kopf),
 * echte Tokens, echte i18n, Hell/Dunkel über den echten ThemeProvider; ersetzt ist nur der Zustand (fest, ohne Server). Nur Testumgebung, nicht Teil des Builds.
 * Adresse: `?szene=kopf-verwaltung|kopf-cockpit|offen|offen-folgen|zwei-eintraege|kopf-zwei-eintraege|unbekannt|unbekannt-gemischt|leer-verwaltung|leer-cockpit|leer-offen|nachruecken` (`&sprache=en`). Die Daten entsprechen dem Mockup
 * „Offene Punkte“ (Hallencup Nord): 2 offene Fälle der Klärungsliste (Spiel 12 Feld 2, Spiel 14 Feld 1), 1 offener Folgen-Hinweis zum Finale (läuft schon),
 * 1 erledigter zum Spiel um Platz 3; `leer-*` = alles erledigt. Abweichung vom Mockup: Fall 1 hat hier EINEN Eintrag (die App zählt Einträge, das Mockup zählte Fälle).
 * Der Hintergrund der Ansicht ist ein Ersatz der Verwaltung bzw. des Cockpits (Kopf mit dem echten Einstieg bzw. `CockpitSlimHeader`).
 */
import ReactDOM from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import type { CSSProperties, ReactNode } from 'react';
import i18n from '../../../src/i18n';
import '@fontsource-variable/inter';
import '../../../src/styles/global.css';
import { ThemeProvider } from '../../../src/hooks/useTheme';
import { cssVars, iconSizeValues } from '../../../src/design-tokens';
import { Icons } from '../../../src/components/ui/Icons';
import { useBreakpoint } from '../../../src/hooks/useBreakpoint';
import type { Tournament } from '../../../src/types/tournament';
import { CockpitSlimHeader } from '../../../src/components/live-cockpit/frame/CockpitSlimHeader';
import { OffenePunkteEinstiegAnzeige } from '../../../src/features/offene-punkte/OffenePunkteEinstieg';
import { berechneZahlen, type OffenePunkteState } from '../../../src/features/offene-punkte/useOffenePunkte';
import { review } from '../../../src/core/match/review/__tests__/reviewFixtures';
import { folgenTurnier, hinweis, SPIEL, TEAM } from '../../../src/features/folgenhinweise/__tests__/folgenKit';
import { nachrueckenHinweise, nachrueckenTurnier } from './nachrueckenDaten';

const query = new URLSearchParams(window.location.search);
const szene = query.get('szene') ?? 'kopf-verwaltung';
const leer = szene.startsWith('leer-');
void i18n.changeLanguage(query.get('sprache') === 'en' ? 'en' : 'de');

// Szene `nachruecken` (@TM-217): Halbfinale 1 läuft, nach der Korrektur ist in Halbfinale 2 ein Team nachgerückt
const nachruecken = szene === 'nachruecken';
const turnier: Tournament = nachruecken ? nachrueckenTurnier() : { ...folgenTurnier({ finale: 'running', platz3: 'finished' }), title: 'Hallencup Nord' };

const geraetUm = (stunde: number, minute: number): number => new Date(2026, 11, 18, stunde, minute).getTime();
const entscheidung = { type: 'REVIEW_DISCARD', eventId: 'd', at: geraetUm(12, 30), by: 'Olli' } as const;
const reviews = [
  review({ eventId: 'fall-12', matchId: 'm12', matchNumber: 12, field: 2, decision: leer ? entscheidung : null, entry: { type: 'GOAL', teamId: TEAM.berg, section: 1, clockMs: 150_000, deviceAt: geraetUm(12, 4), payload: { playerNumber: 7 } } }),
  review({ eventId: 'fall-14', matchId: 'm14', matchNumber: 14, field: 1, decision: leer ? entscheidung : null, entry: { type: 'YELLOW_CARD', teamId: TEAM.sued, section: 1, clockMs: 400_000, deviceAt: geraetUm(12, 9), payload: { playerNumber: 5 } } }),
];
const alle = [
  hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, originTeamId: TEAM.berg, currentTeamId: TEAM.nord, ...(leer ? { resolvedAt: '2026-12-18T10:05:00Z' } : {}) }),
  hinweis({ kind: 'started_follow_up', side: 'B', matchId: SPIEL.platz3, originTeamId: TEAM.nord, currentTeamId: TEAM.west, resolvedAt: '2026-12-18T09:40:00Z' }),
];
// Szene `zwei-eintraege` (H3): Fall 1 hat zwei Einträge (Tor und Gelbe Karte im selben Spiel) → Knopf 4, Abschnitt „Einträge klären (3)“, zwei Karten
const zweiterEintrag = review({ eventId: 'fall-12-karte', matchId: 'm12', matchNumber: 12, field: 2, entry: { type: 'YELLOW_CARD', teamId: TEAM.berg, section: 1, clockMs: 170_000, deviceAt: geraetUm(12, 5), payload: { playerNumber: 3 } } });
// Szenen `unbekannt` (nur Punkte, die diese Fassung nicht kennt) und `unbekannt-gemischt` (dazu die bekannten Karten), @TM-227
const nurUnbekannt = szene === 'unbekannt';
const unbekannt = szene.startsWith('unbekannt') ? { unbekanntOffen: 1 } : {};
const klaeren = { enabled: true, reviews: nurUnbekannt || nachruecken ? [] : szene.includes('zwei-eintraege') ? [reviews[0], zweiterEintrag, reviews[1]] : reviews, refresh: () => Promise.resolve(), ...unbekannt };
const hinweise = nachruecken ? nachrueckenHinweise : nurUnbekannt ? [] : alle;
const folgen = {
  ...unbekannt,
  enabled: true, online: true, alle: hinweise, offen: hinweise.filter((h) => h.resolvedAt === undefined), erledigt: hinweise.filter((h) => h.resolvedAt !== undefined),
  standVom: null, refresh: () => Promise.resolve(), verwerfe: () => undefined,
};
const state: OffenePunkteState = { enabled: true, klaeren, folgen, zahlen: berechneZahlen(klaeren, folgen, 0), neueHinweise: 0 };

// wie `ManagementHeader`: reicht die Breite nicht, rutscht die Tastengruppe als Ganzes in Zeile 2 (@OB-025); am Handy steht der Knopf in einer eigenen Zeile
const kopfZeile: CSSProperties = { display: 'flex', alignItems: 'center', flexWrap: 'wrap', rowGap: cssVars.spacing.sm, justifyContent: 'space-between', padding: cssVars.spacing.lg, background: cssVars.colors.surface, borderBottom: `${cssVars.borderWidth.thin} solid ${cssVars.colors.border}` };
const adminTaste: CSSProperties = { display: 'flex', alignItems: 'center', gap: cssVars.spacing.xs, minHeight: cssVars.touchTargets.minimum, padding: `${cssVars.spacing.xs} ${cssVars.spacing.md}`, marginRight: cssVars.spacing.md, background: cssVars.colors.primarySubtle, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.primaryBorder}`, borderRadius: cssVars.borderRadius.md, color: cssVars.colors.primary, fontSize: cssVars.fontSizes.sm, fontWeight: cssVars.fontWeights.medium };
const karte: CSSProperties = { background: cssVars.colors.surface, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.border}`, borderRadius: cssVars.borderRadius.md, padding: cssVars.spacing.md, margin: cssVars.spacing.md, display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm };
const zeile: CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: cssVars.spacing.sm, fontSize: cssVars.fontSizes.md, color: cssVars.colors.textPrimary };

// eslint-disable-next-line react-refresh/only-export-components -- Prüfstand, kein Teil der App
function Verwaltung(): ReactNode {
  const { isMobile } = useBreakpoint();
  return (
    <>
      <header style={kopfZeile} data-testid="kopf-verwaltung">
        <div style={{ flex: isMobile ? '1 1 50%' : '1 1 0', minWidth: isMobile ? 0 : '30%' }}>
          <div style={{ fontWeight: cssVars.fontWeights.bold, fontSize: cssVars.fontSizes.xl, color: cssVars.colors.textPrimary }}>{turnier.title}</div>
          <div style={{ fontSize: cssVars.fontSizes.md, color: cssVars.colors.textSecondary }}>Finalrunde</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', marginLeft: 'auto' }}>
          <span style={adminTaste}><span aria-hidden="true" style={{ display: 'flex' }}><Icons.Settings size={iconSizeValues.xs} /></span>{isMobile ? 'Verwaltung' : 'Verwaltungs-Zentrale'}</span>
          {!isMobile && <OffenePunkteEinstiegAnzeige tournament={turnier} state={state} />}
        </div>
        {isMobile && <OffenePunkteEinstiegAnzeige tournament={turnier} compact state={state} />}
      </header>
      <section style={karte}>
        <strong style={{ color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.md }}>Finalrunde</strong>
        <div style={zeile}><span>Halbfinale 1</span><span>beendet · 2:2 korrigiert</span></div>
        <div style={zeile}><span>Halbfinale 2</span><span>beendet</span></div>
        <div style={zeile}><span>Spiel um Platz 3</span><span>beendet</span></div>
        <div style={zeile}><span>Finale · FC Nord – DJK Berg</span><span>läuft</span></div>
      </section>
    </>
  );
}

// eslint-disable-next-line react-refresh/only-export-components -- Prüfstand, kein Teil der App
function Cockpit(): ReactNode {
  const { isMobile } = useBreakpoint();
  return (
    <>
      <CockpitSlimHeader
        tournamentId={turnier.id} turnierName={turnier.title} felder={2} feld={1} onFeld={() => undefined}
        verbindung={<span style={{ color: cssVars.colors.textSecondary }}>Online</span>}
        offenePunkte={<OffenePunkteEinstiegAnzeige tournament={turnier} variant="cockpit" state={state} />}
      />
      <div style={{ ...karte, textAlign: 'center', color: cssVars.colors.textPrimary }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: cssVars.fontWeights.bold, fontSize: isMobile ? cssVars.fontSizes.md : cssVars.fontSizes.xxl }}><span>FC Nord</span><span>DJK Berg</span></div>
        <div style={{ fontSize: '3rem', fontWeight: cssVars.fontWeights.extrabold, fontVariantNumeric: 'tabular-nums' }}>1:0</div>
        <div style={{ color: cssVars.colors.textSecondary }}>Finale · Abschnitt 1 · 04:12</div>
      </div>
    </>
  );
}

const imCockpit = szene === 'kopf-cockpit' || szene === 'leer-cockpit';
const offenParam = szene === 'offen' || szene.startsWith('unbekannt') || szene.startsWith('zwei-eintraege') || szene === 'leer-offen' ? '?offen=1' : szene === 'offen-folgen' || nachruecken ? '?offen=1&abschnitt=folgen' : '';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <MemoryRouter initialEntries={[`/tournament/${turnier.id}/${imCockpit ? 'live' : 'schedule'}${offenParam}`]}>
      <div style={{ background: cssVars.colors.background, minHeight: '100vh', color: cssVars.colors.textPrimary }}>
        {imCockpit ? <Cockpit /> : <Verwaltung />}
      </div>
    </MemoryRouter>
  </ThemeProvider>,
);
