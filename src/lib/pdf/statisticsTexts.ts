/**
 * Texte des Statistik-Berichts (@DR-065 bis @DR-071, @BM-058): alle Wörter aus `tournament:pdf.statistics.*` (DE und EN),
 * der Rang als Kurzform `short:tabellenkopf.rank`. Der Fair-Play-Kopf nennt keine festen Punktwerte: sie hängen vom Profil ab.
 */
import type { StatisticsChapter } from '../../core/statistics/chapters';
import type { PdfTranslator } from './translations';

export interface StatisticsTexts {
  s: (key: string, values?: Record<string, string | number>) => string;
  rankShort: string;
  title: string;
  fileSuffix: string;
  heading: (chapter: StatisticsChapter) => string;
  continued: (heading: string) => string;
  pageLabel: (page: number, total: number) => string;
}

export function buildStatisticsTexts(translate: PdfTranslator): StatisticsTexts {
  const s = (key: string, values?: Record<string, string | number>): string => translate(`pdf.statistics.${key}`, values);
  return {
    s,
    rankShort: translate('short:tabellenkopf.rank'),
    title: s('title'),
    fileSuffix: s('fileSuffix'),
    heading: chapter => s(`chapters.${chapter}`),
    continued: heading => s('continued', { chapter: heading }),
    pageLabel: (page, total) => translate('pdf.pageOf', { page, total }),
  };
}

/** Hinweis in der Fußzeile jeder Seite (@BM-058), im Kindermodus mit Zusatz (@DR-070: kein eigenes „nur intern“). */
export function pageNotice(translate: PdfTranslator, kidsMode: boolean): string {
  return translate(kidsMode ? 'pdf.statistics.noticeKids' : 'pdf.statistics.notice');
}
