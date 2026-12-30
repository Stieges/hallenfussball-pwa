/**
 * Die Ansicht „Offene Punkte“ (@TM-110, Variante A des Mockups, Daniel 18.12.): EINE Ansicht mit den Abschnitten „Einträge klären (n)“
 * (Klärungsliste), „Nicht übernommen (n)“ (Klärungen aus `clarifications`, @LZ-102; eigener Abschnitt, weil anderes Recht und nur Abhaken
 * statt Übernehmen/Verwerfen; nur solange etwas offen ist oder das Ziel dorthin zeigt) und „Folgen von Korrekturen (n)“ untereinander. Am Laptop ein Seitenpanel rechts, am Handy ein Vollbild-Blatt.
 * - Kopf (bleibt stehen): Titel und Schließen – ohne Gesamtzahl, die steht schon im Knopf –, darunter der Sperr-Hinweis „Turnier abschließen ist
 *   gesperrt“ (nur solange etwas sperrt) und am Handy – solange etwas offen ist – die Sprungzeile „2 klären · 1 Folge“; eine Linie trennt den Kopf vom Rollbereich.
 * - Zuerst „Finalrunde“ (@TM-062): je offene Festlegung ein Eintrag, der den Dialog öffnet; nur solange etwas offen ist.
 * - Die Abschnitte bleiben fachlich getrennt (`KlaerungslisteInhalt`, `FolgenHinweisInhalt`); die Anleitung eines Abschnitts steht nur,
 *   solange eine Karte dazu offen ist (@TM-227). Ein Abschnitt fehlt, wenn dieser Sitzung das Recht dazu fehlt (Klärung: Spielleitung, Folgen: Turnierleitung).
 * - Sprungziel aus der Adresse (`abschnitt`, `hinweis`): scrollt zum Abschnitt bzw. hebt einen Folgen-Hinweis hervor.
 */
import { useEffect, useId, useRef, type CSSProperties, type ReactElement, type RefObject } from 'react';
import { useLocation } from 'react-router-dom';
import { InlineNotice } from '../../components/ui/molecules/InlineNotice';
import { DialogSurface } from '../../components/ui/molecules/DialogSurface';
import { Icons } from '../../components/ui/Icons';
import { cssVars, dialogWidths, iconSizeValues } from '../../design-tokens';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import type { Tournament } from '../../types/tournament';
import { KlaerungslisteInhalt } from '../klaerungsliste/KlaerungslisteInhalt';
import { useLooseT } from '../klaerungsliste/useLooseT';
import { FolgenHinweisInhalt } from '../folgenhinweise/FolgenHinweisInhalt';
import { KlaerungenInhalt } from '../klaerungen/KlaerungenInhalt';
import { OffenePunkteSprungzeile } from './OffenePunkteSprungzeile';
import { OffenePunkteFestlegen } from './OffenePunkteFestlegen';
import { ZahlMarke } from '../../components/ui/atoms/ZahlMarke';
import type { Abschnitt } from './offenePunkteRoute';
import type { OffenePunkteState } from './useOffenePunkte';

export interface OffenePunkteAnsichtProps {
  tournament: Tournament;
  state: OffenePunkteState;
  onClose: () => void;
  /** Sprung zu einem Abschnitt (die Adresse nimmt der Aufrufer). */
  onSpringe: (abschnitt: Exclude<Abschnitt, 'festlegen'>) => void;
  /** Öffnet „Weiterkommen festlegen“ für ein Spiel. */
  onFestlegen?: (matchId: string) => void;
  abschnitt?: Abschnitt;
  /** Kennung eines Folgen-Hinweises, der hervorgehoben wird (Sprung aus dem Abschluss). */
  hervorgehoben?: number;
  /** Kennung einer Klärung, die hervorgehoben wird (@LZ-102). */
  konflikt?: number;
}

