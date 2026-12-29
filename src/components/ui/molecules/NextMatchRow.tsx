/**
 * NextMatchRow – Zeile „Nächstes“ im Cockpit (Plan LT-3; @SL-155, @SL-156, @SL-160, @SL-161, Mockup laptop.html).
 *
 * Neutral wie jede Information: Rahmen dünn in der Randfarbe, Fläche `surface`, Text `textPrimary`, kein Fehler-Rot
 * (Befund C-COCKPIT-NAECHSTES-WIE-FEHLER). „Spiel 13 · ● TSV West – ● SG Mitte · Anstoß 15:15“: der Farbpunkt steht nur, wenn eine
 * Trikotfarbe festgelegt ist; das Leibchen-Zeichen (ohne Text) am Ende bei zu ähnlichen Farben. Vorwarnung: der Rahmen wird mittel
 * breit in der Warn-Rahmenfarbe und bleibt; beim ersten Aktivwerden pulst er dreimal (`blinken`). Texte kommen als Props (UI-Baustein).
 */
import type { CSSProperties, ReactElement } from 'react';
import { cssVars } from '../../../design-tokens';
import { MatchIcons } from '../IconsMatch';
import { NeuBesetztMarke } from '../atoms/NeuBesetztMarke';
import styles from './NextMatchRow.module.css';

export interface NextMatchRowTeam { name: string; farbe: string | null }

export interface NextMatchRowProps {
  label: string;
  spielText: string;
  teams: [NextMatchRowTeam, NextMatchRowTeam];
  anstossText: string;
  leibchen: { ariaLabel: string } | null;
  modus: 'normal' | 'vorwarnung' | 'wechsel';
  blinken: boolean;
  /** Das Pulsen ist zu Ende (Animation fertig): der Aufrufer nimmt `blinken` zurück, damit es nicht erneut läuft. */
  onBlinkEnde?: () => void;
  /** Wechsel-Countdown nach dem Abpfiff (LT-4): Text und Anteil 0 bis 1 des Balkens. */
  wechsel?: { text: string; anteil: number };
  /** Marke „neu besetzt“ (@TM-070, @TM-165): das Wort, wenn das nächste Spiel sie trägt; sonst `undefined`. */
  neuBesetzt?: string;
  /** Satz „Turnierleitung hat entschieden“ (@TM-239), wenn er am nächsten Spiel steht. */
  entschieden?: string;
  testId: string;
  /** Der Platz bleibt reserviert, die Zeile ist nicht zu sehen (Handy vor der Vorwarnung, @SL-155: die Tasten springen nie). */
  verborgen?: boolean;
  /**
   * Handy (@SL-155, Cockpit-Paket K5/K12): die Zeile steht in der Tafel im Platz der Meldezeile, füllt ihn und reserviert keinen eigenen
   * Streifen über den Tasten. Dunkle Tafelfarben, der Rahmen als `outline` (kein Platzbedarf), Text bricht um.
   */
  aufTafel?: boolean;
  /**
   * Laptop (@SL-246): die Zeile steht in der Schrift der Teamköpfe der Höhenstufe (`--cockpit-zeile-schrift`, „knapp“ bleibt bei `sm`);
   * der Farbpunkt wächst mit. Ohne diese Angabe und auf der Tafel bleibt alles wie bisher.
   */
  breit?: boolean;
}

