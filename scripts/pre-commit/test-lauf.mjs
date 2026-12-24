// Testlauf der Commit-Prüfung (@TA-043). Einstieg: scripts/pre-commit/start.mjs (von .husky/pre-commit, nach Begriffsliste,
// Lint und Abgleichen). Fehlerpolitik: Scheitert die Auswahl, läuft der volle Lauf; scheitert der Lauf, scheitert der Commit.
// Ausgewählt wird nach den vorgemerkten Dateien, geprüft wird (wie bisher) der Arbeitsstand.
import { spawnSync } from 'node:child_process'
import { leseVorgemerkte, waehleLauf } from './auswahl.mjs'
import { befrage } from './betroffen.mjs'
import { LISTE, leseListe } from './waechter.mjs'

function git(wurzel, ...args) {
  return spawnSync('git', args, { cwd: wurzel, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

/** Liefert {voll, grund, dateien (bei Teillauf), anzahl}. */
export async function plane(wurzel, vorgemerkt, { merge = false } = {}) {
  const wahl = waehleLauf(vorgemerkt, { merge })
  const { alle, jeQuelle } = await befrage(wurzel, wahl.voll ? [] : wahl.quellen)
  const voll = (grund) => ({ voll: true, grund, anzahl: alle.length })
  if (wahl.voll) return voll(wahl.grund)

  const ohneTest = wahl.quellen.find((q) => jeQuelle.get(q).length === 0)
  if (ohneTest) return voll(`kein Test nutzt nachweislich ${ohneTest}`)
  const waechter = leseListe(wurzel)
  if (waechter.length === 0) return voll(`${LISTE} ist leer`)
  const fremd = [...waechter, ...wahl.tests].find((t) => !alle.includes(t))
  if (fremd) return voll(`Vitest führt ${fremd} nicht aus`)

  const dateien = [...new Set([...waechter, ...wahl.tests, ...[...jeQuelle.values()].flat()])].sort()
  // Vitest nimmt jeden Namen als Teiltext: „x.test.ts“ trifft auch „x.test.tsx“. Gezählt wird, was wirklich läuft.
  const anzahl = alle.filter((t) => dateien.some((d) => t.includes(d))).length
  return { voll: false, grund: `${wahl.grund}; Wächter-Liste: ${waechter.length}`, dateien, anzahl }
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
  process.stdout.write(`\nTestlauf beim Commit: ${art} – ${lauf.grund} – ${lauf.anzahl ?? 'unbekannt viele'} Testdateien\n\n`)
  const ergebnis = spawnSync('npm', ['run', 'test', '--', '--run', ...(lauf.voll ? [] : lauf.dateien)], { cwd: wurzel, stdio: 'inherit' })
  if (ergebnis.error) process.stderr.write(`Testlauf nicht gestartet: ${ergebnis.error.message}\n`)
  process.exitCode = ergebnis.status ?? 1
}
