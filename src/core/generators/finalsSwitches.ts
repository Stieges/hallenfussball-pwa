/**
 * Schalter der Finalrunde. Eigenes Modul, damit Tests „Schalter an“ prüfen können, ohne dass die App einen solchen
 * Eingang hat.
 */

/** Finalrunden mit Zuteilplätzen (beste n-te); wird mit B6.5 eingeschaltet. */
export const FINALS_ALLOCATION_ENABLED: boolean = false;

/** 16 Teams (Achtelfinale); seit B3.2 an. */
export const FINALS_ROUND_OF_16_ENABLED: boolean = true;

/** Finalrunde ab 3 Gruppen und 8 Teams bei 2 Gruppen; seit B1.5 PR 2b-2 an. */
export const FINALS_NEW_TEMPLATES_ENABLED: boolean = true;
