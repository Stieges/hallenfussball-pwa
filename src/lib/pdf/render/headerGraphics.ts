/**
 * Kopfgrafiken (B-28 C4, @DR-023/@DR-024): Prüfung, Größe unter Höhen- und Breitengrenze mit erhaltenem Seitenverhältnis,
 * Zeichnen. Eine Grafik gilt nur dann als brauchbar, wenn Dateianfang und Größe stimmen und sich das Bild lesen lässt
 * (Probe-Zeichnen; Maße aus dem Dateikopf, Pixelgrenze als Token). Das Seitenverhältnis kommt aus den Bilddaten, nicht vom Aufrufer.
 * Sonst fehlt die Grafik im PDF; der Aufrufer meldet es vorher als Hinweis.
 */
import { openSurface } from '../surface/open';
import type { PdfSurface } from '../surface/types';
import { printHeader } from '../../../design-tokens/print-header';
import { ASPECT_RANGE, imageSizeOf, isUsableLogo, type LogoImage } from '../../images/logoBytes';

/** Eine Grafik samt Größe auf dem Papier. */
export interface PlacedLogo {
  image: LogoImage;
  w: number;
  h: number;
}

/** Größe: höchstens `logoMaxHeight` hoch und `logoMaxWidth` breit, Seitenverhältnis erhalten. */
export function placeLogo(image: LogoImage, aspect: number): PlacedLogo {
  const h = Math.min(printHeader.logoMaxHeight, printHeader.logoMaxWidth / aspect);
  return { image, w: h * aspect, h };
}

/** Prüft die Daten, liest die Maße aus dem Dateikopf und probiert das Zeichnen: nur was alles besteht, kommt in den Kopf. */
export async function usableLogo(image: LogoImage | undefined): Promise<PlacedLogo | undefined> {
  if (image === undefined || !isUsableLogo(image, printHeader.logoMaxBytes)) {
    return undefined;
  }
  // Maße einmal aus dem Dateikopf lesen, vor jedem Dekodieren: zu große Bilder werden nie geladen (Speicher, Zeit)
  const size = imageSizeOf(image);
  if (size === undefined) {
    return undefined;
  }
  const { width, height } = size;
  const aspect = width / height;
  const tooBig = width > printHeader.logoMaxSidePx || height > printHeader.logoMaxSidePx || width * height > printHeader.logoMaxPixels;
  if (tooBig || !(width > 0) || !(height > 0) || aspect < ASPECT_RANGE.min || aspect > ASPECT_RANGE.max) {
    return undefined;
  }
  try {
    // Probe-Zeichnen auf einem Wegwerf-Dokument der Zeichenschicht (ohne Schrift, nur das Bild)
    const { surface: probe } = await openSurface({ orientation: 'portrait', format: 'a4', fonts: undefined, tagged: false });
    const placed = placeLogo(image, aspect);
    probe.image(image.data, image.format, 0, 0, placed.w, placed.h);
    return placed;
  } catch {
    return undefined;
  }
}

export function drawLogo(surface: PdfSurface, logo: PlacedLogo, x: number, y: number): void {
  surface.image(logo.image.data, logo.image.format, x, y, logo.w, logo.h);
}
