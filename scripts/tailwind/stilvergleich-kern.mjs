// Kern des Stil-Vergleichs (@GS-002, Plan Schritt 1b): reine Funktionen ohne Browser, einzeln testbar.
// Eine Erfassung ist eine Liste von Elementen { k: Schlüssel-Hash, h: Stil-Hash } je Ansicht, Thema und Zustand.
// Verglichen wird Hauptzweig gegen Zweig; Eigenschaften mit `--tw-` und die Ausschlussliste zählen nicht.

/** Eigenschaften mit diesem Anfang sind Tailwinds Anfangswerte und werden nie verglichen. */
export const AUSGEKLAMMERT_PRAEFIX = '--tw-'

/** Ist die Eigenschaft ausgeklammert (Tailwind-Anfangswert oder Eintrag der Ausschlussliste)? */
export function istAusgeklammert(name, ausschluss = { eigenschaften: [] }) {
  if (name.startsWith(AUSGEKLAMMERT_PRAEFIX)) return true
  return (ausschluss.eigenschaften ?? []).some((e) => e.name === name)
}

/** Zwei 32-Bit-FNV-1a-Hashes mit verschiedenem Startwert, zusammen 16 Hexzeichen. */
export function hashe(text) {
  let a = 0x811c9dc5
  let b = 0x01000193
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193) >>> 0
    b = Math.imul(b ^ c, 0x85ebca6b) >>> 0
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')
}

/** Hash über alle nicht ausgeklammerten Eigenschaften (Name und Wert, nach Name sortiert). */
export function stilHash(eigenschaften, ausschluss) {
  const namen = Object.keys(eigenschaften).filter((n) => !istAusgeklammert(n, ausschluss)).sort()
  return hashe(namen.map((n) => `${n}:${eigenschaften[n]}`).join(';'))
}

/**
 * Vergleicht zwei Erfassungen derselben Ansicht (Listen von { k, h }).
 * Gibt { abweichend, nurBasis, nurZweig } zurück: Schlüssel der Elemente mit anderem Stil bzw. nur auf einer Seite.
 */
export function vergleicheErfassung(basis, zweig) {
  const mapZweig = new Map(zweig.map((e) => [e.k, e.h]))
  const mapBasis = new Map(basis.map((e) => [e.k, e.h]))
  const abweichend = []
  const nurBasis = []
  for (const [k, h] of mapBasis) {
    if (!mapZweig.has(k)) nurBasis.push(k)
    else if (mapZweig.get(k) !== h) abweichend.push(k)
  }
  const nurZweig = [...mapZweig.keys()].filter((k) => !mapBasis.has(k))
  return { abweichend, nurBasis, nurZweig }
}

/**
 * Vergleicht zwei vollständige Läufe: { ansichten: { "<id>|<thema>|<zustand>": [ {k,h}, … ] } }.
 * Gibt je Schlüssel die Zahl abweichender Elemente zurück; fehlende Ansichten zählen als Abweichung.
 */
export function vergleicheLaeufe(basis, zweig) {
  const zeilen = []
  const alle = new Set([...Object.keys(basis.ansichten), ...Object.keys(zweig.ansichten)])
  for (const schluessel of [...alle].sort()) {
    const a = basis.ansichten[schluessel]
    const b = zweig.ansichten[schluessel]
    if (!a || !b) {
      zeilen.push({ schluessel, abweichend: 0, nurBasis: a ? a.length : 0, nurZweig: b ? b.length : 0, fehlt: a ? 'zweig' : 'basis' })
      continue
    }
    const r = vergleicheErfassung(a, b)
    zeilen.push({ schluessel, abweichend: r.abweichend.length, nurBasis: r.nurBasis.length, nurZweig: r.nurZweig.length, elemente: r.abweichend })
  }
  return zeilen
}

/** Summe der Abweichungen (abweichend, nur auf einer Seite, fehlende Ansicht). */
export function summeAbweichungen(zeilen) {
  return zeilen.reduce((s, z) => s + z.abweichend + z.nurBasis + z.nurZweig, 0)
}

/** Einzelne Eigenschaften, die sich zwischen zwei vollständigen Erfassungen eines Elements unterscheiden. */
export function eigenschaftsUnterschiede(basis, zweig, ausschluss) {
  const namen = new Set([...Object.keys(basis), ...Object.keys(zweig)])
  return [...namen]
    .filter((n) => !istAusgeklammert(n, ausschluss) && basis[n] !== zweig[n])
    .sort()
    .map((n) => ({ eigenschaft: n, basis: basis[n] ?? null, zweig: zweig[n] ?? null }))
}

/**
 * Probleme beider Läufe (Klick nicht möglich, Ansicht nicht sichtbar, Thema nicht gesetzt) als Textzeilen.
 * Eine Ansicht, die nicht im Zielzustand ankommt, würde sonst auf beiden Seiten denselben falschen Zustand messen und "0" melden.
 */
export function sammleProbleme(basis, zweig) {
  return [
    ...(basis.probleme ?? []).map((p) => `Basis: ${p}`),
    ...(zweig.probleme ?? []).map((p) => `Zweig: ${p}`),
  ]
}
