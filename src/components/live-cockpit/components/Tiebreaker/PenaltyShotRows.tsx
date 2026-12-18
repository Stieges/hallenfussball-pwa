/**
 * Stand und Verlauf des Strafstoßschießens: je Team eine Zeile (Name, Stand rechts daneben, darunter die Punktreihe), darunter die Legende.
 * Die Zahl der Runden kommt aus der Einstellung „Schützen je Team“; danach folgen Sudden-Death-Runden (Rundennummer gepunktet unterstrichen).
 * Die Schützennummer steht klein unter dem Punkt, wenn sie eingetragen ist. Kein Textverlauf daneben.
 */
import type { CSSProperties, ReactElement } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { cssVars } from '../../../../design-tokens';
import type { PenaltyShot } from './penaltyShootoutLogic';
import { PenaltyMark, type PenaltyMarkState } from './PenaltyMark';

interface PenaltyShotRowsProps {
  shots: PenaltyShot[];
  homeTeamName: string;
  awayTeamName: string;
  /** Schützen je Team laut Einstellung. */
  rounds: number;
  /** Zahl der gezeigten Runden (Einstellung, bei Sudden Death mehr). */
  columns: number;
  entschieden: boolean;
  homeScore: number;
  awayScore: number;
}

type Team = 'home' | 'away';

const karteStil: CSSProperties = {
  background: cssVars.colors.surfaceLight, borderRadius: cssVars.borderRadius.md, padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`,
  containerType: 'inline-size', display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm,
};
const reihenStil = (n: number): CSSProperties => ({
  display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm,
  ['--penalty-mark' as string]: `min(${cssVars.iconSizes.lg}, calc((100cqw - (${n} - 1) * ${cssVars.spacing.xs}) / ${n}))`,
});
const gitterStil = (n: number): CSSProperties => ({ display: 'grid', gridTemplateColumns: `repeat(${n}, var(--penalty-mark))`, columnGap: cssVars.spacing.xs });
const nameZeileStil: CSSProperties = { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: cssVars.spacing.md };
const nameStil: CSSProperties = { fontSize: cssVars.fontSizes.md, fontWeight: cssVars.fontWeights.bold, minWidth: 0, overflowWrap: 'anywhere', lineHeight: 1.2 };
const standStil: CSSProperties = { fontSize: cssVars.fontSizes.xxl, fontWeight: cssVars.fontWeights.extrabold, fontVariantNumeric: 'tabular-nums', lineHeight: 1, flex: 'none' };
const nrKopfStil = (sd: boolean): CSSProperties => ({
  fontSize: cssVars.fontSizes.sm, fontWeight: cssVars.fontWeights.semibold, textAlign: 'center',
  color: sd ? cssVars.colors.textPrimary : cssVars.colors.textSecondary,
  ...(sd ? { textDecoration: 'underline dotted', textUnderlineOffset: cssVars.spacing.xs } : {}),
});
const zelleStil: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: cssVars.spacing.xs, minWidth: 0 };
const nrStil: CSSProperties = { fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textSecondary, lineHeight: 1 };
const legendeStil: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: `${cssVars.spacing.xs} ${cssVars.spacing.md}`, fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textSecondary };
const legendeEintragStil: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: cssVars.spacing.xs };

export function PenaltyShotRows({ shots, homeTeamName, awayTeamName, rounds, columns, entschieden, homeScore, awayScore }: PenaltyShotRowsProps): ReactElement {
  const { t } = useTranslation('cockpit');
  const homeShots = shots.filter((s) => s.team === 'home').length;
  const nextTeam: Team = homeShots <= shots.length - homeShots ? 'home' : 'away';
  const name = (team: Team): string => (team === 'home' ? homeTeamName : awayTeamName);

  const zelle = (team: Team, runde: number): ReactElement => {
    const schuss = shots.find((s) => s.team === team && s.round === runde);
    const geschossen = shots.filter((s) => s.team === team).length;
    const jetzt = !entschieden && nextTeam === team && geschossen === runde - 1;
    const state: PenaltyMarkState = schuss ? (schuss.scored ? 'scored' : 'missed') : jetzt ? 'current' : 'open';
    const nr = schuss?.shooterNumber;
    let label: string;
    if (schuss) {
      const ohne = schuss.scored ? t('strafstoss.eintrag.treffer', { team: name(team) }) : t('strafstoss.eintrag.fehlschuss', { team: name(team) });
      const mit = schuss.scored ? t('strafstoss.eintrag.trefferNr', { team: name(team), nummer: nr }) : t('strafstoss.eintrag.fehlschussNr', { team: name(team), nummer: nr });
      label = nr === undefined ? ohne : mit;
    } else {
      label = t(jetzt ? 'strafstoss.marke.amSchuss' : 'strafstoss.marke.offen', { team: name(team), runde });
    }
    return (
      <div key={runde} style={zelleStil}>
        <PenaltyMark state={state} label={label} testId={`penalty-shot-${runde}-${team}`} />
        {nr !== undefined && <span style={nrStil} data-testid={`penalty-shot-${runde}-${team}-nr`}>{nr}</span>}
      </div>
    );
  };

  const reihe = (team: Team, punkte: number): ReactElement => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: cssVars.spacing.xs }} data-testid={`penalty-row-${team}`}>
      <div style={nameZeileStil}>
        <span style={nameStil}>{name(team)}</span>
        <span style={standStil} data-testid={`penalty-score-${team}`}>{punkte}</span>
      </div>
      <div style={gitterStil(columns)}>{Array.from({ length: columns }, (_, i) => zelle(team, i + 1))}</div>
    </div>
  );

  return (
    <section style={karteStil} aria-label={t('strafstoss.stand')} data-testid="penalty-rows">
      <div style={reihenStil(columns)}>
        <div style={gitterStil(columns)} aria-hidden="true">
          {Array.from({ length: columns }, (_, i) => <span key={i} style={nrKopfStil(i >= rounds)}>{i + 1}</span>)}
        </div>
        {reihe('home', homeScore)}
        {reihe('away', awayScore)}
      </div>
      <div style={legendeStil} aria-hidden="true" data-testid="penalty-legend">
        <span style={legendeEintragStil}><PenaltyMark state="scored" label="" size={cssVars.iconSizes.xs} />{t('strafstoss.legende.treffer')}</span>
        <span style={legendeEintragStil}><PenaltyMark state="missed" label="" size={cssVars.iconSizes.xs} />{t('strafstoss.legende.daneben')}</span>
        <span style={legendeEintragStil}><PenaltyMark state="open" label="" size={cssVars.iconSizes.xs} />{t('strafstoss.legende.offen')}</span>
        {!entschieden && <span style={legendeEintragStil}><span style={{ display: 'inline-flex', margin: `0 ${cssVars.spacing.xs}` }}><PenaltyMark state="current" label="" size={cssVars.iconSizes.xs} /></span>{t('strafstoss.legende.amSchuss')}</span>}
        {columns > rounds && (
          <span style={legendeEintragStil}>
            <span><Trans ns="cockpit" i18nKey="strafstoss.legende.suddenDeath" values={{ runde: rounds + 1 }} components={{ u: <u style={{ textDecorationStyle: 'dotted', color: cssVars.colors.textPrimary, fontWeight: cssVars.fontWeights.semibold }} /> }} /></span>
          </span>
        )}
      </div>
    </section>
  );
}
