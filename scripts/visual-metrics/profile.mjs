// Pruefmatrix der visuellen Pruefung (Skill visuelle-pruefung, Auftrag Daniel 2026-10-16).
// rand: 'null' = TV-Rand 0, 'standard' = Standard-Rand aus grenzwerte.json (overscan.standard).
// Monitor-Profile gibt es nur paarweise (Rand 0 + Standard); loeseProfile ergaenzt den Partner.

export const PROFILE = {
  'handy-360': { art: 'handy', breite: 360, hoehe: 640 },
  'handy-390': { art: 'handy', breite: 390, hoehe: 844 },
  'tablet-hoch': { art: 'tablet', breite: 768, hoehe: 1024 },
  'tablet-quer': { art: 'tablet', breite: 1024, hoehe: 768 },
  'desktop-1440': { art: 'desktop', breite: 1440, hoehe: 900 },
  // Laptop-Rahmen des Cockpits (Pflichtgroesse 1280x720); nur fuer einzelne Ansichten, nicht Teil der Gruppe app
  'laptop-1280': { art: 'desktop', breite: 1280, hoehe: 720 },
  // Cockpit-Maße nach Fensterhoehe (Plan Cockpit v2 3.3/3.4): Laptop-Fenster 620 und 800 Pixel hoch; Handy mit Browserleiste (764) und Safari mit Leisten (664)
  'laptop-1280x620': { art: 'desktop', breite: 1280, hoehe: 620 },
  'laptop-1280x800': { art: 'desktop', breite: 1280, hoehe: 800 },
  'laptop-1920x1080': { art: 'desktop', breite: 1920, hoehe: 1080 },
  // Arbeitsplatz (@AB-069, @AB-002): iPad Pro hoch und kleine Tablet-/Handy-Querfenster
  'tablet-1024x1366': { art: 'tablet', breite: 1024, hoehe: 1366 },
  'tablet-768x540': { art: 'tablet', breite: 768, hoehe: 540 },
  'handy-390x764': { art: 'handy', breite: 390, hoehe: 764 },
  'handy-390x664': { art: 'handy', breite: 390, hoehe: 664 },
  'monitor-1080-rand0': { art: 'monitor', breite: 1920, hoehe: 1080, rand: 'null' },
  'monitor-1080-standard': { art: 'monitor', breite: 1920, hoehe: 1080, rand: 'standard' },
  'monitor-720-rand0': { art: 'monitor', breite: 1280, hoehe: 720, rand: 'null' },
  'monitor-720-standard': { art: 'monitor', breite: 1280, hoehe: 720, rand: 'standard' },
  // TV-Sticks melden oft 960x540 CSS-px bei Pixeldichte 2 (Review B-19); am Geraet klaeren.
  'monitor-540-rand0': { art: 'monitor', breite: 960, hoehe: 540, dpr: 2, rand: 'null' },
  'monitor-540-standard': { art: 'monitor', breite: 960, hoehe: 540, dpr: 2, rand: 'standard' },
  'reflow-320': { art: 'reflow', breite: 320, hoehe: 640 },
}

export const GRUPPEN = {
  app: ['handy-360', 'handy-390', 'tablet-hoch', 'tablet-quer', 'desktop-1440'],
  handy: ['handy-360', 'handy-390'],
  tablet: ['tablet-hoch', 'tablet-quer'],
  desktop: ['desktop-1440'],
  monitor: ['monitor-1080-rand0', 'monitor-1080-standard', 'monitor-720-rand0', 'monitor-720-standard', 'monitor-540-rand0', 'monitor-540-standard'],
  reflow: ['reflow-320'],
}

// Volle Matrix je Zielart: nur dann darf der Bericht VOLLMATRIX tragen.
export const VOLLE_GRUPPEN = ['app', 'monitor']

const partner = (name) =>
  name.endsWith('-rand0') ? name.replace(/-rand0$/, '-standard') : name.endsWith('-standard') ? name.replace(/-standard$/, '-rand0') : null

export function loeseProfile(eingabe) {
  const namen = []
  for (const teil of String(eingabe).split(',').map((s) => s.trim()).filter(Boolean)) {
    if (GRUPPEN[teil]) namen.push(...GRUPPEN[teil])
    else if (PROFILE[teil]) namen.push(teil)
    else throw new Error(`Unbekanntes Profil "${teil}". Erlaubt: ${[...Object.keys(GRUPPEN), ...Object.keys(PROFILE)].join(', ')}`)
  }
  const ergaenzt = []
  for (const n of [...namen]) {
    const p = partner(n)
    if (p && !namen.includes(p)) { namen.push(p); ergaenzt.push(p) }
  }
  return { namen: [...new Set(namen)], ergaenzt }
}

export function istVolleGruppe(namen) {
  return VOLLE_GRUPPEN.some((g) => GRUPPEN[g].length === namen.length && GRUPPEN[g].every((n) => namen.includes(n)))
}

// Sehwinkel -> Anteil der Bildhoehe (Schriftgroesse / Bildhoehe).
export function sehwinkelAnteil({ abstandM, diagonaleZoll, versalAnteil }, winkelMin) {
  const bildhoeheM = (diagonaleZoll * 0.0254 * 9) / Math.sqrt(16 * 16 + 9 * 9)
  return (abstandM * Math.tan(((winkelMin / 60) * Math.PI) / 180)) / (bildhoeheM * versalAnteil)
}
