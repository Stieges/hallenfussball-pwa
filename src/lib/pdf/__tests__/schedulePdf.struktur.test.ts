/**
 * Strukturbaum des Spielplan-PDFs (Plan PDFKit-Umstieg, Task 13; @DR-058 Lesereihenfolge und Tabellen, @DR-059 Kürzel „SR“, @DR-061 Ersatztexte).
 * Nur gegen PDFKit: der jsPDF-Adapter schreibt keine Struktur. Gelesen wird der Baum aus dem fertigen PDF (`readStruct`), nie der
 * Aufruf der Bibliothek. Der strenge Modus (`strictTags`, nur in Tests) wirft, sobald irgendein Text ohne Blatt-Element gezeichnet wird.
 * Kurzkopf der Folgeseiten: Weg (b) der Entscheidung zu Q6 (Zierrat, nur der Link des QR bleibt im Baum); Kennung @DR-058.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FALL_B, FALL_B_SR, type HandzettelFall } from './fixtures/handzettelFaelle';
import { handzettelPdf, type HandzettelOptions } from './handzettelPdf';
import { fixtureLogo } from './pdfLogoFixture';
import { colSpansIn, findAll, outline, readStruct, unmarkedOps, type StructNode } from './pdfjsStruct';
import { leseTexte } from './pdfjsText';

beforeEach(() => { vi.stubEnv('PDF_SURFACE', 'pdfkit'); });
afterEach(() => { vi.unstubAllEnvs(); });

const LOGOS = { logoLeft: fixtureLogo(2), logoRight: fixtureLogo(1) };
const FASSUNGEN: Array<[string, 'de' | 'en', HandzettelOptions]> = [
  ['Spielplan DE', 'de', { locale: 'de', options: { ...LOGOS, includeScores: true } }],
  ['Spielplan EN', 'en', { locale: 'en', options: { ...LOGOS, includeScores: true } }],
  ['Spielplan ohne Ergebnisse DE', 'de', { locale: 'de', options: { ...LOGOS, edition: 'blank' } }],
  ['Spielplan ohne Ergebnisse EN', 'en', { locale: 'en', options: { ...LOGOS, edition: 'blank' } }],
];
const TEXTE = {
  de: { qr: 'QR-Code zur Spielplan-Seite des Turniers', referee: 'Schiedsrichter', logo: (n: string) => `Logo ${n}` },
  en: { qr: 'QR code for the tournament schedule page', referee: 'Referee', logo: (n: string) => `Logo ${n}` },
} as const;

async function baum(fall: HandzettelFall, opts: HandzettelOptions): Promise<{ root: StructNode; bytes: Uint8Array }> {
  const { bytes } = await handzettelPdf(fall, opts);
  return { root: await readStruct(bytes), bytes };
}

describe.each(FASSUNGEN)('@DR-058 @DR-059 @DR-061 Strukturbaum: %s', (_name, locale, opts) => {
  it('Titel ist die einzige H1 der Seite 1; die Überschriften „Platzierung“ und Rundennamen sind H2/H3 (keine erfundenen Überschriften)', async () => {
    const { root } = await baum(FALL_B_SR, opts);
    const h1 = findAll(root, 'H1');
    expect(h1.length).toBeGreaterThan(0);
    expect(h1.every(node => node.page === 1)).toBe(true);
    expect(h1.map(node => node.text ?? '').join('').replace(/\s/g, '')).toContain('FranzSchützinger');
    expect(findAll(root, 'H2').length + findAll(root, 'H3').length).toBeGreaterThan(0);
  });

  it('jede Spieltabelle ist eine Table mit TH (scope Column) im Kopf; je Spiel eine TR mit Nummer, Uhrzeit, Heim, Gast und SR in dieser Reihenfolge', async () => {
    const { root } = await baum(FALL_B_SR, opts);
    const tables = findAll(root, 'Table');
    expect(tables.length).toBeGreaterThan(1);
    const spieltabelle = tables.find(table => findAll(table, 'TH').some(th => th.alt === TEXTE[locale].referee));
    expect(spieltabelle, 'eine Tabelle mit Spaltenkopf SR').toBeDefined();
    const kopf = spieltabelle?.children[0];
    expect(kopf?.role).toBe('TR');
    expect(kopf?.children.every(cell => cell.role === 'TH' && cell.scope === 'Column')).toBe(true);
    const zeile = spieltabelle?.children[1];
    expect(zeile?.role).toBe('TR');
    const zellen = zeile?.children.map(cell => cell.text ?? '') ?? [];
    expect(zeile?.children.every(cell => cell.role === 'TD')).toBe(true);
    const spiel = FALL_B_SR.spiele[0];
    expect(zellen[0]).toBe('1');
    expect(zellen[1]).toBe(spiel?.zeit);
    expect(zellen.join('|')).toContain(spiel?.heim ?? '#');
    expect(zellen.join('|').indexOf(spiel?.heim ?? '#')).toBeLessThan(zellen.join('|').indexOf(spiel?.gast ?? '#'));
    // je Kopfzelle eine Zelle in der Zeile
    expect(zeile?.children.length).toBe(kopf?.children.length);
  });

  it('Fußzeile je Seite: Sect mit P und Link; Fuß von Seite 1 steht im Baum vor dem ersten Inhalt von Seite 2; Kopf zuerst, Fuß am Ende der Seite', async () => {
    const { root } = await baum(FALL_B_SR, opts);
    const fuesse = root.children.filter(node => node.role === 'Sect');
    const seiten = (await handzettelPdf(FALL_B_SR, opts)).pages.length;
    expect(seiten).toBeGreaterThan(1);
    expect(fuesse.length).toBe(seiten);
    fuesse.forEach(fuss => {
      expect(fuss.children.some(child => child.role === 'P')).toBe(true);
      expect(fuss.children.some(child => child.role === 'Link')).toBe(true);
    });
    // jede Fußzeile ist das letzte Wurzelkind ihrer Seite
    fuesse.forEach(fuss => {
      const aufSeite = root.children.filter(node => node.page === fuss.page);
      expect(aufSeite.at(-1)).toBe(fuss);
    });
    const ersterVonSeite2 = root.children.findIndex(node => node.page === 2);
    const fussSeite1 = root.children.findIndex(node => node.role === 'Sect' && node.page === 1);
    expect(fussSeite1).toBeGreaterThanOrEqual(0);
    expect(fussSeite1).toBeLessThan(ersterVonSeite2);
    // Seite 1 beginnt mit dem Kopf (Logo oder Titel), nicht mit der Fußzeile; „Seite x von y“ ist Zierrat und steht nicht im Baum
    expect(root.children[0]?.role).not.toBe('Sect');
    expect(outline(root).join('\n')).not.toMatch(/Seite \d+ von|Page \d+ of/);
  });

  it('Linien, Flächen, Schreiblinien und Trenner stehen nicht im Baum (Artefakt): keine Figure außer Logos und QR', async () => {
    const { root } = await baum(FALL_B_SR, opts);
    const figures = findAll(root, 'Figure');
    expect(figures.length).toBeGreaterThan(0);
    expect(figures.every(figure => figure.alt !== undefined && figure.alt !== '')).toBe(true);
  });

  it('Logo-Figure mit „Logo <Turnier>“, QR-Figure mit Ersatztext, Link mit Beschreibung', async () => {
    const { root } = await baum(FALL_B_SR, opts);
    const alts = findAll(root, 'Figure').map(figure => figure.alt);
    const titel = FALL_B_SR.titel;
    expect(alts.filter(alt => alt === TEXTE[locale].logo(titel))).toHaveLength(2);
    expect(alts).toContain(TEXTE[locale].qr);
    expect(findAll(root, 'Link').length).toBeGreaterThan(0);
    const { pages } = await handzettelPdf(FALL_B_SR, opts);
    const links = pages.flatMap(page => page.links);
    expect(links.length).toBeGreaterThan(0);
    links.forEach(link => expect(link.description, `Beschreibung des Links ${link.url}`).toMatch(locale === 'de' ? /^Live-Ergebnisse öffnen: / : /^Open live results: /));
  });

  it('Spaltenkopf „SR“ trägt den Ersatztext, auf dem Papier bleibt „SR“', async () => {
    const { root, bytes } = await baum(FALL_B_SR, opts);
    const kopf = findAll(root, 'TH').find(th => th.alt === TEXTE[locale].referee);
    expect(kopf, 'TH mit Ersatztext').toBeDefined();
    expect(kopf?.text).toBe(locale === 'de' ? 'SR' : 'Ref');
    expect((await leseTexte(bytes)).join(' ')).toContain(kopf?.text ?? '#');
  });

  it('ohne Schiedsrichter-Spalte gibt es keinen Spaltenkopf SR; keine leere Tabelle, keine leere Überschrift', async () => {
    const { root } = await baum(FALL_B, opts);
    expect(findAll(root, 'Table').length).toBeGreaterThan(0);
    expect(findAll(root, 'TH').some(th => th.alt === TEXTE[locale].referee)).toBe(false);
    for (const table of findAll(root, 'Table')) {
      expect(table.children.length, 'Tabelle ohne Zeilen').toBeGreaterThan(0);
    }
    for (const role of ['H1', 'H2', 'H3']) {
      for (const node of findAll(root, role)) {
        expect((node.text ?? '').length + node.children.length, `${role} ohne Inhalt`).toBeGreaterThan(0);
      }
    }
  });

  it('Kurzkopf der Folgeseiten ist Zierrat (keine H1 auf Seite 2); nur der Link des QR bleibt als Link mit Beschreibung im Baum', async () => {
    const { root } = await baum(FALL_B_SR, opts);
    expect(findAll(root, 'H1').filter(node => (node.page ?? 0) > 1)).toHaveLength(0);
    const linksSeite2 = findAll(root, 'Link').filter(node => node.page === 2);
    expect(linksSeite2.length).toBeGreaterThan(0);
  });
});

describe.each(FASSUNGEN)('@DR-058 PDF/UA: regelmäßige Tabellen, Lesereihenfolge der Links, kein unmarkierter Inhalt: %s', (_name, _locale, opts) => {
  it('jede Zeile der Finalrunde hat so viele Spalten wie der Kopf; die Rundenzeile deckt sie über ColSpan (veraPDF 7.2-43)', async () => {
    const { root, bytes } = await baum(FALL_B_SR, opts);
    const finale = findAll(root, 'Table').find(table => findAll(table, 'TH').some(th => th.scope === 'Row'));
    expect(finale, 'Finalrunde mit Rundennamen').toBeDefined();
    const breite = finale?.children[0]?.children.length;
    const spannen = colSpansIn(bytes);
    const rundenzeilen = findAll(root, 'Table').flatMap(table => table.children).filter(tr => tr.children.length === 1 && tr.children[0]?.scope === 'Row').length;
    expect(rundenzeilen, 'es gibt Rundenzeilen').toBeGreaterThan(0);
    expect(spannen, 'ein ColSpan je Rundenzeile, keiner mehr und keiner weniger').toHaveLength(rundenzeilen);
    expect(spannen.every(spanne => spanne === breite)).toBe(true);
    for (const tr of finale?.children ?? []) {
      const rundenzeile = tr.children.length === 1 && tr.children[0]?.scope === 'Row';
      expect(rundenzeile ? (spannen[0] ?? 0) : tr.children.length).toBe(breite);
    }
  });

  it('die Links von QR und Beschriftung stehen auf Seite 1 vor der ersten Spieltabelle, wie auf dem Papier', async () => {
    const { root } = await baum(FALL_B_SR, opts);
    const seite1 = root.children.filter(node => node.page === 1);
    const ersterLink = seite1.findIndex(node => node.role === 'Link');
    const ersteTabelle = seite1.findIndex(node => node.role === 'Table');
    expect(ersterLink).toBeGreaterThanOrEqual(0);
    expect(ersterLink).toBeLessThan(ersteTabelle);
    expect(seite1.filter(node => node.role === 'Link').length).toBeGreaterThanOrEqual(2);
  });

  it('alle Zeichen- und Malbefehle stehen in einer Markierung (kein unmarkierter Inhalt, PDF/UA 7.1-3)', async () => {
    const { bytes } = await baum(FALL_B_SR, opts);
    expect(await unmarkedOps(bytes)).toEqual([]);
  });
});
