/**
 * Ersatz- und Beschreibungstexte für Vorlese-Programme (`pdf.a11y.*`, Plan PDFKit-Umstieg Task 13; @DR-061). Sie stehen nur im
 * Strukturbaum und in den Link-Beschreibungen, nie auf dem Papier. Alle Wörter kommen aus `tournament:pdf.a11y.*` (DE und EN).
 */
import type { PdfLocale, PdfTranslator } from './translations';

export interface PdfA11yTexts {
  /** Ersatztext einer Turniergrafik: „Logo <Turniername>“. */
  logoAlt(name: string): string;
  /** Ersatztext des Zuschauer-QR. */
  qrAlt: string;
  /** Beschreibung eines Links zur Zuschauer-Seite; `address` ist die kurze Adresse ohne „https://“. */
  linkDescription(address: string): string;
  /** Ersatztext der Kurzform im Spaltenkopf der Schiedsrichter („SR“ bzw. „Ref“) und diese Kurzform selbst, damit der Zeichner die Spalte erkennt. */
  refereeColumn: string;
  refereeShort: string;
  /** Ausgeschriebene Fassungen der Kennzeichen „n. V.“ und „i. E.“ in Ergebniszellen. */
  afterExtraTime: string;
  afterShootout: string;
}

/** `refereeShort` (die Kurzform im Tabellenkopf) kommt aus `translations.ts`, dem einzigen Ort für Schlüssel des Namensraums `short`. */
export function a11yTexts(translate: PdfTranslator, _locale: PdfLocale): Omit<PdfA11yTexts, 'refereeShort'> {
  return {
    logoAlt: name => translate('pdf.a11y.logoAlt', { name }),
    qrAlt: translate('pdf.a11y.qrAlt'),
    linkDescription: address => translate('pdf.a11y.linkDescription', { address }),
    refereeColumn: translate('pdf.a11y.refereeColumn'),
    afterExtraTime: translate('pdf.a11y.afterExtraTime'),
    afterShootout: translate('pdf.a11y.afterShootout'),
  };
}
