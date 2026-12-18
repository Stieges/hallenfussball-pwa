/**
 * Der eine Knopf „Offene Punkte“ (@TM-110, @FU-131, @FU-132; Variante A des Mockups, Daniel 18.12.): Pille aus Symbol, Beschriftung und Zahl,
 * gebaut aus `StatusPille` (gleiche Warnform wie die Statuszeile, Regel 9 „Gleiches sieht gleich aus“).
 * - `variant="kopf"` (Kopf der Verwaltung): Warnton mit Zahl; ohne offene Punkte ruhig mit Haken und ohne Zahl.
 * - `variant="cockpit"` (Cockpit-Kopf, @FU-132): unauffällig – neutraler Ton, keine Animation, am Handy nur Symbol und Zahl; ohne offene Punkte
 *   zeigt der Aufrufer ihn gar nicht.
 */
import type { ReactElement } from 'react';
import { cssVars, iconSizeValues } from '../../design-tokens';
import { Icons } from '../../components/ui/Icons';
import { StatusPille } from '../../components/ui/atoms/StatusPille';
import { useLooseT } from '../klaerungsliste/useLooseT';
import { ZahlMarke } from '../../components/ui/atoms/ZahlMarke';

export interface OffenePunkteKnopfProps {
  variant: 'kopf' | 'cockpit';
  /** Zahl im Knopf: Kopf = `gesamt`, Cockpit = `sperrend`. */
  zahl: number;
  /** Cockpit am Handy: ohne Beschriftung. */
  schmal?: boolean;
  onOeffnen: () => void;
}

export function OffenePunkteKnopf({ variant, zahl, schmal = false, onOeffnen }: OffenePunkteKnopfProps): ReactElement {
  const t = useLooseT();
  const cockpit = variant === 'cockpit';
  const leer = zahl === 0;
  const symbol = leer ? <Icons.CheckCircle size={iconSizeValues.sm} /> : <Icons.ClipboardList size={iconSizeValues.sm} />;
  return (
    <StatusPille
      ton={cockpit ? 'neutral' : leer ? 'ok' : 'warn'}
      symbol={symbol}
      aktion={{ art: 'ausloesen', onClick: onOeffnen }}
      lesetext={leer ? t('tournament:offenePunkte.knopfAriaKeine') : t('tournament:offenePunkte.knopfAria', { count: zahl })}
      data-testid={cockpit ? 'offene-punkte-knopf-cockpit' : 'offene-punkte-knopf'}
    >
      {!(cockpit && schmal) && <span>{t('tournament:offenePunkte.knopf')}</span>}
      {!leer && (
        <span style={{ display: 'inline-flex', marginLeft: cockpit && schmal ? 0 : cssVars.spacing.xs }}>
          <ZahlMarke zahl={zahl} dezent={cockpit} data-testid="offene-punkte-zaehler" />
        </span>
      )}
    </StatusPille>
  );
}
