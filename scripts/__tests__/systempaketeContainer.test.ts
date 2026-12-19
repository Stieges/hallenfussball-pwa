// @TA-041: Verhalten von scripts/ci/playwright-systempakete.sh gegen echtes apt in einem Wegwerf-Container (Abbild
// ubuntu:26.04, wie das Runner-Abbild des Befunds). Nur mit TA041_DOCKER=1 (Netz und Docker nötig; in der CI läuft das
// Skript selbst in jedem Browser-Job und bricht dort hart ab, ein zweiter Lauf im Unit-Job brächte nur Netz-Flackern).
// Aufräumen: jeder Container hat einen eigenen Namen und wird mit --rm gestartet; afterAll entfernt Reste (nur eigene Namen).
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

vi.setConfig({ testTimeout: 280_000 }) // je Test ein Container mit apt-get update

const aktiv = process.env.TA041_DOCKER === '1'
const SKRIPT = resolve(__dirname, '..', 'ci', 'playwright-systempakete.sh')
const BILD = process.env.TA041_BILD ?? 'ubuntu:26.04'
const namen: string[] = []
const kennung = `ta041-${process.pid}`

const FREMD = `printf 'Types: deb\\nURIs: http://127.0.0.1:9/fremd\\nSuites: stable\\nComponents: main\\nTrusted: yes\\n' > /etc/apt/sources.list.d/fremd.sources`
const OHNE_UBUNTU = 'rm -f /etc/apt/sources.list.d/ubuntu.sources'

function lauf(name: string, shell: string, env: Record<string, string> = {}) {
  const voller = `${kennung}-${name}`
  namen.push(voller)
  const e = Object.entries({ PW_SYSPAKETE_NUR_QUELLEN: '1', ...env }).flatMap(([k, v]) => ['-e', `${k}=${v}`])
  const r = spawnSync('docker', ['run', '--rm', '--name', voller, '-v', `${SKRIPT}:/s.sh:ro`, ...e, BILD, 'bash', '-c', shell], { encoding: 'utf8', timeout: 240_000 })
  return { code: r.status, aus: `${r.stdout}${r.stderr}` }
}

afterAll(() => {
  for (const n of namen) spawnSync('docker', ['rm', '-f', n], { encoding: 'utf8' })
})

describe.skipIf(!aktiv)('@TA-041 Skript gegen echtes apt (Wegwerf-Container)', () => {
  it('@TA-041 „im Runner-Abbild fehlen die Ubuntu-Paketquellen … Dann ergänzt er … Und scheitert nicht mit Unable to locate package“ [Skript im Container]: fonts-unifont ist danach auffindbar', () => {
    const r = lauf('i', `${OHNE_UBUNTU}; ${FREMD}; bash /s.sh chromium false; echo EXIT=$?; apt-cache policy fonts-unifont`)
    expect(r.aus).toContain('EXIT=0')
    expect(r.aus).toMatch(/ergänze resolute/)
    expect(r.aus).toMatch(/Candidate: \S+/)
    expect(r.aus).not.toContain('Candidate: (none)')
  })

  it('@TA-041 „die Ausgabe des Schritts nennt die gelesenen Paketquellen“ [Skript im Container]: Quelle, Release und universe stehen in der Ausgabe', () => {
    const r = lauf('ausgabe', `${OHNE_UBUNTU}; ${FREMD}; bash /s.sh chromium false`)
    expect(r.aus).toContain('gelesene Paketquellen')
    expect(r.aus).toMatch(/archive\.ubuntu\.com\/ubuntu resolute universe/)
  })

  it('@TA-041 „antwortet eine fremde Paketquelle nicht … werden die Pakete trotzdem aus den Ubuntu-Quellen installiert“ [Skript im Container]: Ubuntu-Quelle vorhanden, Fremdquelle unerreichbar, Lauf endet mit 0', () => {
    const r = lauf('fremd', `${FREMD}; bash /s.sh chromium true; echo EXIT=$?; apt-cache policy fonts-unifont`)
    expect(r.aus).toContain('fremde Paketquelle für diesen Lauf abgeschaltet')
    expect(r.aus).toContain('EXIT=0')
    expect(r.aus).not.toContain('Candidate: (none)')
  })

  it('@TA-041 „scheitert das Lesen der Ubuntu-Quellen, bricht der Schritt mit dieser Meldung ab“ [Skript im Container]: unerreichbare Ubuntu-Quelle ergibt Abbruch mit Meldung', () => {
    const r = lauf('ubuntu-aus', `${OHNE_UBUNTU}; ${FREMD}; bash /s.sh chromium false; echo EXIT=$?`, {
      PW_UBUNTU_MIRROR: 'http://127.0.0.1:9/ubuntu',
      PW_UBUNTU_SECURITY: 'http://127.0.0.1:9/ubuntu',
    })
    expect(r.aus).toContain('Lesen der Ubuntu-Paketquellen gescheitert')
    expect(r.aus).not.toContain('EXIT=0')
  })

  it('@TA-041 „im Runner-Abbild fehlen die Ubuntu-Paketquellen mit universe“ [Skript im Container]: Ubuntu-Quelle ohne universe wird um universe ergänzt, Exit 0', () => {
    const r = lauf('ohne-universe', `sed -i 's/ universe//' /etc/apt/sources.list.d/ubuntu.sources; bash /s.sh chromium false; echo EXIT=$?; apt-cache policy fonts-unifont`)
    expect(r.aus).toMatch(/ergänze resolute \(universe\)/)
    expect(r.aus).toContain('EXIT=0')
    expect(r.aus).not.toContain('Candidate: (none)')
  })

  it('@TA-041 „scheitert das Lesen der Ubuntu-Quellen, bricht der Schritt ab, statt ohne die Pakete weiterzulaufen“ [Skript im Container]: wird universe trotz erfolgreichem Update nicht gelesen, Abbruch mit Meldung', () => {
    const quelle = `printf 'Types: deb\\nURIs: http://archive.ubuntu.com/ubuntu\\nSuites: resolute\\nComponents: main\\nX-Hinweis: universe\\n' > /etc/apt/sources.list.d/ubuntu.sources`
    const r = lauf('universe-fehlt', `${quelle}; bash /s.sh chromium false; echo EXIT=$?`)
    expect(r.aus).toContain('keine Ubuntu-Quelle mit universe gelesen')
    expect(r.aus).not.toContain('EXIT=0')
  })
})
