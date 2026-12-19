// Prüft @TA-041 statisch: Alle Installationen der Playwright-Systempakete laufen über scripts/ci/playwright-systempakete.sh,
// der Aufruf ist nicht verschluckt, und das Skript ergänzt/liest die Ubuntu-Quellen vor der Installation. Reine Funktionen.

export const SKRIPT = 'playwright-systempakete.sh'

/** Zeilen ohne reine Kommentarzeilen (Kommentare dürfen „install-deps“ erklären). */
export function codeZeilen(text) {
  return text.split('\n').filter((z) => !z.trim().startsWith('#'))
}

/** Anzahl der Aufrufe des Skripts in einer Workflow-Datei. */
export function zaehleAufrufe(text) {
  return codeZeilen(text).filter((z) => z.includes(SKRIPT)).length
}

/** Verstöße einer Workflow-Datei (leer = in Ordnung): direkte Installation oder verschluckter Aufruf. */
export function pruefeWorkflow(text, datei = 'workflow') {
  const verstoesse = []
  codeZeilen(text).forEach((zeile) => {
    if (/install-deps|--with-deps/.test(zeile)) {
      verstoesse.push(`${datei}: Systempakete werden direkt installiert statt über ${SKRIPT}: ${zeile.trim()}`)
    }
    if (!zeile.includes(SKRIPT)) return
    // Steht der Aufruf in einem CMD-String, zählt nur dieser String; sonst der Rest der Zeile.
    const imString = zeile.match(new RegExp(`CMD="[^"]*${SKRIPT}[^"]*"`))
    const pruefText = imString ? imString[0] : zeile.split(SKRIPT)[1]
    if (/\|\||;|&\s*$/.test(pruefText)) verstoesse.push(`${datei}: Aufruf von ${SKRIPT} wird verkettet oder verschluckt: ${zeile.trim()}`)
  })
  return verstoesse
}

/** Verstöße im Skript selbst: harte Fehler, Update vor Installation, beide Zweige. */
export function pruefeSkript(text) {
  const verstoesse = []
  const code = codeZeilen(text).join('\n')
  if (!/^set -euo pipefail$/m.test(code)) verstoesse.push('Skript: set -euo pipefail fehlt')
  const update = code.indexOf('apt-get update --error-on=any')
  const install = code.search(/playwright install/)
  if (update === -1) verstoesse.push('Skript: apt-get update --error-on=any fehlt')
  if (install === -1 || (update !== -1 && update > install)) verstoesse.push('Skript: Update steht nicht vor der Installation')
  if (!/install-deps/.test(code) || !/install --with-deps/.test(code)) verstoesse.push('Skript: beide Zweige (Cache-Treffer und -Fehlschlag) fehlen')
  if (/apt-get update[^\n]*\|\|\s*(true|:)/.test(code)) verstoesse.push('Skript: apt-get update mit „|| true“ entschärft')
  if (!/universe/.test(code) || !/os-release/.test(code)) verstoesse.push('Skript: Ergänzung der Ubuntu-Quellen mit universe fehlt')
  return verstoesse
}
