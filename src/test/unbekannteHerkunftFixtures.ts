/**
 * @TM-183: eine Herkunftsart, die diese App-Fassung nicht kennt (spätere Fassungen schreiben neue Arten). Nur Testumgebung.
 */
import type { SlotSource } from '../core/models/schemas/MatchSlotSchema';

/** So steht die Herkunft am Server – genau so muss sie wieder dort ankommen. */
export const ZUKUNFT_RAW = { kind: 'future', x: 1 } as const;

/** Dieselbe Herkunft, wie die App sie nach dem Lesen hält. */
export const zukunftsQuelle = (): SlotSource => ({ kind: 'unknown', raw: { ...ZUKUNFT_RAW } });
