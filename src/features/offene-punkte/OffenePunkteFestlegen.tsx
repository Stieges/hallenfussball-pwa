/**
 * Abschnitt „Finalrunde“ der Ansicht „Offene Punkte“ (hf-pt8f, @TM-062, @TM-240): je Spiel ohne Festlegung eine Zeile
 * mit Spiel und Aufgabe; der Tipp führt zum Dialog.
 */
import type { CSSProperties, RefObject } from 'react';
import { ZahlMarke } from '../../components/ui/atoms/ZahlMarke';
import { Icons } from '../../components/ui/Icons';
import type { AdvancementGame } from '../../core/services/openAdvancements';
import { cssVars, iconSizeValues } from '../../design-tokens';
import type { Tournament } from '../../types/tournament';
import { advancementMatchName } from '../advancement/advancementNames';
import { useLooseT } from '../klaerungsliste/useLooseT';

export interface OffenePunkteFestlegenProps {
  tournament: Tournament;
  games: readonly AdvancementGame[];
  onFestlegen: (matchId: string) => void;
  abschnittRef: RefObject<HTMLElement | null>;
  style: CSSProperties;
}

const kopf: CSSProperties = { display: 'flex', alignItems: 'center', gap: cssVars.spacing.sm };
const titel: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.lg, fontWeight: cssVars.fontWeights.extrabold, color: cssVars.colors.textPrimary };
const zeile: CSSProperties = { display: 'grid', gridTemplateColumns: `minmax(0, 1fr) ${cssVars.iconSizes.md}`, alignItems: 'center', gap: cssVars.spacing.sm, width: '100%', minHeight: cssVars.touchTargets.primary, padding: cssVars.spacing.md, textAlign: 'left', fontFamily: cssVars.fontFamilies.body, background: cssVars.colors.surface, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.borderControl}`, borderRadius: cssVars.borderRadius.md, color: cssVars.colors.textPrimary, cursor: 'pointer' };
const texte: CSSProperties = { display: 'grid', gap: cssVars.spacing.xs, minWidth: 0 };
const haupt: CSSProperties = { fontSize: cssVars.fontSizes.md, fontWeight: cssVars.fontWeights.semibold, overflowWrap: 'break-word' };
const zusatz: CSSProperties = { fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textSecondary };

export function OffenePunkteFestlegen({ tournament, games, onFestlegen, abschnittRef, style }: OffenePunkteFestlegenProps) {
  const t = useLooseT();
  return (
    <section ref={abschnittRef} style={style} aria-label={t('tournament:advancement.sectionTitleCount', { count: games.length })} data-testid="offene-punkte-abschnitt-festlegen">
      <div style={kopf}>
        <h3 style={titel}>{t('tournament:advancement.sectionTitle')}</h3>
        <ZahlMarke zahl={games.length} versteckt data-testid="offene-punkte-zahl-festlegen" />
      </div>
      {games.map((game) => {
        const match = tournament.matches.find((candidate) => candidate.id === game.match.id) ?? game.match;
        return (
          <button key={match.id} type="button" style={zeile} onClick={() => { onFestlegen(match.id); }} data-testid={`offene-punkte-festlegen-${match.id}`}>
            <span style={texte}>
              <span style={haupt}>
                {t(`tournament:advancement.title${game.task === 'places' ? 'Places' : 'Advance'}`, { match: advancementMatchName(match, t) })}
              </span>
              <span style={zusatz}>{t('tournament:advancement.bothAbsent')}</span>
            </span>
            <span style={{ color: cssVars.colors.textSecondary, display: 'flex' }} aria-hidden="true"><Icons.ChevronRight size={iconSizeValues.md} /></span>
          </button>
        );
      })}
    </section>
  );
}
