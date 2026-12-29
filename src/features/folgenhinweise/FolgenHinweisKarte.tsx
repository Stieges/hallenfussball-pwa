/**
 * Eine Karte der Liste „Folgen-Hinweise“ (B2b hf-xos.14): Spiel und Seite, der Satz (`describeFolgenHinweis`), „Zum Spiel“ und –
 * nur bei offenen Hinweisen mit Recht, Netz und laufendem Turnier – „So belassen“ (Art `started_follow_up`/`manual_kept`) bzw.
 * „Verstanden“ (Art `released`, @TM-155). Nie angeboten: das Folgespiel mit einem anderen Team neu zu besetzen (@EK-016).
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import { Button } from '../../components/ui/Button';
import { Icons } from '../../components/ui/Icons';
import { cssVars, iconSizeValues } from '../../design-tokens';
import type { FolgenHinweis } from '../../core/repositories/bracketNoticesCloud';
import type { HinweisBeschreibung } from './model/hinweisText';
import { useLooseT } from '../klaerungsliste/useLooseT';

export interface FolgenHinweisKarteProps {
  hinweis: FolgenHinweis;
  beschreibung: HinweisBeschreibung;
  hervorgehoben: boolean;
  /** `false` = lesend (erledigt, ohne Netz, Turnier abgeschlossen): keine schreibende Taste. */
  erledigenErlaubt: boolean;
  /** Ohne Netz: Taste sichtbar, aber gesperrt. */
  gesperrt: boolean;
  busy: boolean;
  onZumSpiel: () => void;
  onErledigen: () => void;
}

const karte = (hervorgehoben: boolean): CSSProperties => ({
  display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm, minWidth: 0, padding: cssVars.spacing.md,
  borderRadius: cssVars.borderRadius.md, background: cssVars.colors.surface,
  border: `${hervorgehoben ? cssVars.borderWidth.medium : cssVars.borderWidth.thin} solid ${hervorgehoben ? cssVars.colors.warningBorderStrong : cssVars.colors.border}`,
});
const kopf: CSSProperties = { display: 'flex', alignItems: 'center', gap: cssVars.spacing.sm, color: cssVars.colors.textPrimary, fontWeight: cssVars.fontWeights.semibold, fontSize: cssVars.fontSizes.md };
const satzStil: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.md, color: cssVars.colors.textPrimary, overflowWrap: 'break-word' };
const reihe: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: cssVars.spacing.sm };

export function FolgenHinweisKarte(p: FolgenHinweisKarteProps) {
  const t = useLooseT();
  const wurzel = useRef<HTMLDivElement>(null);
  const erledigt = p.hinweis.resolvedAt !== undefined;
  useEffect(() => {
    if (p.hervorgehoben) {
      wurzel.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [p.hervorgehoben]);
  const id = p.hinweis.id;
  return (
    <div ref={wurzel} style={karte(p.hervorgehoben)} data-testid={`folgenhinweis-karte-${id}`} data-hervorgehoben={String(p.hervorgehoben)}>
      <div style={kopf}>
        {!erledigt && <span style={{ color: cssVars.colors.warning, display: 'flex' }} aria-hidden="true"><Icons.AlertTriangle size={iconSizeValues.sm} /></span>}
        <span data-testid="folgenhinweis-spiel">{p.beschreibung.spiel}</span>
        <span style={{ color: cssVars.colors.textSecondary, fontWeight: cssVars.fontWeights.normal }}>· {p.beschreibung.seite}</span>
      </div>
      <p style={satzStil} data-testid={`folgenhinweis-satz-${id}`}>{p.beschreibung.satz}</p>
      {!erledigt && p.beschreibung.zusatz !== undefined && <p style={satzStil} data-testid={`folgenhinweis-zusatz-${id}`}>{p.beschreibung.zusatz}</p>}
      <div style={reihe}>
        <Button variant="secondary" onClick={p.onZumSpiel} data-testid={`folgenhinweis-zum-spiel-${id}`} aria-label={t('tournament:folgenhinweis.zumSpielAria', { spiel: p.beschreibung.spiel, seite: p.beschreibung.seite })}>
          {t('tournament:folgenhinweis.zumSpiel', { spiel: p.beschreibung.spiel })}
        </Button>
        {!erledigt && p.erledigenErlaubt && (
          <Button variant="secondary" disabled={p.gesperrt || p.busy} onClick={p.onErledigen} data-testid={`folgenhinweis-belassen-${id}`}>
            {t(p.hinweis.kind === 'released' ? 'tournament:folgenhinweis.verstanden' : 'tournament:folgenhinweis.belassen')}
          </Button>
        )}
      </div>
    </div>
  );
}
