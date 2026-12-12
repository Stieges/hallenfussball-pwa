// Prüft @TA-041: Jede Installation der Playwright-Systempakete in einer Workflow-Datei aktualisiert vorher
// die Paketlisten im selben Schritt, und das Update ist nicht mit „|| true“ entschärft. Reine Funktionen.

const INSTALLATION = /playwright install-deps|playwright install --with-deps/
const UPDATE = /apt-get update/

/** Zerlegt eine Workflow-Datei in Schritte (Beginn jeweils „- name:“), Kommentarzeilen entfernt. */
export function schritte(text) {
  return text
    .split(/^\s*- name:/m)
    .slice(1)
    .map((block) => ({
      name: block.split('\n')[0].trim(),
      zeilen: block.split('\n').filter((z) => !z.trim().startsWith('#')),
    }))
}

/** Liefert eine Liste von Verstößen (leer = in Ordnung). */
export function pruefeSystempakete(text, datei = 'workflow') {
  const verstoesse = []
  for (const schritt of schritte(text)) {
    const code = schritt.zeilen.join('\n')
    const installation = code.search(INSTALLATION)
    if (installation === -1) continue
    const update = code.search(UPDATE)
    if (update === -1 || update > installation) {
      verstoesse.push(`${datei}: Schritt „${schritt.name}“ installiert Systempakete ohne vorheriges apt-get update`)
      continue
    }
    const rest = code.slice(update).split(/&&|\n|;/)[0]
    if (/\|\|/.test(rest)) {
      verstoesse.push(`${datei}: Schritt „${schritt.name}“ entschärft apt-get update mit „|| true“`)
    }
  }
  return verstoesse
}
