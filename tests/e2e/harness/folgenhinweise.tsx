/**
 * Prüfstand B2b (hf-xos.14, Folgen-Hinweise): ECHTE Komponenten (Einstieg, Liste, Karte, Cockpit-Kopf, Abschluss-Liste), echte Tokens, echte i18n,
 * Hell/Dunkel über den echten ThemeProvider; ersetzt ist nur der Zustand der Hinweise (fest, ohne Server). Nur Testumgebung, nicht Teil des Builds.
 * Adresse: `?szene=kopf|warnknoepfe|liste|abschluss&stand=vorher|nachher` (`&sprache=en`). Gleiche Daten in beiden Ständen: Finale läuft, Spiel um Platz 3
 * läuft, zwei offene Hinweise und einer erledigt. „vorher“ = NACHBAU des Stands origin/main (aus denselben Bausteinen ohne die neuen Teile, kein Foto des alten Stands): im Kopf kein Knopf, keine Liste (die Komponenten gab es nicht),
 * die Abschluss-Zeile nennt „im Spiel 16“ (Turnier ohne Endspiel-Bezeichnung) statt „im Finale“.
 */
import ReactDOM from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../../src/i18n';
import '@fontsource-variable/inter';
import '../../../src/styles/global.css';
import { ThemeProvider } from '../../../src/hooks/useTheme';
import { cssVars, iconSizeValues } from '../../../src/design-tokens';
import { Icons } from '../../../src/components/ui/Icons';
import { useBreakpoint } from '../../../src/hooks/useBreakpoint';
import type { CSSProperties } from 'react';
import { useLooseT } from '../../../src/features/klaerungsliste/useLooseT';
import type { Tournament } from '../../../src/types/tournament';
import { CockpitSlimHeader } from '../../../src/components/live-cockpit/frame/CockpitSlimHeader';
import { FinishBlockedBody } from '../../../src/features/tournament-finish/components/FinishBlockedBody';
import { FolgenHinweisEinstiegAnzeige } from '../../../src/features/folgenhinweise/FolgenHinweisEinstieg';
import { FolgenHinweisDialog } from '../../../src/features/folgenhinweise/FolgenHinweisDialog';
import type { FolgenHinweiseState } from '../../../src/features/folgenhinweise/useFolgenHinweise';
import { folgenTurnier, hinweis, SPIEL, TEAM } from '../../../src/features/folgenhinweise/__tests__/folgenKit';

const query = new URLSearchParams(window.location.search);
const szene = query.get('szene') ?? 'kopf';
const vorher = query.get('stand') === 'vorher';
void i18n.changeLanguage(query.get('sprache') === 'en' ? 'en' : 'de');

const nachher: Tournament = { ...folgenTurnier({ finale: 'running', platz3: 'running' }), title: 'Hallencup Nord' };
// vorher: ohne Endspiel-Bezeichnung heißt das Spiel nur „Spiel 16“ – so nannte es der Abschluss bisher
const turnier: Tournament = vorher
  ? { ...nachher, matches: nachher.matches.map(({ finalType: _f, label: _l, ...rest }) => rest) }
  : nachher;

const alle = [
  hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, originTeamId: TEAM.berg, currentTeamId: TEAM.nord }),
  hinweis({ kind: 'started_follow_up', side: 'B', matchId: SPIEL.platz3, originTeamId: TEAM.nord, currentTeamId: TEAM.west }),
  hinweis({ kind: 'released', matchId: SPIEL.finale, side: 'B', currentTeamId: TEAM.berg, resolvedAt: '2026-12-17T10:05:00Z' }),
];
const state: FolgenHinweiseState = {
  enabled: true, online: true, alle, offen: alle.filter((h) => h.resolvedAt === undefined), erledigt: alle.filter((h) => h.resolvedAt !== undefined),
  standVom: null, refresh: () => Promise.resolve(), verwerfe: () => undefined,
};

/**
 * Klärungsliste-Knopf als NACHBAU (die echte Komponente braucht Konto und Server): gleiche Tokens und gleiche Texte wie
 * `KlaerungslisteEinstieg` (2 offene Fälle, 1 ungesehener Hinweis → „2 · 1 Hinweis“). Dient nur dem Platzvergleich der beiden Warnknöpfe.
 */
const klBase: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: cssVars.spacing.xs, flex: 'none', minHeight: cssVars.touchTargets.minimum, minWidth: cssVars.touchTargets.minimum,
  padding: `0 ${cssVars.spacing.sm}`, borderRadius: cssVars.borderRadius.md, color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.sm, fontFamily: 'inherit', whiteSpace: 'nowrap',
};
const klKopf: CSSProperties = { ...klBase, marginRight: cssVars.spacing.sm, fontWeight: cssVars.fontWeights.semibold, background: cssVars.colors.warningLight, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.warningBorder}` };
const klCockpit: CSSProperties = { ...klBase, background: cssVars.colors.surface, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.borderControl}`, color: cssVars.colors.textSecondary };
const klBadge: CSSProperties = { minWidth: cssVars.spacing.lg, padding: `0 ${cssVars.spacing.xs}`, borderRadius: cssVars.borderRadius.full, background: cssVars.colors.warning, color: cssVars.colors.onWarning, textAlign: 'center' };

