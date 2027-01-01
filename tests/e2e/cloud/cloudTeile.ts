/**
 * Aufteilung der Cloud-Tests in zwei Teile (@TA-048): Die CI fährt je Teil einen eigenen lokalen Stack (e2e-cloud.yml,
 * `CLOUD_TEIL` 1 und 2). Teil 1 sind die Dateien unten, Teil 2 ist alles Übrige – eine neue Datei läuft also von selbst
 * in Teil 2. Ohne `CLOUD_TEIL` (lokal) läuft alles. Nicht `--shard`: Playwright teilt nach Anzahl in Dateireihenfolge,
 * die übersprungenen Handy-Fälle zählen mit (gemessen 96 gegen 11 Testminuten).
 *
 * Gewählt nach der Testdauer je Datei aus sechs CI-Läufen (31.12./01.01.), beide Teile etwa 54 Testminuten. Beim
 * Umhängen zwei Dinge beachten: gleiche Dauer, und die schweren Dateien mit mehreren Browsern je Test (turniertag,
 * nikolaus, weiterkommen, hallenton, zeiten-abbruch, monitor-sofort) auf beide Teile verteilen. Lagen sie alle in einem
 * Teil, liefen vier davon gleichzeitig, und ein Seitenaufbau überschritt seine 15 Sekunden (Lauf 53104279470).
 * Wächter: scripts/__tests__/cloudAufteilung.test.ts.
 */
export const CLOUD_TEIL_1 = [
  'assistent-oeffnet-vollstaendig.cloud.spec.ts',
  'endstand-gruppen-ohne-finalrunde.cloud.spec.ts',
  'feldsteuerung.cloud.spec.ts',
  'hallenton.cloud.spec.ts',
  'helfer-team.cloud.spec.ts',
  'klaerungsliste-360.cloud.spec.ts',
  'leibchen.cloud.spec.ts',
  'neustart-offline.cloud.spec.ts',
  'nikolaus.spec.ts',
  'offline-robustheit-2.cloud.spec.ts',
  'offline-robustheit.cloud.spec.ts',
  'spielplan-tauschen.cloud.spec.ts',
  'zeiten-abbruch-mittendrin.cloud.spec.ts',
  'zeiten-verschieben.cloud.spec.ts',
];

/** `testMatch`/`testIgnore` der cloud-Projekte für den gesetzten Teil. Unbekannter Wert: Abbruch statt stiller Auswahl. */
export function cloudAuswahl(teil: string | undefined, immerAus: RegExp[]): { testMatch?: RegExp; testIgnore: RegExp[] } {
  if (!teil) {
    return { testIgnore: immerAus };
  }
  const teil1 = new RegExp(`[\\\\/](${CLOUD_TEIL_1.map((d) => d.replaceAll('.', '\\.')).join('|')})$`);
  if (teil === '1') {
    return { testMatch: teil1, testIgnore: immerAus };
  }
  if (teil === '2') {
    return { testIgnore: [...immerAus, teil1] };
  }
  throw new Error(`CLOUD_TEIL muss 1 oder 2 sein oder fehlen, ist „${teil}“.`);
}
