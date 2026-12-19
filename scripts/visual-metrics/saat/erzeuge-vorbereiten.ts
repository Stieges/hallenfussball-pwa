/**
 * Saat „Hallencup Süd“ für „Was fehlt noch“ (Vorbereiten V1, PR-2; @VS-028 [E2E], Bilder der Regel T2-UI): ein Entwurf mit 6 Teams, ein Team heißt noch
 * „Team 3“, kein Spielplan erzeugt, Turniertag fest in der Zukunft (2027-01-16).
 * Abgeleitet aus dem eingefrorenen Entwurf der Saat „Hallencup Messlauf“ (echte Erzeugung); keine eigene Rechnung. Wird nie von `src/` importiert.
 * Neu erzeugen: `npx tsx scripts/visual-metrics/saat/erzeuge-vorbereiten.ts`.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HIER = dirname(fileURLToPath(import.meta.url))
export const VORBEREITEN_SAAT_NAME = 'hallencup-sued'
export const VORBEREITEN_TURNIER_ID = 'hallencup-sued'
/** Zweite und dritte Saat: fertiggestelltes „Hallencup Süd“ mit Spielplan (8 Teams, offen/geplant), mit dem Platzhalter „Team 3“ bzw. mit allem erledigt (für die Bilder). */
export const FERTIG_SAAT_NAME = 'hallencup-sued-fertig'
export const ERLEDIGT_SAAT_NAME = 'hallencup-sued-erledigt'
/** Vierte Saat: wie „fertig“, dazu 3 unversendete Änderungen in der lokalen Warteschlange (Engine-Kopie des Gastgeräts, `pending`). */
export const UNVERSENDET_SAAT_NAME = 'hallencup-sued-unversendet'
const VERSENDET_ID = UNVERSENDET_SAAT_NAME
const FARBEN = ['#C62828', '#1565C0', '#2E7D32', '#F9A825', '#212121', '#FFFFFF', '#E91E63', '#00BCD4']
const NAMEN = ['FC Nordstadt', 'TSV Westtal', 'Team 3', 'SV Südpark', 'BSC Ostring', 'Turn- und Sportverein Ost']

interface Eintrag { id: string; teams: { id: string; name: string; group?: string }[]; [k: string]: unknown }
interface Datei { formatVersion: number; name: string; beschreibung: string; datenbanken: { name: string; version: number; store: string; eintraege: Record<string, unknown> }[]; localStorage: Record<string, unknown>; kennzahlen: Record<string, unknown> }

export function erzeugeDatei(): Datei {
  const quelle = JSON.parse(readFileSync(join(HIER, 'hallencup-messlauf.json'), 'utf8')) as Datei
  const turniere = quelle.datenbanken[0].eintraege.tournaments as Eintrag[]
  const entwurf = turniere.find((t) => t.id === 'hallencup-entwurf')
  if (entwurf === undefined) { throw new Error('Entwurf der Saat „Hallencup Messlauf“ fehlt') }
  const teams = entwurf.teams.slice(0, NAMEN.length).map((team, i) => ({ ...team, name: NAMEN[i] }))
  const turnier = { ...entwurf, id: VORBEREITEN_TURNIER_ID, title: 'Hallencup Süd', teams, numberOfTeams: teams.length, date: '2027-01-16', startDate: '2027-01-16', matches: [] }
  return {
    formatVersion: 1,
    name: VORBEREITEN_SAAT_NAME,
    beschreibung: 'Hallencup Süd: Entwurf mit 6 Teams, ein Team heißt noch „Team 3“, kein Spielplan (Vorbereiten V1, Seite „Was fehlt noch“).',
    datenbanken: [{ ...quelle.datenbanken[0], eintraege: { tournaments: [turnier] } }],
    localStorage: quelle.localStorage,
    kennzahlen: { turnierId: VORBEREITEN_TURNIER_ID, teams: NAMEN, platzhalter: 'Team 3' },
  }
}

