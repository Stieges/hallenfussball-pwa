// Fragt Vitest nach den Testdateien und ihrem Importbaum (statisch und dynamisch; dasselbe wie „vitest related“,
// hier je Quelle, damit eine Datei ohne jeden Test auffällt).
import { join, relative } from 'node:path'
import { createVitest } from 'vitest/node'

async function mitVitest(wurzel, arbeit) {
  // Ohne den Zwischenspeicher für umgewandelte Module: sein Schlüssel merkt nicht, ob ein Import auflösbar war. Eine
  // Datei, die einmal fehlte, blieb für die Auswahl „fehlend“, und ein roter Commit ging grün durch (Review #756 B1).
  const vitest = await createVitest({ root: wurzel, watch: false, run: true, fsModuleCache: false })
  try {
    const pfade = (specs) => [...new Set(specs.map((s) => relative(wurzel, s.moduleId)))].sort()
    return await arbeit({
      alle: async () => pfade(await vitest.globTestSpecifications()),
      // „related“ ist in Vitest 5 eine Einstellung der Instanz; der Importbaum bleibt zwischen den Fragen erhalten.
      fuer: async (quelle) => {
        vitest.config.related = [join(wurzel, quelle)]
        try {
          return pfade(await vitest.getRelevantTestSpecifications())
        } finally {
          vitest.config.related = undefined
        }
      },
    })
  } finally {
    await vitest.close()
  }
}

export const alleTestdateien = (wurzel) => mitVitest(wurzel, ({ alle }) => alle())

/** alle: jede Testdatei; jeQuelle: Quelle → Testdateien, die sie nutzen. */
export const befrage = (wurzel, quellen) =>
  mitVitest(wurzel, async ({ alle, fuer }) => {
    const ergebnis = { alle: await alle(), jeQuelle: new Map() }
    for (const quelle of quellen) ergebnis.jeQuelle.set(quelle, await fuer(quelle))
    return ergebnis
  })
