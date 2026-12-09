/**
 * HaengendesSpielZeile (@SL-264, @SL-276): eigene Zeile mit Warnzeichen über der Spielkarte – „Spiel 9 ist noch offen – beenden oder prüfen“.
 * Steht ohne Tippen da, solange das ältere Spiel offen ist (auch nach dem Neuladen), und sperrt nichts. „Prüfen“ öffnet das hängende Spiel zur
 * Ansicht; von dort lässt es sich beenden (Plan Spiel fortsetzen, Frage 6, „gilt nach Vorschlag“). Ein Kasten je hängendem Spiel.
 */
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { iconSizeValues } from '../../../design-tokens';
import { Icons } from '../../ui/Icons';
import { ArbeitsTaste } from '../../ui/molecules/ArbeitsTaste';
import { HinweisMitTaste } from '../../ui/molecules/HinweisMitTaste';

export interface HaengendesSpiel {
  id: string;
  /** Spielnummer, wie sie im Spielplan steht. */
  nummer: number;
}

export interface HaengendesSpielZeileProps {
  spiele: readonly HaengendesSpiel[];
  onPruefen: (matchId: string) => void;
}

export function HaengendesSpielZeile({ spiele, onPruefen }: HaengendesSpielZeileProps): ReactElement | null {
  const { t } = useTranslation('cockpit');
  if (spiele.length === 0) { return null; }
  return (
    <>
      {spiele.map((s) => (
        <HinweisMitTaste
          key={s.id} ton="warn" symbol={<Icons.AlertTriangle size={iconSizeValues.md} />} titel={t('haengend.text', { nummer: s.nummer })}
          data-testid="match-hanging-row"
          taste={<ArbeitsTaste imHinweis onClick={() => { onPruefen(s.id); }} data-testid={`match-hanging-check-${s.id}`}>{t('haengend.pruefen')}</ArbeitsTaste>}
        />
      ))}
    </>
  );
}
