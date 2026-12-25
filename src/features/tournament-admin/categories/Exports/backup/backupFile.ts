/** Dateiname und Herunterladen der Sicherung (@TE-006). */
const UMLAUTS: Readonly<Record<string, string>> = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' };

const two = (value: number): string => String(value).padStart(2, '0');

/** Titel, Datum und Uhrzeit in Ortszeit, z. B. `Hallencup_Ost_backup_2026-10-03_18-30.json`. */
export function backupFileName(title: string, at: Date): string {
  const name = title
    .normalize('NFC')
    .replace(/[äöüÄÖÜß]/g, (letter) => UMLAUTS[letter] ?? letter)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const date = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
  return `${name === '' ? 'Turnier' : name}_backup_${date}_${two(at.getHours())}-${two(at.getMinutes())}.json`;
}

export function downloadJson(fileName: string, content: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
