/**
 * Einstieg „Folgen-Hinweise“ (B2b hf-xos.14; @TM-156, @TM-075, @TM-077): Knopf mit Zähler der offenen Hinweise, nur für die
 * Turnierleitung (`useFolgenHinweise`: manageLifecycle, Cloud-Turnier). Die Liste öffnet über `?folgen=1` (URL-ROUTING: Zustand in
 * der Adresse, Zurück schließt sie, Neuladen behält sie); `&hinweis=<id>` hebt einen Eintrag hervor (Sprung aus dem Abschluss).
 * Ein Baustein für alle Einhängestellen – Kopf der Verwaltung, Cockpit-Kopf und später der Arbeitsplatz (PR 3, @AZ-013 Z.2):
 * - `variant="kopf"`: Knopf mit Beschriftung und Zähler, bei offenen Hinweisen (am Handy `compact`: nur Zähler).
 * - `variant="cockpit"` (@FU-132): unauffällig – kleiner neutraler Zähler-Knopf ohne Beschriftung, keine Animation, nur bei offenen Hinweisen.
 * - Der Arbeitsplatz nutzt `useFolgenHinweise` + `FolgenHinweisDialog` mit eigener Auslöse-Stelle (Hinweiszeile), ohne Umbau hier.
 */
import { useSearchParams } from 'react-router-dom';
import type { CSSProperties } from 'react';
import { cssVars, iconSizeValues } from '../../design-tokens';
import { Icons } from '../../components/ui/Icons';
import type { Tournament } from '../../types/tournament';
import { useLooseT } from '../klaerungsliste/useLooseT';
import { FolgenHinweisDialog } from './FolgenHinweisDialog';
import { useFolgenHinweise, type FolgenHinweiseState } from './useFolgenHinweise';

export const FOLGEN_PARAM = 'folgen';
export const FOLGEN_HINWEIS_PARAM = 'hinweis';

const base: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: cssVars.spacing.xs, flex: 'none',
  minHeight: cssVars.touchTargets.minimum, minWidth: cssVars.touchTargets.minimum, padding: `0 ${cssVars.spacing.sm}`,
  borderRadius: cssVars.borderRadius.md, color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.sm,
  fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap',
};
const kopfStil: CSSProperties = {
  ...base, marginRight: cssVars.spacing.sm, fontWeight: cssVars.fontWeights.semibold,
  background: cssVars.colors.warningLight, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.warningBorder}`,
};
const cockpitStil: CSSProperties = {
  ...base, background: cssVars.colors.surface, border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.borderControl}`,
  color: cssVars.colors.textSecondary,
};
const badge: CSSProperties = {
  minWidth: cssVars.spacing.lg, padding: `0 ${cssVars.spacing.xs}`, borderRadius: cssVars.borderRadius.full,
  background: cssVars.colors.warning, color: cssVars.colors.onWarning, textAlign: 'center', fontVariantNumeric: 'tabular-nums',
};

export interface FolgenHinweisEinstiegProps {
  tournament: Tournament;
  compact?: boolean;
  variant?: 'kopf' | 'cockpit';
}

export function FolgenHinweisEinstieg(props: FolgenHinweisEinstiegProps) {
  const state = useFolgenHinweise(props.tournament.id);
  return <FolgenHinweisEinstiegAnzeige {...props} state={state} />;
}

/** Die Anzeige zu einem Zustand (Hook-frei): Einhängestellen mit eigenem Zustand und der Prüfstand nutzen sie direkt. */
export function FolgenHinweisEinstiegAnzeige({ tournament, compact = false, variant = 'kopf', state }: FolgenHinweisEinstiegProps & { state: FolgenHinweiseState }) {
  const t = useLooseT();
  const [params, setParams] = useSearchParams();
  const isOpen = state.enabled && params.get(FOLGEN_PARAM) === '1';
  const hinweisParam = Number(params.get(FOLGEN_HINWEIS_PARAM));
  const hervorgehoben = Number.isInteger(hinweisParam) && hinweisParam > 0 ? hinweisParam : undefined;
  const offen = state.offen.length;

  const setOpen = (value: boolean) => {
    const next = new URLSearchParams(params);
    if (value) { next.set(FOLGEN_PARAM, '1'); } else { next.delete(FOLGEN_PARAM); next.delete(FOLGEN_HINWEIS_PARAM); }
    setParams(next, { replace: !value });
  };

  const cockpit = variant === 'cockpit';
  const showButton = state.enabled && offen > 0;
  if (!showButton && !isOpen) {
    return null;
  }
  return (
    <>
      {showButton && (
        <button
          type="button"
          style={cockpit ? cockpitStil : kopfStil}
          onClick={() => setOpen(true)}
          data-testid={cockpit ? 'folgenhinweise-knopf-cockpit' : 'folgenhinweise-knopf'}
          aria-label={t('tournament:folgenhinweis.knopfAria', { offen })}
        >
          <span aria-hidden="true" style={{ display: 'flex' }}><Icons.ArrowRightLeft size={iconSizeValues.sm} /></span>
          {!compact && !cockpit && <span>{t('tournament:folgenhinweis.knopf')}</span>}
          <span style={cockpit ? undefined : badge} data-testid="folgenhinweise-zaehler">{offen}</span>
        </button>
      )}
      {isOpen && (
        <FolgenHinweisDialog
          isOpen
          onClose={() => setOpen(false)}
          tournament={tournament}
          state={state}
          {...(hervorgehoben === undefined ? {} : { hervorgehoben })}
        />
      )}
    </>
  );
}