// eslint-disable-next-line react-refresh/only-export-components -- Prüfstand, kein Teil der App
function KlaerungNachbau({ compact, cockpit }: { compact: boolean; cockpit: boolean }) {
  const t = useLooseT();
  return (
    <button type="button" style={cockpit ? klCockpit : klKopf} data-testid={cockpit ? 'klaerung-nachbau-cockpit' : 'klaerung-nachbau'}>
      <span aria-hidden="true" style={{ display: 'flex' }}><Icons.HelpCircle size={iconSizeValues.sm} /></span>
      {!compact && !cockpit && <span>{t('tournament:klaerung.knopf')}</span>}
      <span style={cockpit ? undefined : klBadge}>2</span>
      {!cockpit && <span>· {t('tournament:klaerung.hinweiseKurz', { count: 1 })}</span>}
    </button>
  );
}

// wie `ManagementHeader`: reicht die Breite nicht, rutscht die Tastengruppe als Ganzes in Zeile 2 (@OB-025)
const kopfZeile = { display: 'flex', alignItems: 'center', flexWrap: 'wrap', rowGap: cssVars.spacing.sm, gap: cssVars.spacing.sm, padding: cssVars.spacing.md, background: cssVars.colors.surfaceSolid, borderBottom: `${cssVars.borderWidth.thin} solid ${cssVars.colors.border}` } as const;
const titel = (mobil: boolean) => ({ flex: mobil ? '1 1 50%' : '1 1 0', minWidth: mobil ? 0 : '30%', overflowWrap: 'break-word' }) as const;
const tasten = { display: 'flex', alignItems: 'center', marginLeft: 'auto' } as const;

// eslint-disable-next-line react-refresh/only-export-components -- Prüfstand, kein Teil der App
function Seite() {
  const { isMobile } = useBreakpoint();
  if (szene === 'liste') {
    return (
      <>
        <div style={kopfZeile}><strong>{turnier.title}</strong></div>
        {!vorher && <FolgenHinweisDialog isOpen onClose={() => undefined} tournament={turnier} state={state} hervorgehoben={alle[1].id} />}
        {vorher && <p style={{ padding: cssVars.spacing.md }} data-testid="vorher-nichts">Keine Anzeige der Folgen-Hinweise: die App zeigt sie nirgends (Stand origin/main).</p>}
      </>
    );
  }
  if (szene === 'warnknoepfe') {
    return (
      <>
        <div style={kopfZeile} data-testid="kopf-verwaltung">
          <strong style={titel(isMobile)}>{turnier.title}</strong>
          <div style={tasten}>
            <span style={{ padding: cssVars.spacing.sm, marginRight: cssVars.spacing.md, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.borderControl}`, borderRadius: cssVars.borderRadius.md }}>Verwaltung</span>
            <KlaerungNachbau compact={isMobile} cockpit={false} />
            {!vorher && <FolgenHinweisEinstiegAnzeige tournament={turnier} compact={isMobile} state={state} />}
          </div>
        </div>
        <CockpitSlimHeader
          tournamentId={turnier.id} turnierName={turnier.title} felder={2} feld={1} onFeld={() => undefined}
          verbindung={<span style={{ color: cssVars.colors.textSecondary }}>Verbunden</span>}
          klaerung={<KlaerungNachbau compact={isMobile} cockpit />}
          folgen={vorher ? undefined : <FolgenHinweisEinstiegAnzeige tournament={turnier} variant="cockpit" state={state} />}
        />
      </>
    );
  }
  if (szene === 'abschluss') {
    const items = alle.filter((h) => h.resolvedAt === undefined).map((h) => ({ kind: 'notice_open' as const, noticeId: h.id, matchId: h.matchId, side: h.side }));
    return (
      <div style={{ padding: cssVars.spacing.md, maxWidth: '560px' }}>
        <FinishBlockedBody items={items} tournament={turnier} onJump={() => undefined} {...(vorher ? {} : { hinweise: alle })} />
      </div>
    );
  }
  return (
    <>
      <div style={kopfZeile} data-testid="kopf-verwaltung">
        <strong style={titel(isMobile)}>{turnier.title}</strong>
        <div style={tasten}>
          {!vorher && <FolgenHinweisEinstiegAnzeige tournament={turnier} compact={isMobile} state={state} />}
          <span style={{ padding: cssVars.spacing.sm, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.borderControl}`, borderRadius: cssVars.borderRadius.md }}>Verwaltung</span>
        </div>
      </div>
      <CockpitSlimHeader
        tournamentId={turnier.id} turnierName={turnier.title} felder={2} feld={1} onFeld={() => undefined}
        verbindung={<span style={{ color: cssVars.colors.textSecondary }}>Verbunden</span>}
        folgen={vorher ? undefined : <FolgenHinweisEinstiegAnzeige tournament={turnier} variant="cockpit" state={state} />}
      />
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <MemoryRouter initialEntries={[`/tournament/${turnier.id}/schedule`]}>
      <div style={{ background: cssVars.colors.background, minHeight: '100vh', color: cssVars.colors.textPrimary }}>
        <Seite />
      </div>
    </MemoryRouter>
  </ThemeProvider>,
);
