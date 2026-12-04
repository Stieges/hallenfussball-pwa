// Läuft IM Browser (page.evaluate). Muss ohne Schließvariablen auskommen (wird serialisiert).
// Erfasst die berechneten Stile aller Elemente einer Seite, auch ::before und ::after.
//
// optionen: { ausschluss: { eigenschaften: [{name}], elemente: [{ansichten, pfad, eigenschaften}] }, ansicht: string, voll: boolean }
// Elemente der Ausschlussliste verlieren nur die genannten Eigenschaften, nur in den genannten Ansichten, nur am genannten Pfad (ohne `pfad`: an allen Elementen dieser Ansichten).
// Rückgabe: { elemente: [{ k, h }] }  (k = Hash des Pfades, h = Hash der Stile)
//           oder mit voll: { elemente: [{ pfad, eigenschaften: { name: wert } }] }
export function erfasseStile(optionen) {
  const ausgeklammert = new Set((optionen.ausschluss?.eigenschaften ?? []).map((e) => e.name))
  const ueberspringen = new Set(['HEAD', 'SCRIPT', 'STYLE', 'LINK', 'META', 'TITLE', 'NOSCRIPT', 'BASE'])
  const hashe = (text) => {
    let a = 0x811c9dc5
    let b = 0x01000193
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i)
      a = Math.imul(a ^ c, 0x01000193) >>> 0
      b = Math.imul(b ^ c, 0x85ebca6b) >>> 0
    }
    return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')
  }
  const nurHier = (optionen.ausschluss?.elemente ?? []).filter((x) => (x.ansichten ?? []).includes(optionen.ansicht))
  const lies = (el, pseudo, pfad) => {
    const cs = getComputedStyle(el, pseudo)
    const weg = new Set(nurHier.filter((x) => !x.pfad || x.pfad === pfad).flatMap((x) => x.eigenschaften))
    const e = {}
    for (let i = 0; i < cs.length; i++) {
      const name = cs[i]
      if (name.startsWith('--tw-') || ausgeklammert.has(name) || weg.has(name)) continue
      e[name] = cs.getPropertyValue(name)
    }
    return e
  }
  const stilHash = (e) => hashe(Object.keys(e).sort().map((n) => `${n}:${e[n]}`).join(';'))
  const elemente = []
  const geh = (el, pfad) => {
    if (ueberspringen.has(el.tagName)) return
    const eigen = lies(el, null, pfad)
    const eintrag = (p, e) => (optionen.voll ? { pfad: p, eigenschaften: e } : { k: hashe(p), h: stilHash(e) })
    elemente.push(eintrag(pfad, eigen))
    for (const pseudo of ['::before', '::after']) {
      const cs = getComputedStyle(el, pseudo)
      if (cs.content === 'none' || cs.content === 'normal' || cs.content === '') continue
      elemente.push(eintrag(`${pfad}${pseudo}`, lies(el, pseudo, `${pfad}${pseudo}`)))
    }
    const zaehler = {}
    for (const kind of el.children) {
      const t = kind.tagName
      zaehler[t] = (zaehler[t] ?? 0) + 1
      geh(kind, `${pfad}>${t.toLowerCase()}[${zaehler[t]}]`)
    }
  }
  geh(document.documentElement, 'html')
  return { elemente }
}
