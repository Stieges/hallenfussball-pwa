/**
 * Texte des Statistik-Reports (@ET-053, @ET-054): alle Wörter aus `tournament:pdf.statistics.*` (DE und EN), der Rang als
 * Kurzform `short:tabellenkopf.rank`. Der Fair-Play-Kopf nennt keine festen Punktwerte (F3b1): sie hängen vom Profil ab.
 */
import type { PdfTranslator } from './translations';

export interface StatisticsTexts {
  title: string;
  fileSuffix: string;
  scorersTitle: string;
  scorersEmpty: string;
  fairPlayTitle: string;
  scorerHead: string[];
  fairPlayHead: string[];
}

export function buildStatisticsTexts(translate: PdfTranslator): StatisticsTexts {
  const s = (key: string): string => translate(`pdf.statistics.${key}`);
  const rank = translate('short:tabellenkopf.rank');
  return {
    title: s('title'),
    fileSuffix: s('fileSuffix'),
    scorersTitle: s('scorersTitle'),
    scorersEmpty: s('scorersEmpty'),
    fairPlayTitle: s('fairPlayTitle'),
    scorerHead: [rank, s('player'), s('team'), s('goals'), s('assists')],
    fairPlayHead: [rank, s('team'), s('points'), s('yellow'), s('yellowRed'), s('time'), s('red')],
  };
}
