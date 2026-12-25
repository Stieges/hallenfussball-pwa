// Welcher Testlauf beim Einchecken (@TA-043): reine Funktion über die vorgemerkten Dateien. Im Zweifel der volle Lauf.

const TESTDATEI = /^(src\/|scripts\/|tests\/e2e\/cloud\/__tests__\/).*\.(test|spec)\.[cm]?[tj]sx?$/
const istDoku = (pfad) => pfad.startsWith('docs/') || pfad.endsWith('.md')

// Vitest führt diese Dateien nicht aus und kein Test importiert sie; wer sie liest, ist ein Wächter.
const PLAYWRIGHT = /^tests\/e2e\/.*\.(spec\.ts|png)$/
const nurWaechter = (pfad) =>
  (PLAYWRIGHT.test(pfad) && !pfad.startsWith('tests/e2e/cloud/__tests__/')) ||
  pfad === 'public/THIRD_PARTY_NOTICES.txt' || pfad.startsWith('public/lizenzen/') || pfad === 'scripts/visual-metrics/ansichten.json'
const KONFIG = /(^|\/)(package(-lock)?\.json|tsconfig[^/]*\.json|[^/]+\.config\.[cm]?[tj]s)$/
const HELFER = /^src\/test(-data)?\/|(^|\/)__(tests|fixtures|mocks)__\/|(fixtures?|testutils|testhelpers|testkit|testsupport)\.[cm]?[tj]sx?$/i

/** Ausgabe von „git diff --cached --name-status -z -M“ als Liste {status, pfad, alt?}. */
export function leseVorgemerkte(text) {
  const teile = text.split('\0')
  const liste = []
  for (let i = 0; i + 1 < teile.length;) {
    const status = teile[i++][0]
    if (status === 'R' || status === 'C') {
      const alt = teile[i++]
      liste.push({ status, pfad: teile[i++], alt })
    } else liste.push({ status, pfad: teile[i++] })
  }
  return liste
}

/** Warum diese eine Datei den vollen Lauf verlangt – oder null. */
function grundFuerVoll({ status, pfad, alt }) {
  if (!['A', 'M', 'D', 'R'].includes(status)) return `Status ${status}: ${pfad}`
  if ((status === 'D' || status === 'R') && [pfad, alt ?? ''].some((p) => p.startsWith('src/'))) {
    return `gelöscht oder umbenannt unter src/: ${alt ?? pfad}`
  }
  if (pfad.startsWith('supabase/')) return `Datenbank: ${pfad}`
  if (istDoku(pfad) && (alt === undefined || istDoku(alt))) return null
  if (status === 'D' || status === 'R') return `gelöscht oder umbenannt außerhalb der Doku: ${alt ?? pfad}`
  if (nurWaechter(pfad)) return null
  if (KONFIG.test(pfad)) return `Konfiguration oder Abhängigkeiten: ${pfad}`
  if (TESTDATEI.test(pfad)) return null
  if (HELFER.test(pfad)) return `gemeinsame Testvorlage oder Testhelfer: ${pfad}`
  if (pfad.startsWith('src/i18n/')) return `Übersetzung: ${pfad}`
  if (!pfad.startsWith('src/')) return `Datei außerhalb von src/ und der Doku: ${pfad}`
  return null
}

/** voll: {voll:true, grund}; sonst {voll:false, grund, quellen (ihre Tests sucht Vitest), tests (selbst geändert)}. */
export function waehleLauf(dateien, { merge = false } = {}) {
  if (merge) return { voll: true, grund: 'Merge-Commit' }
  if (dateien.length === 0) return { voll: true, grund: 'keine vorgemerkte Datei erkannt' }
  for (const datei of dateien) {
    const grund = grundFuerVoll(datei)
    if (grund) return { voll: true, grund }
  }
  const code = dateien.map((d) => d.pfad).filter((p) => !istDoku(p) && !nurWaechter(p))
  const tests = code.filter((p) => TESTDATEI.test(p))
  const quellen = code.filter((p) => !TESTDATEI.test(p))
  const grund = code.length === 0 ? 'nur Doku, Playwright-Dateien, Lizenzhinweise oder Ansichten-Liste' : `${quellen.length} Quelldatei(en), ${tests.length} Testdatei(en) vorgemerkt`
  return { voll: false, grund, quellen, tests }
}
