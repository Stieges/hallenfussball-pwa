/**
 * Saat „Hallencup Süd“ (Vorbereiten V1, PR-2): die eingefrorene Datei entspricht einer frischen Erzeugung; Kennzahlen: 6 Teams, eines heißt „Team 3“,
 * Entwurf ohne Spielplan. Datentest, keine Kennung. Neu erzeugen: `npx tsx scripts/visual-metrics/saat/erzeuge-vorbereiten.ts`.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ERLEDIGT_SAAT_NAME, erzeugeDatei, erzeugeFertigDatei, FERTIG_SAAT_NAME, VORBEREITEN_SAAT_NAME } from '../erzeuge-vorbereiten'

const datei = JSON.parse(readFileSync(join(__dirname, '..', `${VORBEREITEN_SAAT_NAME}.json`), 'utf8')) as ReturnType<typeof erzeugeDatei>

const lies = (name: string): unknown => JSON.parse(readFileSync(join(__dirname, '..', `${name}.json`), 'utf8'))

describe('Saaten „Hallencup Süd“ fertig und erledigt', () => {
  it('[Saat] die eingefrorenen Dateien entsprechen einer frischen Erzeugung', () => {
    expect(lies(FERTIG_SAAT_NAME)).toEqual(erzeugeFertigDatei(true))
    expect(lies(ERLEDIGT_SAAT_NAME)).toEqual(erzeugeFertigDatei(false))
  })
})

describe('Saat „Hallencup Süd“', () => {
  it('[Saat] die eingefrorene Datei entspricht einer frischen Erzeugung', () => {
    expect(datei).toEqual(erzeugeDatei())
  })

  it('[Saat] 6 Teams, eines heißt noch „Team 3“, Entwurf ohne Spielplan', () => {
    const turnier = (datei.datenbanken[0].eintraege.tournaments as { title: string; status: string; teams: { name: string }[]; matches: unknown[] }[])[0]
    expect(turnier).toMatchObject({ title: 'Hallencup Süd', status: 'draft' })
    expect(turnier.teams).toHaveLength(6)
    expect(turnier.teams.filter((t) => t.name === 'Team 3')).toHaveLength(1)
    expect(turnier.matches).toHaveLength(0)
  })
})
