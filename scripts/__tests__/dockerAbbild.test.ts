// @TA-045 (plattform/2026-10-03_testabdeckung-und-szenario-tests): Eine Ladegrenze beim Container-Verzeichnis macht die
// CI nicht rot. Geprüft wird scripts/lib/docker-abbild.sh gegen ein falsches `docker` im Pfad, das die Antworten der
// Verzeichnisse vorspielt; die Wartezeit ist auf 0 gesetzt. Kein echtes Docker, kein Netz.
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const WURZEL = resolve(__dirname, '..', '..')
const HELFER = join(WURZEL, 'scripts', 'lib', 'docker-abbild.sh')
const ECR = 'public.ecr.aws/supabase/postgrest:v16.2'
const GHCR = 'ghcr.io/supabase/postgrest:v16.2'

const ANTWORTEN = {
  limit: 'Error response from daemon: toomanyrequests: Data limit exceeded',
  rate: 'Error response from daemon: toomanyrequests: Rate exceeded',
  unbekannt: 'Error response from daemon: manifest for x not found: manifest unknown: Requested image not found',
  verweigert: 'Error response from daemon: denied: denied',
}
type Antwort = keyof typeof ANTWORTEN | 'ok'

// Je Quelle eine Antwortliste; die letzte Antwort wiederholt sich. Jeder Aufruf steht in aufrufe.log.
const FALSCHES_DOCKER = `#!/usr/bin/env bash
echo "$*" >> "$FAKE_DIR/aufrufe.log"
schluessel() { printf '%s' "$1" | tr '/:' '__'; }
case "$1" in
  image) [[ -f "$FAKE_DIR/da_$(schluessel "\${@: -1}")" ]] || exit 1; echo linux/amd64 ;;
  pull)
    datei="$FAKE_DIR/pull_$(schluessel "\${@: -1}")"
    antwort="$(head -n 1 "$datei" 2>/dev/null || echo verweigert)"
    if [[ "$(wc -l < "$datei" 2>/dev/null || echo 0)" -gt 1 ]]; then tail -n +2 "$datei" > "$datei.neu"; mv "$datei.neu" "$datei"; fi
    [[ "$antwort" == ok ]] && exit 0
    grep "^$antwort=" "$FAKE_DIR/antworten" | cut -d= -f2- >&2; exit 1 ;;
  tag) exit 0 ;;
  *) exit 1 ;;
esac
`

const ordnerListe: string[] = []
afterAll(() => ordnerListe.forEach((o) => rmSync(o, { recursive: true, force: true })))

const schluessel = (quelle: string) => quelle.replace(/[/:]/g, '_')

function buehne(quellen: Record<string, Antwort[]> = {}, vorhanden: string[] = []) {
  const ordner = mkdtempSync(join(tmpdir(), 'abbild-'))
  ordnerListe.push(ordner)
  writeFileSync(join(ordner, 'docker'), FALSCHES_DOCKER)
  chmodSync(join(ordner, 'docker'), 0o755)
  writeFileSync(join(ordner, 'antworten'), Object.entries(ANTWORTEN).map(([k, v]) => `${k}=${v}\n`).join(''))
  for (const [q, a] of Object.entries(quellen)) writeFileSync(join(ordner, `pull_${schluessel(q)}`), a.join('\n') + '\n')
  for (const v of vorhanden) writeFileSync(join(ordner, `da_${schluessel(v)}`), '')
  const aufrufe = () => {
    const log = join(ordner, 'aufrufe.log')
    return existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []
  }
  return { ordner, aufrufe, ladeversuche: () => aufrufe().filter((z) => z.startsWith('pull ')) }
}

function lauf(skript: string, args: string[], fakeDir: string, env: Record<string, string> = {}) {
  const sauber = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && !/^(DOCKER_|POSTGRE|SUPABASE_|ABBILD_)/.test(k)),
  )
  return new Promise<{ code: number | null; aus: string }>((fertig, fehler) => {
    const kind = spawn('bash', [skript, ...args], {
      env: { ...sauber, PATH: `${fakeDir}:${process.env.PATH}`, FAKE_DIR: fakeDir, ABBILD_WARTEZEIT: '0', ...env },
    })
    let aus = ''
    kind.stdout.on('data', (d) => (aus += d))
    kind.stderr.on('data', (d) => (aus += d))
    kind.on('error', fehler)
    kind.on('close', (code) => fertig({ code, aus }))
  })
}
const helfer = (b: ReturnType<typeof buehne>, abbilder: string[] = [ECR], env: Record<string, string> = {}) =>
  lauf(HELFER, abbilder, b.ordner, env)