const zeileStil = (modus: NextMatchRowProps['modus'], breit = false): CSSProperties => ({
  position: 'relative', display: 'flex', alignItems: 'center', gap: cssVars.spacing.sm, flexWrap: 'wrap', minWidth: 0,
  padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`, boxSizing: 'border-box',
  background: cssVars.colors.surface, color: cssVars.colors.textPrimary,
  fontSize: breit ? `var(--cockpit-zeile-schrift, ${cssVars.fontSizes.sm})` : cssVars.fontSizes.sm,
  // Gleiche Außenmaße in jedem Modus (@SL-155 „die Tasten springen nie“): der Rahmen ist immer mittel breit, nur die Farbe wechselt
  border: `${cssVars.borderWidth.medium} solid ${modus === 'vorwarnung' ? cssVars.colors.nextWarnBorder : cssVars.colors.border}`,
  borderRadius: cssVars.borderRadius.md,
});
const tafelStil = (modus: NextMatchRowProps['modus']): CSSProperties => ({
  ...zeileStil(modus), height: '100%', columnGap: cssVars.spacing.xs, rowGap: 0, alignContent: 'center', padding: `0 ${cssVars.spacing.sm}`,
  background: cssVars.colors.noticeLineBg, color: cssVars.colors.scoreboardText, lineHeight: cssVars.lineHeights.bodySm, border: 0,
  outline: `${cssVars.borderWidth.medium} solid ${modus === 'vorwarnung' ? cssVars.colors.nextWarnBorder : cssVars.colors.scoreboardDivider}`,
  outlineOffset: `calc(-1 * ${cssVars.borderWidth.medium})`,
});
const labelStil: CSSProperties = { fontWeight: cssVars.fontWeights.bold };
const teamStil: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: cssVars.spacing.xs };
const punkt = (breit: boolean): string => (breit ? `var(--cockpit-zeile-punkt, ${cssVars.spacing.sm})` : cssVars.spacing.sm);
const punktStil = (farbe: string, breit: boolean): CSSProperties => ({
  display: 'inline-block', width: punkt(breit), height: punkt(breit), borderRadius: cssVars.borderRadius.full,
  background: farbe, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.borderSolid}`, flex: 'none',
});
const balkenSpurStil: CSSProperties = {
  position: 'absolute', left: 0, right: 0, bottom: 0, height: cssVars.spacing.xs, overflow: 'hidden',
  borderBottomLeftRadius: cssVars.borderRadius.md, borderBottomRightRadius: cssVars.borderRadius.md,
};

function Team({ team, index, testId, breit }: { team: NextMatchRowTeam; index: number; testId: string; breit: boolean }): ReactElement {
  return (
    <span style={teamStil}>
      {team.farbe !== null && <i aria-hidden="true" data-testid={`${testId}-punkt-${index}`} style={punktStil(team.farbe, breit)} />}
      {team.name}
    </span>
  );
}

export function NextMatchRow(p: NextMatchRowProps): ReactElement {
  const breit = p.breit === true && !p.aufTafel;
  return (
    <div
      className={p.blinken ? styles.blinken : undefined}
      data-testid={p.testId}
      data-modus={p.modus}
      data-blinken={p.blinken ? 'true' : undefined}
      data-verborgen={p.verborgen ? 'true' : undefined}
      aria-hidden={p.verborgen ? true : undefined}
      data-auf-tafel={p.aufTafel ? 'true' : undefined}
      style={p.aufTafel ? tafelStil(p.modus) : p.verborgen ? { ...zeileStil(p.modus, breit), visibility: 'hidden' } : zeileStil(p.modus, breit)}
      onAnimationEnd={(e) => { if (e.target === e.currentTarget) { p.onBlinkEnde?.(); } }}
    >
      <span style={{ display: 'inline-flex', color: p.aufTafel ? cssVars.colors.scoreboardTextMuted : cssVars.colors.textSecondary }}><MatchIcons.Calendar size={16} /></span>
      <span style={labelStil}>{p.label}</span>{' '}
      <span>{p.spielText}</span>{' '}
      <span aria-hidden="true">·</span>{' '}
      <Team team={p.teams[0]} index={0} testId={p.testId} breit={breit} />{' '}
      <span aria-hidden="true">–</span>{' '}
      <Team team={p.teams[1]} index={1} testId={p.testId} breit={breit} />{' '}
      <span aria-hidden="true">·</span>{' '}
      <span>{p.anstossText}</span>
      {p.entschieden !== undefined && <><span aria-hidden="true">·</span>{' '}<span data-testid={`${p.testId}-entscheidung`}>{p.entschieden}</span></>}
      {p.neuBesetzt !== undefined && <NeuBesetztMarke testId={`${p.testId}-neu-besetzt`}>{p.neuBesetzt}</NeuBesetztMarke>}
      {p.wechsel && <span data-testid={`${p.testId}-wechsel`} style={{ fontWeight: cssVars.fontWeights.semibold }}>{p.wechsel.text}</span>}
      {p.leibchen && (
        <span role="img" aria-label={p.leibchen.ariaLabel} data-testid={`${p.testId}-leibchen`} style={{ marginLeft: 'auto', display: 'inline-flex' }}>
          <MatchIcons.Shirt size={18} />
        </span>
      )}
      {p.wechsel && (
        <span style={balkenSpurStil} aria-hidden="true">
          <span
            data-testid={`${p.testId}-wechsel-balken`}
            style={{ display: 'block', height: '100%', background: cssVars.colors.primary, transformOrigin: 'left center', transform: `scaleX(${p.wechsel.anteil})` }}
          />
        </span>
      )}
    </div>
  );
}