/** Das fertiggestellte Turnier der Saat „Hallencup Messlauf“, auf „Hallencup Süd“ umgeschrieben: alle Spiele geplant, jedes Team mit eigener Farbe. */
export function erzeugeFertigDatei(mitPlatzhalter: boolean): Datei {
  const quelle = JSON.parse(readFileSync(join(HIER, 'hallencup-messlauf.json'), 'utf8')) as Datei
  const turniere = quelle.datenbanken[0].eintraege.tournaments as (Eintrag & { matches: Record<string, unknown>[] })[]
  const haupt = turniere.find((t) => t.id === 'hallencup-messlauf')
  if (haupt === undefined) { throw new Error('Hauptturnier der Saat „Hallencup Messlauf“ fehlt') }
  const teams = haupt.teams.map((team, i) => ({ ...team, name: mitPlatzhalter && i === 2 ? 'Team 3' : team.name, colors: { primary: FARBEN[i] } }))
  const matches = haupt.matches.map((m) => {
    const { scoreA: _a, scoreB: _b, decidedBy: _d, finishedAt: _f, timerElapsedSeconds: _t, ...rest } = m
    return { ...rest, matchStatus: 'scheduled' }
  })
  const turnier = { ...haupt, id: mitPlatzhalter ? FERTIG_SAAT_NAME : ERLEDIGT_SAAT_NAME, title: 'Hallencup Süd', teams, matches, status: 'published', isPublic: !mitPlatzhalter, date: '2027-01-16', startDate: '2027-01-16' }
  return {
    formatVersion: 1,
    name: turnier.id,
    beschreibung: `Hallencup Süd fertiggestellt, alle Spiele geplant${mitPlatzhalter ? ', ein Team heißt noch „Team 3“, nicht online geteilt' : ', alle Teamnamen und Trikotfarben stehen, online geteilt'} (Vorbereiten V1, Seite „Was fehlt noch“).`,
    datenbanken: [{ ...quelle.datenbanken[0], eintraege: { tournaments: [turnier] } }],
    localStorage: quelle.localStorage,
    kennzahlen: { turnierId: turnier.id, platzhalter: mitPlatzhalter ? 'Team 3' : null },
  }
}

/** „Fertig“ mit einer Engine-Kopie, in der 3 Tore auf das Senden warten (wie `useEngineOutboxSummary` sie zählt: `copy.pending`). Keine Attrappe in der App: die Daten liegen nur in der Saat. */
export function erzeugeUnversendetDatei(): Datei {
  const basis = erzeugeFertigDatei(true)
  const turnier = (basis.datenbanken[0].eintraege.tournaments as (Eintrag & { matches: { id: string; slotA: { teamId: string }; slotB: { teamId: string } }[] })[])[0]
  const spiel = turnier.matches[0]
  const matchId = spiel.id.toLowerCase()
  const tor = (n: number): Record<string, unknown> => ({
    id: `00000002-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`, type: 'GOAL', actor: 'helper', actorUser: 'helper',
    at: '@jetzt-ms-' + String(n * 60000), section: 1, clockMs: n * 60000, payload: {}, teamId: spiel.slotA.teamId,
  })
  const kopie = {
    formatVersion: 2, accountId: 'guest', matchId, tournamentId: VERSENDET_ID, ctx: { matchId, teamAId: spiel.slotA.teamId, teamBId: spiel.slotB.teamId },
    confirmed: [], watermarkSeq: 0, acked: [], pending: [tor(1), tor(2), tor(3)], rejected: [], review: [], updatedAt: 0,
  }
  return {
    ...basis,
    name: UNVERSENDET_SAAT_NAME,
    beschreibung: 'Hallencup Süd fertiggestellt, ein Team heißt noch „Team 3“, 3 unversendete Änderungen auf dem Gerät (Vorbereiten V1, Block „Nur dieses Gerät“).',
    datenbanken: [
      { ...basis.datenbanken[0], eintraege: { tournaments: [{ ...turnier, id: VERSENDET_ID }] } },
      { name: 'hallenfussball-matches', version: 2, store: 'matches', eintraege: { [`guest|${matchId}`]: kopie } },
    ],
    kennzahlen: { turnierId: VERSENDET_ID, unversendet: 3 },
  }
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(join(HIER, `${VORBEREITEN_SAAT_NAME}.json`), `${JSON.stringify(erzeugeDatei(), null, 2)}\n`)
  writeFileSync(join(HIER, `${FERTIG_SAAT_NAME}.json`), `${JSON.stringify(erzeugeFertigDatei(true), null, 2)}\n`)
  writeFileSync(join(HIER, `${UNVERSENDET_SAAT_NAME}.json`), `${JSON.stringify(erzeugeUnversendetDatei(), null, 2)}\n`)
  writeFileSync(join(HIER, `${ERLEDIGT_SAAT_NAME}.json`), `${JSON.stringify(erzeugeFertigDatei(false), null, 2)}\n`)
}
