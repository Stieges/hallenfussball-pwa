// Testlauf der Commit-Prüfung (@TA-043). Einstieg: scripts/pre-commit/start.mjs (von .husky/pre-commit, nach Begriffsliste,
// Lint und Abgleichen). Fehlerpolitik: Scheitert die Auswahl, läuft der volle Lauf; scheitert der Lauf, scheitert der Commit.
// Ausgewählt wird nach den vorgemerkten Dateien, geprüft wird (wie bisher) der Arbeitsstand.
import { spawnSync } from 'node:child_process'
import { leseVorgemerkte, waehleLauf } from './auswahl.mjs'
import { befrage } from './betroffen.mjs'
import { LISTE, leseListe, liestDateien, toteEintraege } from './waechter.mjs'

function git(wurzel, ...args) {
  return spawnSync('git', args, { cwd: wurzel, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

/** Liefert {voll, grund, dateien (bei Teillauf), anzahl}. Wirft nur, wenn Vitest keine Testdateien nennen kann. */
export async function plane(wurzel, vorgemerkt, { merge = false, erkenne = liestDateien } = {}) {
  const wahl = waehleLauf(vorgemerkt, { merge })
  const { alle, jeQuelle } = await befrage(wurzel, wahl.voll ? [] : wahl.quellen)
  const voll = (grund) => ({ voll: true, grund, anzahl: alle.length })
  if (wahl.voll) return voll(wahl.grund)

  try {
    const ohneTest = wahl.quellen.find((q) => jeQuelle.get(q).length === 0)
    if (ohneTest) return voll(`kein Test nutzt nachweislich ${ohneTest}`)
    const erkannt = alle.filter((t) => erkenne(wurzel, t))
    if (erkannt.length === 0) return voll('die Erkennung findet keinen Wächter-Test')
    const hand = leseListe(wurzel)
    const [tot] = toteEintraege(hand, alle)
    if (tot) return voll(`${LISTE} nennt ${tot}, den Vitest nicht ausführt`)
    const fremd = wahl.tests.find((t) => !alle.includes(t))
    if (fremd) return voll(`Vitest führt ${fremd} nicht aus`)

    const waechter = [...new Set([...erkannt, ...hand])]
    const dateien = [...new Set([...waechter, ...wahl.tests, ...[...jeQuelle.values()].flat()])].sort()
    // Vitest nimmt jeden Namen als Teiltext: „x.test.ts“ trifft auch „x.test.tsx“. Gezählt wird, was wirklich läuft.
    const anzahl = alle.filter((t) => dateien.some((d) => t.includes(d))).length
    return { voll: false, grund: `${wahl.grund}; Wächter: ${waechter.length}`, dateien, anzahl }
  } catch (fehler) {
    return voll(`Auswahl gescheitert: ${fehler.message}`)
  }
}

function planeAusIndex(wurzel) {
  const diff = git(wurzel, 'diff', '--cached', '--name-status', '-z', '-M')
  if (diff.status !== 0) throw new Error(`git diff scheiterte: ${diff.stderr}`)
  const merge = git(wurzel, 'rev-parse', '-q', '--verify', 'MERGE_HEAD').status === 0
  return plane(wurzel, leseVorgemerkte(diff.stdout), { merge })
}

export async function starte(wurzel = process.cwd()) {
  let lauf
  try {
    lauf = await planeAusIndex(wurzel)
  } catch (fehler) {
    lauf = { voll: true, grund: `Auswahl gescheitert: ${fehler.message}` }
  }
  const art = lauf.voll ? 'voller Testlauf' : 'betroffene Tests und Wächter'
  // Ohne Anzahl nur, wenn Vitest selbst nicht befragt werden konnte; dann nennt sie der Lauf am Ende.
  const umfang = lauf.anzahl === undefined ? '' : ` – ${lauf.anzahl} Testdateien`
  process.stdout.write(`\nTestlauf beim Commit: ${art} – ${lauf.grund}${umfang}\n\n`)
  const ergebnis = spawnSync('npm', ['run', 'test', '--', '--run', ...(lauf.voll ? [] : lauf.dateien)], { cwd: wurzel, stdio: 'inherit' })
  if (ergebnis.error) process.stderr.write(`Testlauf nicht gestartet: ${ergebnis.error.message}\n`)
  process.exitCode = ergebnis.status ?? 1
}
