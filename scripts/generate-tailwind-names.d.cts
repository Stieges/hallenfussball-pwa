// Companion-Deklaration für generate-tailwind-names.cjs (TypeScript findet eine gleichnamige .d.cts neben der .cjs-Datei).

/** Text der Namensdatei aus dem Text der globalen Stildatei. */
export function erzeugeNamen(globalCss: string): string;
/** Text der Klassenliste der Prüfseite (TypeScript) aus dem Text der globalen Stildatei. */
export function erzeugeKlassenListe(globalCss: string): string;
/** Unterschiede zwischen Namensdatei und globaler Stildatei (leer = Gleichlauf). */
export function gleichlaufFehler(globalCss: string, namenText: string): string[];
/** Variablennamen des `:root`-Blocks. */
export function wurzelVariablen(globalCss: string): string[];
export const NAMENSRAEUME: { von: string; nach: string }[];
export const SCHATTEN_VORPRAEFIX: string;
export const RAHMEN_VORPRAEFIX: string;
export const PFAD_AUSGABE: string;
export const SCHATTEN_KLASSENNAMEN: Record<string, string>;
export const PFAD_AUSGABE_KLASSEN: string;