describe('@TA-045 Abbild bereitstellen', () => {
  it.each(['limit', 'rate'] as const)('@TA-045 erneut nach Wartezeit (%s): Erfolg, Ausgabe nennt den gescheiterten Versuch', async (grenze) => {
    const b = buehne({ [ECR]: [grenze, 'ok'] })
    const r = await helfer(b)
    expect(r.code).toBe(0)
    expect(r.aus).toContain(ANTWORTEN[grenze])
    expect(r.aus).toContain(`geladen aus Quelle ${ECR}`)
    expect(b.ladeversuche()).toEqual([`pull ${ECR}`, `pull ${ECR}`])
  })

  it('@TA-045 zweite Quelle in derselben Version: Erfolg, Ausgabe nennt die Quelle, Abbild trägt den gewünschten Namen', async () => {
    const b = buehne({ [ECR]: ['limit'], [GHCR]: ['ok'] })
    const r = await helfer(b)
    expect(r.code).toBe(0)
    expect(r.aus).toContain(`geladen aus Quelle ${GHCR}`)
    expect(r.aus.match(/Data limit exceeded/g)).toHaveLength(2) // jeder gescheiterte Versuch steht in der Ausgabe
    expect(b.aufrufe()).toContain(`tag ${GHCR} ${ECR}`)
  })

  it('@TA-045 Gegenbeispiel: Abbild gibt es nicht → sofort Abbruch, genau ein Versuch', async () => {
    const b = buehne({ [ECR]: ['unbekannt'], [GHCR]: ['ok'] })
    const r = await helfer(b)
    expect(r.code).not.toBe(0)
    expect(r.aus).toContain('manifest unknown')
    expect(r.aus).toContain('nichts geprüft')
    expect(b.ladeversuche()).toEqual([`pull ${ECR}`])
  })

  it('@TA-045 Gegenbeispiel: alle Quellen verweigern → rot, „nichts geprüft“', async () => {
    const b = buehne({ [ECR]: ['limit'], [GHCR]: ['verweigert'] })
    const r = await helfer(b)
    expect(r.code).not.toBe(0)
    expect(r.aus).toContain('nichts geprüft')
    expect(new Set(b.ladeversuche())).toEqual(new Set([`pull ${ECR}`, `pull ${GHCR}`]))
  })

  it('@TA-045 Abbild ist schon da → kein Ladeversuch', async () => {
    const b = buehne({}, [ECR])
    const r = await helfer(b)
    expect(r.code).toBe(0)
    expect(b.ladeversuche()).toEqual([])
  })

  it('@TA-045 eine zweite Quelle ohne das Abbild beendet die Suche nicht (Postgres: drei Quellen)', async () => {
    const pg = 'supabase/postgres:17.6.1.063'
    const b = buehne({ [pg]: ['rate'], [`ghcr.io/${pg}`]: ['unbekannt'], [`public.ecr.aws/${pg}`]: ['ok'] })
    const r = await helfer(b, [pg])
    expect(r.code).toBe(0)
    expect(r.aus).toContain(`geladen aus Quelle public.ecr.aws/${pg}`)
  })

  it('@TA-045 DOCKER_PLATFORM: vorhandenes Abbild der falschen Plattform wird für die gewünschte geladen', async () => {
    const b = buehne({ [ECR]: ['ok'] }, [ECR]) // das falsche docker meldet linux/amd64
    expect((await helfer(b, [ECR], { DOCKER_PLATFORM: 'linux/arm64' })).code).toBe(0)
    expect(b.ladeversuche()).toEqual([`pull --platform linux/arm64 ${ECR}`])
  })
})

const skripte = (ordner: string): string[] =>
  readdirSync(ordner, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? skripte(join(ordner, e.name)) : e.name.endsWith('.sh') ? [join(ordner, e.name)] : [],
  )
// Alle Skripte, die einen Container aus einem Supabase-Abbild (PostgREST oder Postgres) starten.
const starter = skripte(join(WURZEL, 'scripts'))
  .map((pfad) => ({ pfad, name: relative(WURZEL, pfad), text: readFileSync(pfad, 'utf8') }))
  .filter((s) => /^[^#\n]*docker (run|create)\b/m.test(s.text) && /supabase\/postgres(t)?:/.test(s.text))

describe('@TA-045 Wächter: kein Skript startet ein Supabase-Abbild ohne den Helfer', () => {
  it('@TA-045 findet die PostgREST-Skripte und die Postgres-Skripte', () => {
    expect(starter.filter((s) => s.text.includes('supabase/postgrest:')).length).toBeGreaterThanOrEqual(4)
    expect(starter.length).toBeGreaterThanOrEqual(40)
  })

  it('@TA-045 jedes Skript ruft den Helfer für jedes seiner Abbilder auf', () => {
    const fehlt = starter.flatMap((s) => {
      const aufruf = s.text.match(/^\s*bash "\$REPO_ROOT\/scripts\/lib\/docker-abbild\.sh" (.*) \|\| exit 1$/m)?.[1] ?? ''
      return ['POSTGRES_IMAGE', 'POSTGREST_IMAGE']
        .filter((v) => new RegExp(`^\\s*${v}=`, 'm').test(s.text) && !aufruf.includes(`"$${v}"`))
        .map((v) => `${s.name}: ${v}`)
    })
    expect(fehlt).toEqual([])
  })

  it('@TA-045 jedes Skript bricht ohne Abbild mit „nichts geprüft“ ab, bevor ein Container oder Netz entsteht', async () => {
    const fehler: string[] = []
    const offen = [...starter]
    const arbeiter = async () => {
      for (let s = offen.pop(); s; s = offen.pop()) {
        const b = buehne()
        // coadmin-vorlage-check nutzt ohne Option den lokalen Stack; einen eigenen Container startet nur --wegwerf.
        const r = await lauf(s.pfad, s.name.endsWith('coadmin-vorlage-check.sh') ? ['--wegwerf'] : [], b.ordner)
        const gestartet = b.aufrufe().filter((z) => /^(run|create|network create)\b/.test(z))
        if (r.code === 0 || !r.aus.includes('nichts geprüft') || gestartet.length > 0) {
          fehler.push(`${s.name}: Exit ${r.code}, ${gestartet.join(';')} ${r.aus.slice(-300)}`)
        }
      }
    }
    await Promise.all(Array.from({ length: 4 }, arbeiter))
    expect(fehler).toEqual([])
  }, 60_000)
})
