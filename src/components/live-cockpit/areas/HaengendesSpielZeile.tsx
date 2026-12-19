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
import type { HaengendesSpiel, RueckwegZumLaufenden } from '../model/haengend';

export interface HaengendesSpielZeileProps {
  spiele: readonly HaengendesSpiel[];
  onPruefen: (matchId: string) => void;
  /** @SL-277: Zeile zum geleiteten Spiel, solange ein hängendes zur Ansicht offen ist. */
  rueckweg?: RueckwegZumLaufenden;
}

export function HaengendesSpielZeile({ spiele, onPruefen, rueckweg }: HaengendesSpielZeileProps): ReactElement | null {
  const { t } = useTranslation('cockpit');
  if (spiele.length === 0 && rueckweg === undefined) { return null; }
  return (
    <>
      {rueckweg !== undefined && (
        <HinweisMitTaste
          ton="warn" symbol={<Icons.AlertTriangle size={iconSizeValues.md} />} titel={t('haengend.rueckweg', { nummer: rueckweg.nummer })}
          data-testid="match-hanging-back-row"
          taste={<ArbeitsTaste imHinweis onClick={rueckweg.onZurueck} data-testid="match-hanging-back">{t('haengend.zurueck', { nummer: rueckweg.nummer })}</ArbeitsTaste>}
        />
      )}
      {spiele.map((s) => (
        <HinweisMitTaste
          key={s.id} ton="warn" symbol={<Icons.AlertTriangle size={iconSizeValues.md} />} titel={t('haengend.text', { nummer: s.nummer })}
          data-testid="match-hanging-row"
          taste={<ArbeitsTaste imHinweis onClick={() => { onPruefen(s.id); }} data-testid={`match-hanging-check-${s.id}`} aria-label={t('haengend.pruefenAria', { nummer: s.nummer })}>{t('haengend.pruefen')}</ArbeitsTaste>}
        />
      ))}
    </>
  );
}