const kopfZeile: CSSProperties = { display: 'flex', alignItems: 'center', gap: cssVars.spacing.sm, padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}` };
const titel: CSSProperties = { flex: '1 1 auto', minWidth: 0, margin: 0, fontSize: cssVars.fontSizes.xl, fontWeight: cssVars.fontWeights.bold, color: cssVars.colors.textPrimary };
const schliessen: CSSProperties = {
  flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: cssVars.touchTargets.minimum, minHeight: cssVars.touchTargets.minimum,
  background: 'transparent', border: 'none', borderRadius: cssVars.borderRadius.sm, color: cssVars.colors.textSecondary, cursor: 'pointer',
};
const kopfFuss: CSSProperties = { display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm, paddingBottom: cssVars.spacing.sm, borderBottom: `${cssVars.borderWidth.thin} solid ${cssVars.colors.border}` };
const sperreRand: CSSProperties = { margin: `0 ${cssVars.spacing.md}` };
const rollbereich: CSSProperties = { display: 'flex', flexDirection: 'column', gap: cssVars.spacing.lg, padding: cssVars.spacing.md, minWidth: 0 };
const abschnittStil = (erster: boolean): CSSProperties => ({
  display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm, minWidth: 0, scrollMarginTop: cssVars.spacing.sm,
  ...(erster ? {} : { paddingTop: cssVars.spacing.lg, borderTop: `${cssVars.borderWidth.medium} solid ${cssVars.colors.border}` }),
});
const abschnittKopf: CSSProperties = { display: 'flex', alignItems: 'center', gap: cssVars.spacing.sm };
const abschnittTitel: CSSProperties = { margin: 0, minWidth: 0, fontSize: cssVars.fontSizes.lg, fontWeight: cssVars.fontWeights.extrabold, color: cssVars.colors.textPrimary };
const anleitung: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.md, color: cssVars.colors.textSecondary };

export function OffenePunkteAnsicht({ tournament, state, onClose, onSpringe, onFestlegen, abschnitt, hervorgehoben, konflikt }: OffenePunkteAnsichtProps): ReactElement {
  const t = useLooseT();
  const { isMobile } = useBreakpoint();
  const titelId = useId();
  const klaerenRef = useRef<HTMLElement>(null);
  const folgenRef = useRef<HTMLElement>(null);
  const { zahlen } = state;
  const festlegen = state.festlegen ?? [];
  const zeigeFestlegen = festlegen.length > 0;
  const festlegenRef = useRef<HTMLElement>(null);
  const zeigeKlaeren = state.klaeren.enabled;
  const zeigeFolgen = state.folgen.enabled;
  const konflikte = state.konflikte;
  const nKonflikte = zahlen.konflikte ?? 0;
  const zeigeKonflikte = konflikte?.enabled === true && (nKonflikte > 0 || abschnitt === 'konflikte');
  const konflikteRef = useRef<HTMLElement>(null);

  const { key: verlaufsschluessel } = useLocation();
  // Die verlinkte Klärung gibt es nicht (mehr): erst nach dem ersten Lesen entscheidbar
  const linkGeprueft = useRef<string>(undefined);
  const abschnittsZiel = (a: Abschnitt): RefObject<HTMLElement | null> => (
    a === 'folgen' ? folgenRef : a === 'klaeren' ? klaerenRef : a === 'konflikte' ? konflikteRef : festlegenRef
  );

  // Sprungziel aus der Adresse (Aufbau der Ansicht und jeder neue Verlaufseintrag, auch mit gleichen Parametern, z. B. erneuter Sprung aus dem
  // Abschluss): zum Abschnitt rollen; bei einem Hinweis rollt dessen Karte selbst (sonst überrollte der Abschnitt sie)
  useEffect(() => {
    if (hervorgehoben !== undefined || konflikt !== undefined || abschnitt === undefined) {
      return;
    }
    abschnittsZiel(abschnitt).current?.scrollIntoView?.({ block: 'start' });
  }, [abschnitt, hervorgehoben, konflikt, verlaufsschluessel]);

  // Link auf eine unbekannte oder erledigte Klärung: keine Karte rollt, also der Abschnitt – nur einmal je Sprung, nicht nach „Erledigt“
  useEffect(() => {
    if (konflikt === undefined || !konflikte?.standVom || linkGeprueft.current === verlaufsschluessel) {
      return;
    }
    linkGeprueft.current = verlaufsschluessel;
    if (!konflikte.alle.some((k) => k.id === konflikt)) {
      konflikteRef.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [konflikt, konflikte?.standVom, konflikte?.alle, verlaufsschluessel]);

  // Tipp auf die Sprungzeile: die Ansicht rollt selbst, denn bei gleicher Adresse (zweiter Tipp auf dasselbe Ziel) liefe kein Effekt
  const springe = (a: Exclude<Abschnitt, 'festlegen'>) => {
    abschnittsZiel(a).current?.scrollIntoView?.({ block: 'start' });
    onSpringe(a);
  };

  const sperrt = zahlen.sperrend > 0;
  const kopf = (
    <div style={kopfFuss} data-testid="offene-punkte-kopf">
      <div style={kopfZeile}>
        <h2 id={titelId} style={titel}>{t('tournament:offenePunkte.titel')}</h2>
        <button type="button" style={schliessen} onClick={onClose} aria-label={t('tournament:offenePunkte.schliessen')} data-testid="offene-punkte-schliessen">
          <Icons.X size={iconSizeValues.md} />
        </button>
      </div>
      <div style={sperreRand}>
        <InlineNotice
          tone={sperrt ? 'warn' : 'ok'}
          icon={sperrt ? <Icons.Lock size={iconSizeValues.sm} /> : <Icons.CheckCircle size={iconSizeValues.sm} />}
          data-testid="offene-punkte-sperre"
        >
          <span>
            {sperrt
              ? <><b>{t('tournament:offenePunkte.sperre.gesperrt')}</b> {t('tournament:offenePunkte.sperre.solange', { count: zahlen.sperrend })}</>
              : <><b>{t('tournament:offenePunkte.sperre.nichtsOffen')}</b> {t('tournament:offenePunkte.sperre.frei')}</>}
          </span>
        </InlineNotice>
      </div>
      {isMobile && zeigeKlaeren && zeigeFolgen && zahlen.klaeren + zahlen.folgen + nKonflikte > 0 && (
        <OffenePunkteSprungzeile klaeren={zahlen.klaeren} konflikte={nKonflikte} folgen={zahlen.folgen} onSpringe={springe} />
      )}
    </div>
  );

  return (
    <DialogSurface
      isOpen
      onClose={onClose}
      placement="side"
      maxWidth={isMobile ? '100%' : dialogWidths.md}
      labelledBy={titelId}
      header={kopf}
      testId="offene-punkte-ansicht"
    >
      <div style={rollbereich} data-testid="offene-punkte-rollbereich">
        {zeigeFestlegen && (
          <OffenePunkteFestlegen
            abschnittRef={festlegenRef} style={abschnittStil(true)} tournament={tournament} games={festlegen}
            onFestlegen={(matchId) => { onFestlegen?.(matchId); }}
          />
        )}
        {zeigeKlaeren && (
          <section ref={klaerenRef} style={abschnittStil(!zeigeFestlegen)} aria-labelledby={`${titelId}-klaeren`} data-testid="offene-punkte-abschnitt-klaeren">
            <div style={abschnittKopf}>
              <h3 id={`${titelId}-klaeren`} style={abschnittTitel} aria-label={t('tournament:offenePunkte.klaeren.titelMitZahl', { count: zahlen.klaeren })}>
                {t('tournament:offenePunkte.klaeren.titel')}
              </h3>
              <ZahlMarke zahl={zahlen.klaeren} versteckt data-testid="offene-punkte-zahl-klaeren" />
            </div>
            {zahlen.klaeren > (state.klaeren.unbekanntOffen ?? 0) && <p style={anleitung} data-testid="offene-punkte-anleitung-klaeren">{t('tournament:offenePunkte.klaeren.anleitung')}</p>}
            {state.neueHinweise > 0 && <p style={anleitung} data-testid="offene-punkte-neue-hinweise">{t('tournament:offenePunkte.klaeren.neueHinweise', { count: state.neueHinweise })}</p>}
            <KlaerungslisteInhalt tournament={tournament} reviews={state.klaeren.reviews} refresh={state.klaeren.refresh}
              {...(state.klaeren.unbekanntOffen === undefined ? {} : { unbekanntOffen: state.klaeren.unbekanntOffen })} />
          </section>
        )}
        {zeigeKonflikte && (
          <section ref={konflikteRef} style={abschnittStil(!zeigeKlaeren && !zeigeFestlegen)} aria-labelledby={`${titelId}-konflikte`} data-testid="offene-punkte-abschnitt-konflikte">
            <div style={abschnittKopf}>
              <h3 id={`${titelId}-konflikte`} style={abschnittTitel} aria-label={t('tournament:offenePunkte.konflikte.titelMitZahl', { count: nKonflikte })}>
                {t('tournament:offenePunkte.konflikte.titel')}
              </h3>
              <ZahlMarke zahl={nKonflikte} versteckt data-testid="offene-punkte-zahl-konflikte" />
            </div>
            {nKonflikte > 0 && <p style={anleitung}>{t('tournament:offenePunkte.konflikte.anleitung')}</p>}
            <KlaerungenInhalt tournament={tournament} state={konflikte} onSchliessen={onClose} {...(konflikt === undefined ? {} : { hervorgehoben: konflikt })} />
          </section>
        )}
        {zeigeFolgen && (
          <section ref={folgenRef} style={abschnittStil(!zeigeKlaeren && !zeigeFestlegen && !zeigeKonflikte)} aria-labelledby={`${titelId}-folgen`} data-testid="offene-punkte-abschnitt-folgen">
            <div style={abschnittKopf}>
              <h3 id={`${titelId}-folgen`} style={abschnittTitel} aria-label={t('tournament:offenePunkte.folgen.titelMitZahl', { count: zahlen.folgen })}>
                {t('tournament:offenePunkte.folgen.titel')}
              </h3>
              <ZahlMarke zahl={zahlen.folgen} versteckt data-testid="offene-punkte-zahl-folgen" />
            </div>
            {zahlen.folgen > (state.folgen.unbekanntOffen ?? 0) && <p style={anleitung} data-testid="offene-punkte-anleitung-folgen">{t('tournament:offenePunkte.folgen.anleitung')}</p>}
            <FolgenHinweisInhalt
              tournament={tournament}
              state={state.folgen}
              onSchliessen={onClose}
              {...(hervorgehoben === undefined ? {} : { hervorgehoben })}
            />
          </section>
        )}
      </div>
    </DialogSurface>
  );
}
